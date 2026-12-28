import type { BZ2Module } from '@foxglove/wasm-bz2/wasm/module';

/**
 * Node only: scripts and tests read the full upstream cache, which holds bzip2. The app's own cache
 * does not, so a browser never loads this decoder.
 */
export async function createWasmBzip2Module(): Promise<BZ2Module> {
  const { existsSync, readFileSync } = process.getBuiltinModule('node:fs');
  const { createRequire } = process.getBuiltinModule('node:module');
  const pathMod = process.getBuiltinModule('node:path');
  const customDir = process.env.SCIM_BZIP2_DIR;
  if (customDir) {
    const modPath = pathMod.join(customDir, 'bzip2-module.js');
    const wasmPath = pathMod.join(customDir, 'bzip2.wasm');
    if (existsSync(modPath) && existsSync(wasmPath)) {
      const req = createRequire(modPath);
      const cjsMod = { exports: {} as unknown };
      // Evaluate the UMD Emscripten loader in a CommonJS wrapper so `"type": "module"` in package.json
      // cannot hide `module.exports` behind an empty ESM namespace when loading `bzip2-module.js`.
      const loader = new Function(
        'module',
        'exports',
        'require',
        '__filename',
        '__dirname',
        readFileSync(modPath, 'utf-8'),
      );
      loader(cjsMod, cjsMod.exports, req, modPath, customDir);
      const customFactory = cjsMod.exports;
      if (typeof customFactory !== 'function') {
        throw new Error(`Failed to load Bzip2 WASM factory from ${modPath}`);
      }
      return await (customFactory as (opts: Record<string, unknown>) => Promise<BZ2Module>)({
        wasmBinary: readFileSync(wasmPath),
      });
    }
  }

  // Assembled at runtime so the client bundler cannot follow it. A literal specifier pulls the
  // package's Emscripten glue into the browser build, where Vite's wasm plugin gives module.wasm a
  // top-level await that the glue require()s — rolldown rejects that with REQUIRE_TLA and the
  // production build fails.
  const packageDir = ['@foxglove', 'wasm-bz2', 'wasm'].join('/');
  const moduleExports = await import(/* @vite-ignore */ `${packageDir}/module.js`);
  const factory = (moduleExports as Record<string, unknown>).default ?? moduleExports;
  if (typeof factory !== 'function') {
    throw new Error('Failed to load WASM module factory in Node.js');
  }
  // Read here and handed over as `wasmBinary`. Under a DOM test environment (happy-dom) the glue
  // also sees `window`, takes itself for a browser and fetches module.wasm from the page's origin
  // (http://localhost:3000), which can hang rather than fail until the suite times out.
  const wasmBinary = readFileSync(createRequire(import.meta.url).resolve(`${packageDir}/module.wasm`));
  return await (factory as (opts: Record<string, unknown>) => Promise<BZ2Module>)({ wasmBinary });
}
