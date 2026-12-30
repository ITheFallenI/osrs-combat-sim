'use strict';

const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const { app, BrowserWindow, clipboard, dialog, ipcMain, protocol, screen, shell, utilityProcess } = require('electron');
const { createAutoUpdater } = require('./autoUpdater.cjs');
const { readKeybindsFile, writeKeybindsFile } = require('./keybindsStorage.cjs');
const {
  getRuneliteDir,
  listRuneliteProfiles,
  readActiveRuneliteInventorySetups,
  readActiveRuneliteProfile,
  readRuneliteProfile,
} = require('./runeliteProfile.cjs');

const SCHEME = 'runelite-sim';
const HOST = 'app';
const FULL_DIST_DIR = path.resolve(__dirname, '..', 'dist');
const CACHEFREE_DIST_DIR = path.resolve(__dirname, '..', 'dist-cachefree');
const FORCE_CACHEFREE = process.env.SCIM_FORCE_CACHEFREE === '1';
const DIST_DIR =
  !FORCE_CACHEFREE && fs.existsSync(path.join(FULL_DIST_DIR, 'index.html')) ? FULL_DIST_DIR : CACHEFREE_DIST_DIR;
const IS_CACHEFREE_BUILD = FORCE_CACHEFREE || fs.existsSync(path.join(DIST_DIR, 'cachefree-build.json'));
const ICON_CANDIDATES = [
  path.resolve(DIST_DIR, 'assets', 'runelite', 'app_logo_128.png'),
  path.resolve(__dirname, '..', 'public', 'assets', 'runelite', 'app_logo_128.png'),
];
const ICON_PATH = ICON_CANDIDATES.find((p) => fs.existsSync(p)) ?? ICON_CANDIDATES[0];
const STATE_FILE_NAME = 'runelite-window-state.json';
const KEYBINDS_FILE_NAME = 'keybinds.json';
const RUNTIME_SETUP_VERSION = 1;
const RUNTIME_CACHE_ID = 2772;
const RUNELITE_ITEM_ICON_BASE = 'https://static.runelite.net/cache/item/icon';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);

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
const allowedPickedZipPaths = new Set();
const inFlightItemIcons = new Map();
let activeSetupWorker = null;
let autoUpdater = null;

function getRuntimeAssetsDir() {
  return path.join(app.getPath('userData'), 'runtime-assets');
}

function isRuntimeAssetsReady() {
  if (!IS_CACHEFREE_BUILD) return true;
  const dir = getRuntimeAssetsDir();
  const markerPath = path.join(dir, 'setup-complete.json');
  if (!fs.existsSync(markerPath)) return false;
  try {
    const marker = JSON.parse(fs.readFileSync(markerPath, 'utf-8'));
    if (marker?.version !== RUNTIME_SETUP_VERSION || marker?.cacheId !== RUNTIME_CACHE_ID) {
      return false;
    }
  } catch {
    return false;
  }
  const requiredFiles = [
    path.join(dir, 'osrs-cache', 'cache.pack'),
    path.join(dir, 'osrs-cache', 'manifest.json'),
    path.join(dir, 'osrs-cache', 'keys.json'),
    path.join(dir, 'fonts', 'RuneScape-Plain-11.ttf'),
    path.join(dir, 'assets', 'ui', 'healthbar', 'default_front_40px.png'),
    path.join(dir, 'assets', 'encounters', 'inferno-arena-map.webp'),
    path.join(dir, 'yellow_click.webp'),
  ];
  return requiredFiles.every((file) => fs.existsSync(file));
}

function isUsablePngBuffer(buf) {
  return (
    buf.length >= PNG_SIGNATURE.length + PNG_IEND.length &&
    buf.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) &&
    buf.subarray(buf.length - PNG_IEND.length).equals(PNG_IEND)
  );
}

function downloadHttpsBuffer(url, maxBytes = 1024 * 1024, timeoutMs = 15_000) {
  return new Promise((resolve) => {
    const req = https.get(url, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        resolve(null);
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (total > maxBytes) {
          req.destroy();
          resolve(null);
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', () => resolve(null));
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

function fetchAndCacheItemIcon(itemId) {
  const existingPromise = inFlightItemIcons.get(itemId);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    const url = `${RUNELITE_ITEM_ICON_BASE}/${itemId}.png`;
    const body = await downloadHttpsBuffer(url);
    if (!body || !isUsablePngBuffer(body)) return null;
    try {
      const dest = path.join(getRuntimeAssetsDir(), 'assets', 'items', `${itemId}.png`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const tmp = `${dest}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, body);
      fs.renameSync(tmp, dest);
    } catch {
      // Still return the downloaded icon even if disk caching fails.
    }
    return body;
  })().finally(() => {
    inFlightItemIcons.delete(itemId);
  });

  inFlightItemIcons.set(itemId, task);
  return task;
}

function sendSetupEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('rl:setup:event', payload);
  }
}

function stopActiveSetupWorker() {
  if (!activeSetupWorker) return;
  const worker = activeSetupWorker;
  activeSetupWorker = null;
  try {
    worker.postMessage({ type: 'cancel' });
  } catch {
    /* ignore */
  }
  setTimeout(() => {
    try {
      worker.kill();
    } catch {
      /* already exited */
    }
  }, 500);
}

function getStateFilePath() {
  return path.join(app.getPath('userData'), STATE_FILE_NAME);
}

function getKeybindsFilePath() {
  return path.join(app.getPath('userData'), KEYBINDS_FILE_NAME);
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

    // Serve the first-launch setup UI directly from electron/setup.html.
    if (relPath === '/setup.html') {
      const setupPath = path.join(__dirname, 'setup.html');
      if (fs.existsSync(setupPath)) {
        return new Response(fs.readFileSync(setupPath), {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
          },
        });
      }
    }

    // Prevent directory traversal outside DIST_DIR.
    const distCandidate = path.resolve(DIST_DIR, `.${relPath}`);
    if (!distCandidate.startsWith(DIST_DIR)) {
      return new Response('Forbidden', { status: 403 });
    }

    let filePath = null;
    if (fs.existsSync(distCandidate) && !fs.statSync(distCandidate).isDirectory()) {
      filePath = distCandidate;
    } else if (IS_CACHEFREE_BUILD) {
      const runtimeDir = getRuntimeAssetsDir();
      const runtimeCandidate = path.resolve(runtimeDir, `.${relPath}`);
      if (
        runtimeCandidate.startsWith(runtimeDir) &&
        fs.existsSync(runtimeCandidate) &&
        !fs.statSync(runtimeCandidate).isDirectory()
      ) {
        filePath = runtimeCandidate;
      } else {
        const itemMatch = /^\/assets\/items\/(\d+)\.png$/.exec(relPath);
        if (itemMatch) {
          const itemId = Number.parseInt(itemMatch[1], 10);
          const iconBytes = await fetchAndCacheItemIcon(itemId);
          if (iconBytes) {
            return new Response(iconBytes, {
              status: 200,
              headers: {
                'Content-Type': 'image/png',
                'Cache-Control': 'public, max-age=86400',
              },
            });
          }
          return new Response('Not Found', { status: 404 });
        }
      }
    }

    if (!filePath) {
      // Only fall back to index.html for extensionless SPA routes (never missing assets/sw.js).
      if (!path.extname(relPath)) {
        filePath = path.join(DIST_DIR, 'index.html');
      } else {
        return new Response('Not Found', { status: 404 });
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const data = fs.readFileSync(filePath);
    // Cache-free runtime setup writes lossless PNG/APNG bytes at `.webp` manifest paths so no native
    // WebP encoder is needed; sniff PNG magic bytes so Chromium decodes both still PNG and APNG.
    const isPngData =
      data.length >= PNG_SIGNATURE.length && data.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
    const contentType = isPngData ? 'image/png' : MIME_TYPES[ext] || 'application/octet-stream';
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
  win.on('close', () => {
    stopActiveSetupWorker();
    saveWindowState(win);
  });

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
  } else if (IS_CACHEFREE_BUILD && !isRuntimeAssetsReady()) {
    win.loadURL(`${SCHEME}://${HOST}/setup.html`);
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

  ipcMain.on('rl:keybinds:loadSync', (event) => {
    event.returnValue = readKeybindsFile(getKeybindsFilePath());
  });

  ipcMain.handle('rl:keybinds:save', (_event, patch) => {
    return writeKeybindsFile(getKeybindsFilePath(), patch);
  });

  ipcMain.handle('rl:setup:getStatus', () => ({
    isCacheFree: IS_CACHEFREE_BUILD,
    ready: isRuntimeAssetsReady(),
    runtimeAssetsDir: getRuntimeAssetsDir(),
    cacheId: RUNTIME_CACHE_ID,
  }));

  ipcMain.handle('rl:setup:pickLocalZip', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: `Select OpenRS2 Cache ${RUNTIME_CACHE_ID} (disk.zip)`,
      filters: [{ name: 'OpenRS2 Cache Archive', extensions: ['zip'] }],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const chosen = path.resolve(res.filePaths[0]);
    allowedPickedZipPaths.add(chosen.toLowerCase());
    return chosen;
  });

  ipcMain.handle('rl:setup:start', (_event, opts) => {
    if (activeSetupWorker) {
      return { started: true };
    }

    let localCacheZipPath;
    if (opts && typeof opts.localCacheZipPath === 'string' && opts.localCacheZipPath.trim()) {
      const resolved = path.resolve(opts.localCacheZipPath);
      if (!allowedPickedZipPaths.has(resolved.toLowerCase())) {
        throw new Error('Local cache zip must be chosen through the file picker.');
      }
      localCacheZipPath = resolved;
    } else if (process.env.SCIM_SETUP_CACHE_ZIP) {
      localCacheZipPath = path.resolve(process.env.SCIM_SETUP_CACHE_ZIP);
    }

    const generatedDir = path.join(__dirname, 'generated');
    const workerScript = path.join(generatedDir, 'runtimeSetupWorker.cjs');
    const spriteManifestPath = path.join(generatedDir, 'sprite-manifest.json');
    const trimKeepListPath = path.join(generatedDir, 'trim-keep-list.json');
    if (!fs.existsSync(workerScript)) {
      throw new Error('Runtime setup worker missing from this build.');
    }

    const worker = utilityProcess.fork(workerScript, [], {
      serviceName: 'RuneLite Combat Sim Asset Setup',
    });
    activeSetupWorker = worker;

    let finished = false;
    worker.on('message', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') {
        worker.postMessage({
          type: 'start',
          options: {
            outputDir: getRuntimeAssetsDir(),
            spriteManifestPath,
            trimKeepListPath,
            bzip2Dir: DIST_DIR,
            localCacheZipPath,
            healthbarSourceDir: process.env.SCIM_SETUP_HEALTHBAR_DIR || undefined,
          },
        });
      } else if (msg.type === 'progress') {
        sendSetupEvent(msg);
      } else if (msg.type === 'done') {
        finished = true;
        activeSetupWorker = null;
        sendSetupEvent(msg);
      } else if (msg.type === 'error') {
        finished = true;
        activeSetupWorker = null;
        sendSetupEvent(msg);
      }
    });

    worker.on('exit', (code) => {
      if (activeSetupWorker === worker) activeSetupWorker = null;
      if (!finished) {
        sendSetupEvent({
          type: 'error',
          message: code === 0 ? 'Setup stopped before completing.' : `Setup worker exited unexpectedly (code ${code}).`,
        });
      }
    });

    return { started: true };
  });

  ipcMain.handle('rl:setup:cancel', () => {
    stopActiveSetupWorker();
    return { canceled: true };
  });

  ipcMain.handle('rl:setup:launchApp', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (!isRuntimeAssetsReady()) return false;
    mainWindow.loadURL(`${SCHEME}://${HOST}/`);
    return true;
  });

  ipcMain.handle('rl:update:getState', () => {
    return autoUpdater?.getState() ?? null;
  });

  ipcMain.handle('rl:update:check', async () => {
    if (!autoUpdater) return null;
    return await autoUpdater.checkForUpdates({ silent: false });
  });

  ipcMain.handle('rl:update:setAutoEnabled', (_event, enabled) => {
    return autoUpdater?.setAutoUpdateEnabled(Boolean(enabled)) ?? null;
  });

  ipcMain.handle('rl:update:installAndRestart', () => {
    return autoUpdater?.installUpdateAndRestart() ?? false;
  });
}

// Allow hardware WebGL 2 cleanly.
app.commandLine.appendSwitch('ignore-gpu-blocklist');

app.whenReady().then(() => {
  autoUpdater = createAutoUpdater({ app, getMainWindow: () => mainWindow });
  registerDistProtocol();
  registerIpcHandlers();
  createWindow();
  autoUpdater.scheduleStartupCheck(4000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  autoUpdater?.handleWillQuit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
