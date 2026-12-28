'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const GITHUB_OWNER = 'ITheFallenI';
const GITHUB_REPO = 'osrs-combat-sim';
const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const PORTABLE_ASSET_NAME = 'RuneLite-Combat-Sim-Portable.exe';
const SETTINGS_FILE = 'auto-update-settings.json';
const PENDING_FILE = 'pending-update.json';
const MIN_PORTABLE_EXE_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

function isAllowedHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return ALLOWED_DOWNLOAD_HOSTS.has(host) || host.endsWith('.githubusercontent.com');
}

function parseSemver(raw) {
  if (typeof raw !== 'string') return null;
  const match = /^\s*v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?\s*$/.exec(raw);
  if (!match) return null;
  return {
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
    patch: Number.parseInt(match[3], 10),
  };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  return 0;
}

function normalizeVersion(raw) {
  const parsed = parseSemver(raw);
  if (!parsed) return String(raw || '').replace(/^v/i, '').trim();
  return `${parsed.major}.${parsed.minor}.${parsed.patch}`;
}

function extractExpectedSha256(releaseBody) {
  if (typeof releaseBody !== 'string' || !releaseBody) return null;
  const match = /SHA-256[^0-9a-fA-F\r\n]{0,20}([0-9a-fA-F]{64})/i.exec(releaseBody);
  return match ? match[1].toLowerCase() : null;
}

function selectPortableAsset(release) {
  if (!release || !Array.isArray(release.assets)) return null;
  const exact = release.assets.find(
    (a) => a && typeof a.name === 'string' && a.name.toLowerCase() === PORTABLE_ASSET_NAME.toLowerCase(),
  );
  const candidate =
    exact ??
    release.assets.find(
      (a) =>
        a &&
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.exe') &&
        a.name.toLowerCase().includes('portable'),
    );
  if (!candidate || typeof candidate.browser_download_url !== 'string') return null;
  return {
    name: candidate.name,
    downloadUrl: candidate.browser_download_url,
    size: typeof candidate.size === 'number' ? candidate.size : 0,
  };
}

function isValidPeHeader(filePath) {
  let fd = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(2);
    const bytesRead = fs.readSync(fd, buf, 0, 2, 0);
    return bytesRead === 2 && buf[0] === 0x4d && buf[1] === 0x5a; // 'MZ'
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Generates a self-cleaning Windows batch script that reads paths strictly from environment
 * variables (RL_UPD_TARGET, RL_UPD_STAGED, RL_UPD_PENDING, RL_UPD_RELAUNCH), waits for the
 * running portable executable to unlock, backs it up, swaps in the verified replacement across
 * any drive boundary, restores the backup on error, and optionally relaunches the updated app.
 */
function buildWindowsSwapBatchContent() {
  return [
    '@echo off',
    'setlocal',
    'if "%RL_UPD_TARGET%"=="" goto cleanup',
    'if "%RL_UPD_STAGED%"=="" goto cleanup',
    'set "RL_UPD_BACKUP=%RL_UPD_TARGET%.old"',
    'set /a TRIES=0',
    ':wait_loop',
    'if not exist "%RL_UPD_STAGED%" goto cleanup',
    'if exist "%RL_UPD_BACKUP%" del /f /q "%RL_UPD_BACKUP%" >nul 2>&1',
    'move /y "%RL_UPD_TARGET%" "%RL_UPD_BACKUP%" >nul 2>&1',
    'if errorlevel 1 (',
    '  set /a TRIES+=1',
    '  if %TRIES% GEQ 60 goto cleanup',
    '  ping -n 1 -w 500 127.0.0.1 >nul',
    '  goto wait_loop',
    ')',
    'copy /y /b "%RL_UPD_STAGED%" "%RL_UPD_TARGET%" >nul 2>&1',
    'if errorlevel 1 (',
    '  move /y "%RL_UPD_BACKUP%" "%RL_UPD_TARGET%" >nul 2>&1',
    '  goto cleanup',
    ')',
    'del /f /q "%RL_UPD_BACKUP%" >nul 2>&1',
    'del /f /q "%RL_UPD_STAGED%" >nul 2>&1',
    'if not "%RL_UPD_PENDING%"=="" del /f /q "%RL_UPD_PENDING%" >nul 2>&1',
    'if "%RL_UPD_RELAUNCH%"=="1" start "" "%RL_UPD_TARGET%"',
    ':cleanup',
    'del /f /q "%~f0" >nul 2>&1',
    '',
  ].join('\r\n');
}

function httpsGetJson(url, userAgent, timeoutMs = 15_000, redirectsLeft = MAX_REDIRECTS) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      reject(new Error('Invalid update URL'));
      return;
    }
    if (parsed.protocol !== 'https:' || !isAllowedHost(parsed.hostname)) {
      reject(new Error(`Blocked untrusted update host: ${parsed.hostname}`));
      return;
    }
    const req = https.get(
      parsed,
      {
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/vnd.github+json',
        },
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          httpsGetJson(nextUrl, userAgent, timeoutMs, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`GitHub API returned HTTP ${res.statusCode}`));
          return;
        }
        let body = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 2 * 1024 * 1024) {
            req.destroy();
            reject(new Error('GitHub API response too large'));
          }
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error('Invalid JSON from GitHub Releases API'));
          }
        });
        res.on('error', reject);
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      reject(new Error('Update check timed out'));
    });
    req.on('error', reject);
  });
}

function downloadFileWithSha256(url, destPath, userAgent, onProgress, redirectsLeft = MAX_REDIRECTS) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      reject(new Error('Invalid download URL'));
      return;
    }
    if (parsed.protocol !== 'https:' || !isAllowedHost(parsed.hostname)) {
      reject(new Error(`Blocked untrusted download host: ${parsed.hostname}`));
      return;
    }

    const req = https.get(
      parsed,
      {
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/octet-stream',
        },
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          downloadFileWithSha256(nextUrl, destPath, userAgent, onProgress, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Download failed with HTTP ${res.statusCode}`));
          return;
        }

        const totalBytes = Number.parseInt(res.headers['content-length'] || '0', 10) || 0;
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        const out = fs.createWriteStream(destPath);
        const hash = crypto.createHash('sha256');
        let downloadedBytes = 0;
        let lastReportedPct = -1;

        res.on('data', (chunk) => {
          downloadedBytes += chunk.length;
          hash.update(chunk);
          if (totalBytes > 0 && onProgress) {
            const pct = Math.min(99, Math.floor((downloadedBytes / totalBytes) * 100));
            if (pct !== lastReportedPct) {
              lastReportedPct = pct;
              onProgress(pct, downloadedBytes, totalBytes);
            }
          }
        });

        res.pipe(out);

        out.on('finish', () => {
          out.close(() => {
            if (totalBytes > 0 && downloadedBytes !== totalBytes) {
              reject(new Error(`Incomplete download (${downloadedBytes}/${totalBytes} bytes)`));
              return;
            }
            resolve({ bytes: downloadedBytes, sha256: hash.digest('hex') });
          });
        });

        const fail = (err) => {
          try {
            out.destroy();
          } catch {
            /* ignore */
          }
          reject(err);
        };
        res.on('error', fail);
        out.on('error', fail);
      },
    );

    req.setTimeout(60_000, () => {
      req.destroy();
      reject(new Error('Update download timed out'));
    });
    req.on('error', reject);
  });
}

function createAutoUpdater({ app, getMainWindow }) {
  const userDataDir = app.getPath('userData');
  const updatesDir = path.join(userDataDir, 'updates');
  const settingsPath = path.join(userDataDir, SETTINGS_FILE);
  const pendingPath = path.join(updatesDir, PENDING_FILE);
  const currentVersion = normalizeVersion(app.getVersion());
  const portableExePath =
    process.platform === 'win32' && typeof process.env.PORTABLE_EXECUTABLE_FILE === 'string' && process.env.PORTABLE_EXECUTABLE_FILE.trim()
      ? path.resolve(process.env.PORTABLE_EXECUTABLE_FILE.trim())
      : null;
  const isPortable = Boolean(portableExePath && fs.existsSync(portableExePath));
  const userAgent = `RuneLite-Combat-Sim/${currentVersion}`;

  let autoUpdateEnabled = true;
  try {
    if (fs.existsSync(settingsPath)) {
      const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
      if (typeof parsed?.enabled === 'boolean') autoUpdateEnabled = parsed.enabled;
    }
  } catch {
    /* default true */
  }

  let state = {
    status: 'idle', // 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error'
    currentVersion,
    latestVersion: null,
    progress: 0,
    releaseUrl: null,
    error: null,
    autoUpdateEnabled,
    isPortable,
  };

  let stagedUpdate = null; // { version, filePath, releaseUrl }
  let checkInFlight = null;
  let swapScheduled = false;
  let relaunchOnSwap = false;

  const emitState = () => {
    const win = getMainWindow?.();
    if (win && !win.isDestroyed()) {
      win.webContents.send('rl:update:state', state);
    }
  };

  const setState = (patch) => {
    state = { ...state, ...patch };
    emitState();
  };

  const saveSettings = () => {
    try {
      fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
      fs.writeFileSync(settingsPath, JSON.stringify({ enabled: autoUpdateEnabled }, null, 2));
    } catch {
      /* best effort */
    }
  };

  const cleanupStaleFiles = () => {
    try {
      if (portableExePath && fs.existsSync(`${portableExePath}.old`)) {
        fs.unlinkSync(`${portableExePath}.old`);
      }
    } catch {
      /* ignore */
    }
    try {
      if (!fs.existsSync(pendingPath)) return;
      const pending = JSON.parse(fs.readFileSync(pendingPath, 'utf-8'));
      if (
        pending &&
        typeof pending.version === 'string' &&
        typeof pending.filePath === 'string' &&
        compareSemver(pending.version, currentVersion) > 0 &&
        fs.existsSync(pending.filePath) &&
        isValidPeHeader(pending.filePath)
      ) {
        stagedUpdate = {
          version: normalizeVersion(pending.version),
          filePath: pending.filePath,
          releaseUrl: typeof pending.releaseUrl === 'string' ? pending.releaseUrl : null,
        };
        if (isPortable) {
          setState({
            status: 'downloaded',
            latestVersion: stagedUpdate.version,
            progress: 100,
            releaseUrl: stagedUpdate.releaseUrl,
            error: null,
          });
        }
        return;
      }
      // Already updated or stale staging file: clean up.
      if (pending?.filePath && fs.existsSync(pending.filePath)) {
        fs.unlinkSync(pending.filePath);
      }
      fs.unlinkSync(pendingPath);
    } catch {
      /* ignore */
    }
  };

  const checkForUpdates = async ({ silent = false } = {}) => {
    if (checkInFlight) return checkInFlight;

    checkInFlight = (async () => {
      if (!silent) {
        setState({ status: 'checking', error: null });
      }
      try {
        const release = await httpsGetJson(LATEST_RELEASE_API_URL, userAgent);
        if (!release || release.draft || release.prerelease || typeof release.tag_name !== 'string') {
          if (!silent) setState({ status: 'up-to-date', latestVersion: currentVersion, error: null });
          return state;
        }
        const latestVersion = normalizeVersion(release.tag_name);
        const releaseUrl =
          typeof release.html_url === 'string'
            ? release.html_url
            : `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

        if (compareSemver(latestVersion, currentVersion) <= 0) {
          if (!silent || state.status !== 'idle') {
            setState({ status: 'up-to-date', latestVersion, releaseUrl, error: null });
          }
          return state;
        }

        // If we already staged this exact latest version, keep downloaded state without re-downloading.
        if (stagedUpdate && compareSemver(stagedUpdate.version, latestVersion) >= 0 && fs.existsSync(stagedUpdate.filePath)) {
          setState({
            status: isPortable ? 'downloaded' : 'available',
            latestVersion: stagedUpdate.version,
            progress: isPortable ? 100 : 0,
            releaseUrl,
            error: null,
          });
          return state;
        }

        const asset = selectPortableAsset(release);
        if (!asset || !isPortable) {
          setState({
            status: 'available',
            latestVersion,
            progress: 0,
            releaseUrl,
            error: null,
          });
          return state;
        }

        // Download verified replacement executable in the background.
        setState({
          status: 'downloading',
          latestVersion,
          progress: 0,
          releaseUrl,
          error: null,
        });

        fs.mkdirSync(updatesDir, { recursive: true });
        const finalPath = path.join(updatesDir, `staged-${latestVersion}.exe`);
        const partPath = `${finalPath}.part`;
        try {
          if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        } catch {
          /* ignore */
        }

        const { bytes, sha256 } = await downloadFileWithSha256(asset.downloadUrl, partPath, userAgent, (pct) => {
          setState({ status: 'downloading', latestVersion, progress: pct, releaseUrl, error: null });
        });

        if (bytes < MIN_PORTABLE_EXE_BYTES || !isValidPeHeader(partPath)) {
          try {
            fs.unlinkSync(partPath);
          } catch {
            /* ignore */
          }
          throw new Error('Downloaded update failed executable verification.');
        }

        const expectedSha = extractExpectedSha256(release.body);
        if (expectedSha && sha256.toLowerCase() !== expectedSha) {
          try {
            fs.unlinkSync(partPath);
          } catch {
            /* ignore */
          }
          throw new Error('Downloaded update SHA-256 checksum mismatch.');
        }

        // Clean older staged versions before finalizing.
        try {
          for (const entry of fs.readdirSync(updatesDir)) {
            if (entry.startsWith('staged-') && entry.endsWith('.exe') && path.join(updatesDir, entry) !== finalPath) {
              fs.unlinkSync(path.join(updatesDir, entry));
            }
          }
        } catch {
          /* ignore */
        }

        if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
        fs.renameSync(partPath, finalPath);

        stagedUpdate = { version: latestVersion, filePath: finalPath, releaseUrl };
        fs.writeFileSync(pendingPath, JSON.stringify(stagedUpdate, null, 2));

        setState({
          status: 'downloaded',
          latestVersion,
          progress: 100,
          releaseUrl,
          error: null,
        });
        return state;
      } catch (err) {
        if (!silent) {
          setState({
            status: 'error',
            error: err instanceof Error ? err.message : 'Could not check for updates.',
          });
        }
        return state;
      } finally {
        checkInFlight = null;
      }
    })();

    return checkInFlight;
  };

  const applyPendingUpdateOnExit = ({ relaunch = false } = {}) => {
    if (swapScheduled) return false;
    if (!isPortable || !portableExePath || !stagedUpdate) return false;
    if (!fs.existsSync(stagedUpdate.filePath) || !isValidPeHeader(stagedUpdate.filePath)) return false;

    try {
      const scriptPath = path.join(os.tmpdir(), `runelite-combat-sim-update-${process.pid}-${Date.now()}.cmd`);
      fs.writeFileSync(scriptPath, buildWindowsSwapBatchContent(), 'utf-8');
      const child = spawn(process.env.COMSPEC || 'cmd.exe', ['/d', '/c', scriptPath], {
        detached: true,
        windowsHide: true,
        stdio: 'ignore',
        env: {
          ...process.env,
          RL_UPD_TARGET: portableExePath,
          RL_UPD_STAGED: stagedUpdate.filePath,
          RL_UPD_PENDING: pendingPath,
          RL_UPD_RELAUNCH: relaunch ? '1' : '0',
        },
      });
      child.unref();
      swapScheduled = true;
      return true;
    } catch {
      return false;
    }
  };

  const installUpdateAndRestart = () => {
    if (!isPortable || !stagedUpdate) return false;
    relaunchOnSwap = true;
    app.quit();
    return true;
  };

  const handleWillQuit = () => {
    if (!stagedUpdate || !isPortable) return;
    if (relaunchOnSwap || autoUpdateEnabled) {
      applyPendingUpdateOnExit({ relaunch: relaunchOnSwap });
    }
  };

  const setAutoUpdateEnabled = (enabled) => {
    autoUpdateEnabled = Boolean(enabled);
    saveSettings();
    setState({ autoUpdateEnabled });
    return state;
  };

  cleanupStaleFiles();

  return {
    getState: () => state,
    checkForUpdates,
    setAutoUpdateEnabled,
    installUpdateAndRestart,
    handleWillQuit,
    scheduleStartupCheck: (delayMs = 4000) => {
      if (!app.isPackaged || !autoUpdateEnabled) return;
      const timer = setTimeout(() => {
        void checkForUpdates({ silent: true });
      }, delayMs);
      if (typeof timer.unref === 'function') timer.unref();
    },
  };
}

module.exports = {
  GITHUB_OWNER,
  GITHUB_REPO,
  PORTABLE_ASSET_NAME,
  parseSemver,
  compareSemver,
  normalizeVersion,
  extractExpectedSha256,
  selectPortableAsset,
  isValidPeHeader,
  buildWindowsSwapBatchContent,
  createAutoUpdater,
};
