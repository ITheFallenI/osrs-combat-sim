'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, clipboard, dialog, ipcMain, protocol, screen, shell } = require('electron');
const {
  getRuneliteDir,
  listRuneliteProfiles,
  readActiveRuneliteInventorySetups,
  readActiveRuneliteProfile,
  readRuneliteProfile,
} = require('./runeliteProfile.cjs');

const SCHEME = 'runelite-sim';
const HOST = 'app';
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const ICON_CANDIDATES = [
  path.resolve(DIST_DIR, 'assets', 'runelite', 'runelite_128.png'),
  path.resolve(__dirname, '..', 'public', 'assets', 'runelite', 'runelite_128.png'),
];
const ICON_PATH = ICON_CANDIDATES.find((p) => fs.existsSync(p)) ?? ICON_CANDIDATES[0];
const STATE_FILE_NAME = 'runelite-window-state.json';

// Must run before app is ready so runelite-sim://app/ has a stable, secure origin with localStorage/WASM/WebGL2.
protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
  '.pack': 'application/octet-stream',
  '.bin': 'application/octet-stream',
};

let mainWindow = null;
let initialRuneliteProfile = null;
let currentContainMode = 'RESIZING';
let rememberBounds = true;
const allowedPickedPaths = new Set();

function getStateFilePath() {
  return path.join(app.getPath('userData'), STATE_FILE_NAME);
}

function loadSavedWindowState() {
  try {
    const p = getStateFilePath();
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch {
    return null;
  }
}

function saveWindowState(win) {
  if (!rememberBounds || !win || win.isDestroyed()) return;
  try {
    const maximized = win.isMaximized();
    const bounds = maximized ? win.getNormalBounds() : win.getBounds();
    fs.mkdirSync(path.dirname(getStateFilePath()), { recursive: true });
    fs.writeFileSync(
      getStateFilePath(),
      JSON.stringify(
        {
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
          maximized,
        },
        null,
        2,
      ),
    );
  } catch {
    // Best-effort persistence.
  }
}

function clampRectToWorkArea(rect) {
  const display = screen.getDisplayMatching({
    x: Number.isFinite(rect.x) ? Math.round(rect.x) : 0,
    y: Number.isFinite(rect.y) ? Math.round(rect.y) : 0,
    width: Math.max(400, Math.round(rect.width)),
    height: Math.max(300, Math.round(rect.height)),
  });
  const wa = display.workArea;
  const width = Math.min(Math.max(796, Math.round(rect.width)), wa.width);
  const height = Math.min(Math.max(529, Math.round(rect.height)), wa.height);
  let x = Number.isFinite(rect.x) ? Math.round(rect.x) : Math.round(wa.x + (wa.width - width) / 2);
  let y = Number.isFinite(rect.y) ? Math.round(rect.y) : Math.round(wa.y + (wa.height - height) / 2);
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - width));
  y = Math.max(wa.y, Math.min(y, wa.y + wa.height - height));
  return { x, y, width, height };
}

function resolveInitialWindowOptions() {
  const saved = loadSavedWindowState();
  initialRuneliteProfile = readActiveRuneliteProfile();

  let rect = { width: 1280, height: 760 };
  let maximized = false;
  let alwaysOnTop = false;
  let lockWindowSize = false;
  let opacity = 1;

  if (initialRuneliteProfile?.window) {
    const w = initialRuneliteProfile.window;
    if (w.containInScreen) currentContainMode = w.containInScreen;
    if (typeof w.rememberScreenBounds === 'boolean') rememberBounds = w.rememberScreenBounds;
    if (typeof w.lockWindowSize === 'boolean') lockWindowSize = w.lockWindowSize;
    if (typeof w.windowOpacity === 'number') opacity = Math.max(0.1, Math.min(1, w.windowOpacity / 100));
    if (typeof w.gameAlwaysOnTop === 'boolean') alwaysOnTop = w.gameAlwaysOnTop;
  }

  if (saved && Number.isFinite(saved.width) && Number.isFinite(saved.height)) {
    rect = saved;
    maximized = Boolean(saved.maximized);
  } else if (initialRuneliteProfile?.window?.clientBounds) {
    rect = initialRuneliteProfile.window.clientBounds;
    maximized = Boolean(initialRuneliteProfile.window.clientBounds.maximized);
  } else if (initialRuneliteProfile?.window?.gameSize) {
    const gs = initialRuneliteProfile.window.gameSize;
    // Add RuneLite chrome: 31px tab strip + 242px open sidebar panel + 26px titlebar.
    rect = { width: gs.width + 31 + 242, height: gs.height + 26 };
  }

  const clamped = clampRectToWorkArea(rect);
  return { ...clamped, maximized, alwaysOnTop, lockWindowSize, opacity };
}

function sendWindowState(win) {
  if (!win || win.isDestroyed()) return;
  const bounds = win.getBounds();
  win.webContents.send('rl:window:state', {
    maximized: win.isMaximized(),
    focused: win.isFocused(),
    alwaysOnTop: win.isAlwaysOnTop(),
    resizable: win.isResizable(),
    bounds,
  });
}

function registerDistProtocol() {
  protocol.handle(SCHEME, async (request) => {
    const reqUrl = new URL(request.url);
    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath === '/' || relPath === '') relPath = '/index.html';

    // Prevent directory traversal outside DIST_DIR.
    const candidate = path.resolve(DIST_DIR, `.${relPath}`);
    if (!candidate.startsWith(DIST_DIR)) {
      return new Response('Forbidden', { status: 403 });
    }

    let filePath = candidate;
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // Only fall back to index.html for extensionless SPA routes (never missing assets/sw.js).
      if (!path.extname(relPath)) {
        filePath = path.join(DIST_DIR, 'index.html');
      } else {
        return new Response('Not Found', { status: 404 });
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = fs.readFileSync(filePath);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': ext === '.html' || path.basename(filePath) === 'sw.js' ? 'no-cache' : 'public, max-age=3600',
      },
    });
  });
}

function createWindow() {
  const opts = resolveInitialWindowOptions();

  const win = new BrowserWindow({
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    minWidth: 796,
    minHeight: 529,
    frame: false,
    title: 'RuneLite',
    backgroundColor: '#1e1e1e',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    resizable: !opts.lockWindowSize,
    alwaysOnTop: opts.alwaysOnTop,
    opacity: opts.opacity,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  mainWindow = win;

  win.once('ready-to-show', () => {
    if (opts.maximized) win.maximize();
    win.show();
    sendWindowState(win);
  });

  win.on('maximize', () => sendWindowState(win));
  win.on('unmaximize', () => sendWindowState(win));
  win.on('focus', () => sendWindowState(win));
  win.on('blur', () => sendWindowState(win));
  win.on('resized', () => {
    if (currentContainMode === 'RESIZING' || currentContainMode === 'ALWAYS') {
      if (!win.isMaximized()) {
        const b = win.getBounds();
        const clamped = clampRectToWorkArea(b);
        if (clamped.x !== b.x || clamped.y !== b.y || clamped.width !== b.width || clamped.height !== b.height) {
          win.setBounds(clamped);
        }
      }
    }
    sendWindowState(win);
    saveWindowState(win);
  });
  win.on('moved', () => {
    if (currentContainMode === 'ALWAYS' && !win.isMaximized()) {
      const b = win.getBounds();
      const clamped = clampRectToWorkArea(b);
      if (clamped.x !== b.x || clamped.y !== b.y) {
        win.setBounds(clamped);
      }
    }
    sendWindowState(win);
    saveWindowState(win);
  });
  win.on('close', () => saveWindowState(win));

  // Allow desktop window close even when a fight has an active web beforeunload guard.
  win.webContents.on('will-prevent-unload', (event) => {
    event.preventDefault();
  });

  // Ensure Alt+F4 always closes the frameless desktop window cleanly on Windows/Linux.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.alt && !input.control && !input.meta && input.key === 'F4') {
      event.preventDefault();
      win.close();
    }
  });

  // Open external links in the user's system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadURL(`${SCHEME}://${HOST}/`);
  }

  return win;
}

function registerIpcHandlers() {
  ipcMain.handle('rl:window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('rl:window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    return mainWindow.isMaximized();
  });

  ipcMain.handle('rl:window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('rl:window:getState', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    return {
      maximized: mainWindow.isMaximized(),
      focused: mainWindow.isFocused(),
      alwaysOnTop: mainWindow.isAlwaysOnTop(),
      resizable: mainWindow.isResizable(),
      bounds: mainWindow.getBounds(),
    };
  });

  ipcMain.handle('rl:window:applyConfig', (_event, config) => {
    if (!mainWindow || mainWindow.isDestroyed() || !config) return;
    if (typeof config.alwaysOnTop === 'boolean') {
      mainWindow.setAlwaysOnTop(config.alwaysOnTop);
    }
    if (typeof config.lockWindowSize === 'boolean') {
      mainWindow.setResizable(!config.lockWindowSize);
    }
    if (typeof config.windowOpacity === 'number') {
      mainWindow.setOpacity(Math.max(0.1, Math.min(1, config.windowOpacity / 100)));
    }
    if (typeof config.title === 'string' && config.title.trim()) {
      mainWindow.setTitle(config.title.trim());
    }
    if (
      config.containInScreen === 'ALWAYS' ||
      config.containInScreen === 'RESIZING' ||
      config.containInScreen === 'NEVER'
    ) {
      currentContainMode = config.containInScreen;
    }
    if (typeof config.rememberScreenBounds === 'boolean') {
      rememberBounds = config.rememberScreenBounds;
    }
    if (config.bounds && !mainWindow.isMaximized()) {
      const target = currentContainMode !== 'NEVER' ? clampRectToWorkArea(config.bounds) : config.bounds;
      const wasResizable = mainWindow.isResizable();
      if (!wasResizable) mainWindow.setResizable(true);
      mainWindow.setBounds({
        x: Math.round(target.x),
        y: Math.round(target.y),
        width: Math.max(796, Math.round(target.width)),
        height: Math.max(529, Math.round(target.height)),
      });
      if (!wasResizable) mainWindow.setResizable(false);
    }
    sendWindowState(mainWindow);
    saveWindowState(mainWindow);
  });

  ipcMain.handle(
    'rl:window:resizeGameViewport',
    (_event, { gameWidth, gameHeight, sidebarWidth = 0, titleBarHeight = 26 }) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      const b = mainWindow.getBounds();
      const target = {
        x: b.x,
        y: b.y,
        width: Math.round(gameWidth + sidebarWidth),
        height: Math.round(gameHeight + titleBarHeight),
      };
      const finalRect = currentContainMode !== 'NEVER' ? clampRectToWorkArea(target) : target;
      const wasResizable = mainWindow.isResizable();
      if (!wasResizable) mainWindow.setResizable(true);
      mainWindow.setBounds(finalRect);
      if (!wasResizable) mainWindow.setResizable(false);
      sendWindowState(mainWindow);
      saveWindowState(mainWindow);
    },
  );

  ipcMain.handle('rl:window:adjustSidebarDelta', (_event, { deltaWidth, side = 'RIGHT' }) => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized()) return;
    if (!Number.isFinite(deltaWidth) || deltaWidth === 0) return;
    const b = mainWindow.getBounds();
    const nextWidth = Math.max(765, Math.round(b.width + deltaWidth));
    let nextX = b.x;
    if (side === 'LEFT') {
      nextX = Math.round(b.x - deltaWidth);
    }
    const target = { x: nextX, y: b.y, width: nextWidth, height: b.height };
    const finalRect = currentContainMode !== 'NEVER' ? clampRectToWorkArea(target) : target;
    const wasResizable = mainWindow.isResizable();
    if (!wasResizable) mainWindow.setResizable(true);
    mainWindow.setBounds(finalRect);
    if (!wasResizable) mainWindow.setResizable(false);
    sendWindowState(mainWindow);
    saveWindowState(mainWindow);
  });

  ipcMain.handle('rl:screenshot:capture', async (_event, rect) => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    const captureRect =
      rect && rect.width > 0 && rect.height > 0
        ? {
            x: Math.max(0, Math.round(rect.x)),
            y: Math.max(0, Math.round(rect.y)),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          }
        : undefined;
    const image = await mainWindow.webContents.capturePage(captureRect);
    clipboard.writeImage(image);
    const screenshotsDir = path.join(app.getPath('pictures'), 'RuneLite-Sim');
    fs.mkdirSync(screenshotsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const savedPath = path.join(screenshotsDir, `runelite-sim-${stamp}.png`);
    fs.writeFileSync(savedPath, image.toPNG());
    return { ok: true, savedPath, copied: true };
  });

  ipcMain.handle('rl:screenshot:openFolder', async () => {
    const screenshotsDir = path.join(app.getPath('pictures'), 'RuneLite-Sim');
    fs.mkdirSync(screenshotsDir, { recursive: true });
    await shell.openPath(screenshotsDir);
  });

  ipcMain.handle('rl:shell:openExternal', async (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('rl:profile:list', () => {
    return listRuneliteProfiles();
  });

  ipcMain.handle('rl:profile:read', (_event, profilePath, nameHint) => {
    if (typeof profilePath !== 'string' || !profilePath) {
      throw new Error('Missing profile path');
    }
    const resolved = path.resolve(profilePath);
    const rlRoot = path.resolve(getRuneliteDir());
    const inRuneliteDir = resolved.toLowerCase().startsWith(`${rlRoot.toLowerCase()}${path.sep}`);
    const explicitlyPicked = allowedPickedPaths.has(resolved.toLowerCase());
    if (!inRuneliteDir && !explicitlyPicked) {
      throw new Error('Profile path must be inside ~/.runelite or chosen via the file picker.');
    }
    return readRuneliteProfile(resolved, nameHint);
  });

  ipcMain.handle('rl:profile:pickFile', async () => {
    const rlDir = getRuneliteDir();
    const defaultDir = fs.existsSync(path.join(rlDir, 'profiles2')) ? path.join(rlDir, 'profiles2') : rlDir;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select RuneLite Profile (.properties)',
      defaultPath: fs.existsSync(defaultDir) ? defaultDir : undefined,
      filters: [{ name: 'RuneLite Profile', extensions: ['properties'] }],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const chosen = path.resolve(res.filePaths[0]);
    allowedPickedPaths.add(chosen.toLowerCase());
    return readRuneliteProfile(chosen);
  });

  ipcMain.handle('rl:profile:getInitial', () => {
    return initialRuneliteProfile;
  });

  ipcMain.handle('rl:profile:getInventorySetups', () => {
    return readActiveRuneliteInventorySetups();
  });
}

// Allow hardware WebGL 2 cleanly.
app.commandLine.appendSwitch('ignore-gpu-blocklist');

app.whenReady().then(() => {
  registerDistProtocol();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
