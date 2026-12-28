/**
 * Electron `utilityProcess` entrypoint bundled into `electron/generated/runtimeSetupWorker.cjs`.
 *
 * Running first-launch cache download, sprite/font extraction, and Brotli packing in an isolated
 * utility process gives full `app.asar` filesystem access, keeps the RuneLite Setup window
 * completely smooth at 60 FPS, and immediately frees the ~212 MB OpenRS2 zip buffer back to the OS
 * when setup completes.
 */
import { type RuntimeSetupOptions, runRuntimeSetup } from './runtimeSetup';

interface ParentPortLike {
  on(event: 'message', listener: (event: { data: unknown }) => void): void;
  postMessage(message: unknown): void;
}

interface StartMessage {
  readonly type: 'start';
  readonly options: {
    readonly outputDir: string;
    readonly spriteManifestPath: string;
    readonly trimKeepListPath: string;
    readonly bzip2Dir: string;
    readonly localCacheZipPath?: string;
    readonly healthbarSourceDir?: string;
  };
}

interface CancelMessage {
  readonly type: 'cancel';
}

const port = (process as unknown as { parentPort?: ParentPortLike }).parentPort;
if (!port) {
  throw new Error('runtimeSetupWorker must be launched via Electron utilityProcess.fork');
}

let activeController: AbortController | null = null;

port.on('message', (event) => {
  const msg = event?.data as StartMessage | CancelMessage | undefined;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'cancel') {
    activeController?.abort();
    return;
  }

  if (msg.type === 'start') {
    if (activeController) return;
    activeController = new AbortController();
    const options: RuntimeSetupOptions = {
      ...msg.options,
      signal: activeController.signal,
      onProgress: (progress) => {
        port.postMessage({ type: 'progress', progress });
      },
    };
    runRuntimeSetup(options)
      .then((result) => {
        port.postMessage({ type: 'done', result });
        process.exit(0);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        port.postMessage({ type: 'error', message });
        process.exit(1);
      });
  }
});

port.postMessage({ type: 'ready' });
