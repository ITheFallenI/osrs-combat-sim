import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');

const DEV_PORT = process.env.PORT || '5173';
const DEV_URL = `http://127.0.0.1:${DEV_PORT}`;

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Vite still booting.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Vite dev server at ${url}`);
}

const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', DEV_PORT, '--strictPort'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

let electronProc = null;

function cleanup(exitCode = 0) {
  if (electronProc && !electronProc.killed) electronProc.kill();
  if (!vite.killed) vite.kill();
  process.exit(exitCode);
}

process.on('SIGINT', () => cleanup(0));
process.on('SIGTERM', () => cleanup(0));

try {
  await waitForServer(DEV_URL);
  const env = { ...process.env, ELECTRON_START_URL: DEV_URL };
  delete env.ELECTRON_RUN_AS_NODE;
  electronProc = spawn(electronBinary, ['.'], {
    stdio: 'inherit',
    env,
  });
  electronProc.on('exit', (code) => cleanup(code ?? 0));
} catch (err) {
  console.error(err);
  cleanup(1);
}
