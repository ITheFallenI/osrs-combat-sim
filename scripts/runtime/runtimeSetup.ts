/**
 * Pure-Node first-launch asset setup for the cache-free public desktop release.
 *
 * Downloads the pinned OpenRS2 OSRS cache (verified by exact byte size + SHA-256) and RuneLite's
 * pinned HD healthbars, then generates interface sprites, animated click crosses, pixel fonts,
 * the Inferno arena map, and the trimmed `osrs-cache/cache.pack` into `outputDir`
 * (`%APPDATA%\scimgg\runtime-assets\`). No Jagex cache, sprite, font, or item-icon data is
 * bundled in the public executable; item icons are fetched and cached on demand by Electron.
 */
import { createHash } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';
import JSZip from 'jszip';
import {
  blendUnderlays,
  buildOverlayMinimapHsls,
  computeTileLights,
  drawMapSquareTerrain,
} from '../../src/components/minimapTerrain';
import { INFERNO_ARENA_MAP_IMAGE } from '../../src/encounters/inferno/arenaMapImage';
import { INFERNO_MAP_SQUARE } from '../../src/encounters/inferno/constants';
import type { CacheInfo } from '../../src/rs/cache/CacheInfo';
import { CacheSystem } from '../../src/rs/cache/CacheSystem';
import { Container } from '../../src/rs/cache/Container';
import { IndexType } from '../../src/rs/cache/IndexType';
import { MemoryStore } from '../../src/rs/cache/store/MemoryStore';
import {
  PACK_FORMAT_VERSION,
  PACK_HEADER_SIZE,
  PACK_MAGIC,
  PACK_MAX_CHUNK_LENGTH,
  PACK_MAX_NUMBER,
} from '../../src/rs/cache/store/PackedCacheStore';
import { Bzip2 } from '../../src/rs/compression/Bzip2';
import { ArchiveOverlayTypeLoader, ArchiveUnderlayTypeLoader } from '../../src/rs/config/flotype/FloTypeLoader';
import { ByteBuffer } from '../../src/rs/io/ByteBuffer';
import { MAP_SQUARE_SIZE, MapLoader } from '../../src/rs/map/MapLoader';
import { SpriteTextureLoader } from '../../src/rs/texture/SpriteTextureLoader';
import { generateFonts } from '../assets/generateFonts';
import {
  HEALTHBAR_PINS,
  HEALTHBAR_RECOLOURS,
  HEALTHBAR_SOURCE_BASE,
  HEALTHBAR_WIDTHS,
  type HealthbarRgb,
  healthbarFiles,
  RUNELITE_HEALTHBAR_COMMIT,
} from '../assets/healthbarSpec';
import { renderRecipe, type SpriteManifest, type SpriteRecipe, SpriteSource } from '../assets/spriteRecipes';
import { blankArchiveFiles } from '../cacheArchiveRewrites';
import { type DownloadLimits, download, fetchWithLimits } from '../httpsDownload';
import { PINNED_CACHE } from '../pinnedCache';
import { type ApngFrame, decodeRgbaPng, encodeApng, encodePng } from './pngCodec';

export const RUNTIME_SETUP_VERSION = 1;
export const OPENRS2_CACHE_URL = `https://archive.openrs2.org/caches/runescape/${PINNED_CACHE.id}/disk.zip`;

const compressBrotli = promisify(brotliCompress);
const PACK_CHUNK_SIZE = 1024 * 1024;
/** Quality 4 packs the ~98 MB decompressed cache in ~2–3 seconds while staying ~22 MB on disk. */
const RUNTIME_BROTLI_QUALITY = 4;

const FULL_CACHE_LIMITS: DownloadLimits = {
  idleMs: 60_000,
  deadlineMs: 45 * 60_000,
  maxBytes: PINNED_CACHE.diskZipBytes,
};

export type SetupStepId =
  | 'download-cache'
  | 'read-cache'
  | 'sprites'
  | 'fonts'
  | 'inferno-map'
  | 'pack-cache'
  | 'healthbars'
  | 'finalize';

export interface RuntimeSetupProgress {
  readonly stepId: SetupStepId;
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly label: string;
  readonly detail: string;
  /** Overall 0–100 progress percentage across all steps. */
  readonly percent: number;
  readonly bytesReceived?: number;
  readonly bytesTotal?: number;
}

export interface RuntimeSetupOptions {
  readonly outputDir: string;
  readonly spriteManifestPath: string;
  readonly trimKeepListPath: string;
  readonly bzip2Dir: string;
  /** Optional local path to the pinned OpenRS2 disk.zip (still strictly size + SHA-256 verified). */
  readonly localCacheZipPath?: string;
  /** Optional local directory holding the 10 RuneLite default healthbar PNGs (still SHA-256 verified). */
  readonly healthbarSourceDir?: string;
  readonly onProgress?: (progress: RuntimeSetupProgress) => void;
  readonly signal?: AbortSignal;
}

export interface RuntimeSetupResult {
  readonly version: number;
  readonly cacheId: number;
  readonly completedAt: string;
  readonly packSha256: string;
  readonly packBytes: number;
  readonly spriteCount: number;
  readonly fontCount: number;
  readonly healthbarCount: number;
}

const TOTAL_STEPS = 7;

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('Setup canceled by user.');
  }
}

function sha256Buffer(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function sha256FileStream(filePath: string, signal?: AbortSignal): Promise<{ bytes: number; sha256: string }> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    let bytes = 0;
    const stream = createReadStream(filePath);
    const onAbort = () => {
      stream.destroy(new Error('Setup canceled by user.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    stream.on('data', (chunk: string | Buffer) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      bytes += buf.length;
      hash.update(buf);
    });
    stream.on('error', (err) => {
      signal?.removeEventListener('abort', onAbort);
      reject(err);
    });
    stream.on('end', () => {
      signal?.removeEventListener('abort', onAbort);
      resolve({ bytes, sha256: hash.digest('hex') });
    });
  });
}

function writeAtomically(destPath: string, bytes: Uint8Array): void {
  mkdirSync(path.dirname(destPath), { recursive: true });
  const tmp = `${destPath}.${process.pid}.tmp`;
  writeFileSync(tmp, bytes);
  renameSync(tmp, destPath);
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function downloadPinnedCacheZip(
  destPath: string,
  onProgress: (received: number, total: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  mkdirSync(path.dirname(destPath), { recursive: true });
  const tmp = `${destPath}.tmp`;
  const cleanup = () => {
    try {
      unlinkSync(tmp);
    } catch {
      /* already gone */
    }
  };
  cleanup();

  const readBody = (res: IncomingMessage) =>
    new Promise<{ bytes: number; sha256: string }>((resolve, reject) => {
      const totalHeader = res.headers['content-length'];
      const total =
        typeof totalHeader === 'string' && Number.isFinite(Number.parseInt(totalHeader, 10))
          ? Number.parseInt(totalHeader, 10)
          : PINNED_CACHE.diskZipBytes;
      const out = createWriteStream(tmp);
      const hash = createHash('sha256');
      let received = 0;
      let lastReport = 0;

      const fail = (err: Error) => {
        signal?.removeEventListener('abort', onAbort);
        res.destroy(err);
        if (out.closed) cleanup();
        else out.once('close', cleanup).destroy();
        reject(err);
      };

      const onAbort = () => fail(new Error('Setup canceled by user.'));
      if (signal?.aborted) {
        fail(new Error('Setup canceled by user.'));
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });

      res.on('data', (chunk: Buffer) => {
        received += chunk.length;
        hash.update(chunk);
        const now = Date.now();
        if (now - lastReport >= 120 || received >= total) {
          lastReport = now;
          onProgress(received, total);
        }
      });
      res.on('error', fail);
      out.on('error', fail);
      out.on('finish', () => {
        signal?.removeEventListener('abort', onAbort);
        onProgress(received, total);
        resolve({ bytes: received, sha256: hash.digest('hex') });
      });
      res.pipe(out);
    });

  const { status, value } = await fetchWithLimits(OPENRS2_CACHE_URL, FULL_CACHE_LIMITS, readBody);
  if (!value) {
    cleanup();
    throw new Error(`OpenRS2 returned HTTP ${status} for cache ${PINNED_CACHE.id}.`);
  }
  if (value.bytes !== PINNED_CACHE.diskZipBytes) {
    cleanup();
    throw new Error(
      `Downloaded cache size mismatch: got ${value.bytes} bytes, expected ${PINNED_CACHE.diskZipBytes} bytes.`,
    );
  }
  if (value.sha256 !== PINNED_CACHE.diskZipSha256) {
    cleanup();
    throw new Error(
      `Downloaded cache SHA-256 mismatch: got ${value.sha256.slice(0, 12)}…, expected ${PINNED_CACHE.diskZipSha256.slice(0, 12)}….`,
    );
  }
  renameSync(tmp, destPath);
  return destPath;
}

async function resolveVerifiedCacheZip(
  options: RuntimeSetupOptions,
  tmpDir: string,
  emit: (p: RuntimeSetupProgress) => void,
): Promise<{ zipPath: string; deleteWhenDone: boolean }> {
  if (options.localCacheZipPath) {
    const zipPath = path.resolve(options.localCacheZipPath);
    if (!existsSync(zipPath)) {
      throw new Error(`Selected cache archive not found: ${zipPath}`);
    }
    const stat = statSync(zipPath);
    if (stat.size !== PINNED_CACHE.diskZipBytes) {
      throw new Error(
        `Selected cache zip is ${formatMb(stat.size)}, expected pinned OpenRS2 cache ${PINNED_CACHE.id} (${formatMb(PINNED_CACHE.diskZipBytes)}).`,
      );
    }
    emit({
      stepId: 'download-cache',
      stepIndex: 1,
      totalSteps: TOTAL_STEPS,
      label: `Verifying local OpenRS2 cache ${PINNED_CACHE.id}`,
      detail: `Checking SHA-256 of ${path.basename(zipPath)} (${formatMb(stat.size)})…`,
      percent: 25,
      bytesReceived: stat.size,
      bytesTotal: PINNED_CACHE.diskZipBytes,
    });
    const { sha256 } = await sha256FileStream(zipPath, options.signal);
    if (sha256 !== PINNED_CACHE.diskZipSha256) {
      throw new Error(
        `Selected cache zip SHA-256 does not match pinned OpenRS2 cache ${PINNED_CACHE.id} (got ${sha256.slice(0, 12)}…).`,
      );
    }
    emit({
      stepId: 'download-cache',
      stepIndex: 1,
      totalSteps: TOTAL_STEPS,
      label: `Verified OpenRS2 cache ${PINNED_CACHE.id}`,
      detail: `SHA-256 verified (${formatMb(stat.size)})`,
      percent: 48,
      bytesReceived: stat.size,
      bytesTotal: PINNED_CACHE.diskZipBytes,
    });
    return { zipPath, deleteWhenDone: false };
  }

  const downloadedZip = path.join(tmpDir, `openrs2-${PINNED_CACHE.id}-disk.zip`);
  emit({
    stepId: 'download-cache',
    stepIndex: 1,
    totalSteps: TOTAL_STEPS,
    label: `Downloading OSRS cache ${PINNED_CACHE.id} from OpenRS2`,
    detail: `0.0 MB / ${formatMb(PINNED_CACHE.diskZipBytes)}`,
    percent: 2,
    bytesReceived: 0,
    bytesTotal: PINNED_CACHE.diskZipBytes,
  });

  await downloadPinnedCacheZip(
    downloadedZip,
    (received, total) => {
      const ratio = total > 0 ? Math.min(1, received / total) : 0;
      emit({
        stepId: 'download-cache',
        stepIndex: 1,
        totalSteps: TOTAL_STEPS,
        label: `Downloading OSRS cache ${PINNED_CACHE.id} from OpenRS2`,
        detail: `${formatMb(received)} / ${formatMb(total)} (${Math.round(ratio * 100)}%)`,
        percent: Math.round(2 + ratio * 46),
        bytesReceived: received,
        bytesTotal: total,
      });
    },
    options.signal,
  );
  return { zipPath: downloadedZip, deleteWhenDone: true };
}

function encodeSpriteRecipe(source: SpriteSource, recipe: SpriteRecipe): Buffer {
  const image = renderRecipe(source, recipe);
  if (recipe.pages && recipe.pages.length > 1) {
    const [width, pageHeight] = recipe.size;
    const frameBytes = width * pageHeight * 4;
    const frames: ApngFrame[] = recipe.pages.map((page, index) => ({
      rgba: image.rgba.subarray(index * frameBytes, (index + 1) * frameBytes),
      delayMs: page.delay,
    }));
    return encodeApng(width, pageHeight, frames, 0);
  }
  return encodePng(image.width, image.height, image.rgba);
}

function stripPublicPrefix(manifestPath: string): string {
  return manifestPath.replace(/^public[/\\]/, '');
}

async function generateInfernoArenaMapPng(files: Map<string, ArrayBuffer>, outputDir: string): Promise<void> {
  const { configs, maps, sprites, textures } = IndexType.DAT2;
  const cache = CacheSystem.fromMap('dat2', files, [configs, maps, sprites, textures]);
  const config = cache.getIndex(configs);
  const cacheInfo: CacheInfo = {
    name: 'osrs',
    game: 'oldschool',
    environment: 'live',
    revision: PINNED_CACHE.builds[0].major,
    timestamp: PINNED_CACHE.timestamp,
    size: 0,
  };
  const underlays = new ArchiveUnderlayTypeLoader(cacheInfo, config.getArchive(1));
  const overlays = new ArchiveOverlayTypeLoader(cacheInfo, config.getArchive(4));
  const textureLoader = SpriteTextureLoader.load(cache.getIndex(textures), cache.getIndex(sprites));
  const mapData = await new MapLoader(cache.getIndex(maps), cacheInfo.revision).loadMapSquare(
    INFERNO_MAP_SQUARE.x,
    INFERNO_MAP_SQUARE.y,
  );
  if (!mapData) {
    throw new Error(`Inferno map square ${INFERNO_MAP_SQUARE.x},${INFERNO_MAP_SQUARE.y} missing from cache`);
  }

  const { bounds, pixelsPerTile, width, height } = INFERNO_ARENA_MAP_IMAGE;
  const pixels = new Uint32Array(width * height);
  drawMapSquareTerrain(
    {
      pixels,
      width,
      height,
      tileScale: pixelsPerTile,
      originX: -bounds.minX * pixelsPerTile,
      originY: -(MAP_SQUARE_SIZE - 1 - bounds.maxY) * pixelsPerTile,
    },
    mapData,
    blendUnderlays(mapData, underlays, 0),
    computeTileLights(mapData, 0),
    buildOverlayMinimapHsls(overlays, textureLoader),
    0,
  );

  const rgba = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  const relPath = INFERNO_ARENA_MAP_IMAGE.url.replace(/^\/+/, '');
  writeAtomically(path.join(outputDir, relPath), encodePng(width, height, rgba));
}

interface TrimKeepListFile {
  readonly indices: Readonly<Record<string, readonly number[]>>;
  readonly keptFiles?: Readonly<Record<string, readonly number[]>>;
}

function parseTrimKeepList(raw: unknown): TrimKeepListFile {
  if (raw && typeof raw === 'object' && 'indices' in raw) {
    return raw as TrimKeepListFile;
  }
  return { indices: raw as Readonly<Record<string, readonly number[]>> };
}

async function packKeptArchives(
  store: MemoryStore,
  keepSpec: TrimKeepListFile,
  onChunkProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const keepList = keepSpec.indices;
  const keptFiles = keepSpec.keptFiles ?? {};
  const indexIds = Object.keys(keepList)
    .map(Number)
    .sort((a, b) => (a === 255 ? -1 : b === 255 ? 1 : a - b));

  const directory: number[] = [];
  const writeVarint = (value: number): void => {
    if (value > PACK_MAX_NUMBER) throw new Error(`[runtime-setup] ${value} exceeds 32-bit varint`);
    let rest = value;
    for (; rest >= 0x80; rest = Math.floor(rest / 0x80)) directory.push((rest & 0x7f) | 0x80);
    directory.push(rest);
  };

  const blankingIndices = new Set<number>();
  for (const key of Object.keys(keptFiles)) {
    const idx = Number(key.split(':')[0]);
    if (Number.isFinite(idx)) blankingIndices.add(idx);
  }
  const upstreamCache =
    blankingIndices.size > 0 ? new CacheSystem(CacheSystem.loadIndicesFromStore('dat2', store)) : null;

  const chunks: Uint8Array[][] = [];
  writeVarint(indexIds.length);

  for (const indexId of indexIds) {
    assertNotAborted(signal);
    const idxFile = store.getIndexFile(indexId);
    if (!idxFile) throw new Error(`Missing index file for index ${indexId}`);
    const archiveCount = Math.floor(idxFile.byteLength / 6);
    const requestedIds = [...(keepList[String(indexId)] ?? [])].sort((a, b) => a - b);

    const decodedArchives: Array<[number, Uint8Array]> = [];
    for (const archiveId of requestedIds) {
      const raw = store.read(indexId, archiveId);
      if (raw.length === 0) continue;
      const { data } = Container.decode(new ByteBuffer(raw));
      if (data.length === 0) continue;
      let bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const keepKey = `${indexId}:${archiveId}`;
      const keepIds = keptFiles[keepKey];
      if (keepIds && upstreamCache) {
        const fileIds = upstreamCache.getIndex(indexId).getFileIds(archiveId) ?? [];
        if (fileIds.length >= 2) {
          bytes = blankArchiveFiles(bytes, fileIds, new Set(keepIds), keepKey);
        }
      }
      decodedArchives.push([archiveId, bytes]);
    }

    writeVarint(indexId);
    writeVarint(archiveCount);
    writeVarint(decodedArchives.length);

    let room = 0;
    let nextId = 0;
    for (const [archiveId, data] of decodedArchives) {
      writeVarint(archiveId - nextId);
      writeVarint(data.length);
      nextId = archiveId + 1;
      if (data.length > room) {
        chunks.push([]);
        room = PACK_CHUNK_SIZE;
      }
      chunks[chunks.length - 1]!.push(data);
      room -= data.length;
    }
  }

  const lengths = chunks.map((chunk) => chunk.reduce((sum, a) => sum + a.length, 0));
  const longest = Math.max(0, ...lengths);
  if (longest > PACK_MAX_CHUNK_LENGTH) {
    throw new Error(`Packed cache chunk (${longest} bytes) exceeds reader limit (${PACK_MAX_CHUNK_LENGTH})`);
  }

  // Compress chunks in small concurrent batches to stay fast without spiking memory.
  const packed: Buffer[] = new Array(chunks.length);
  let completed = 0;
  const concurrency = 4;
  let cursor = 0;

  async function compressNext(): Promise<void> {
    while (true) {
      const i = cursor++;
      if (i >= chunks.length) return;
      assertNotAborted(signal);
      const rawChunk = Buffer.concat(chunks[i]!);
      const win = Math.ceil(Math.log2(rawChunk.length + 16));
      packed[i] = await compressBrotli(rawChunk, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: RUNTIME_BROTLI_QUALITY,
          [constants.BROTLI_PARAM_LGWIN]: Math.min(
            Math.max(win, constants.BROTLI_MIN_WINDOW_BITS),
            constants.BROTLI_MAX_WINDOW_BITS,
          ),
          [constants.BROTLI_PARAM_SIZE_HINT]: rawChunk.length,
        },
      });
      completed++;
      onChunkProgress(completed, chunks.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, chunks.length)) }, () => compressNext()));

  writeVarint(packed.length);
  for (let i = 0; i < packed.length; i++) {
    writeVarint(packed[i]!.length);
    writeVarint(lengths[i]!);
  }

  const header = Buffer.alloc(PACK_HEADER_SIZE);
  header.writeUInt32BE(PACK_MAGIC, 0);
  header.writeUInt16BE(PACK_FORMAT_VERSION, 4);
  header.writeUInt32BE(directory.length, 6);
  return new Uint8Array(Buffer.concat([header, Buffer.from(directory), ...packed]));
}

function recolorHealthbarPng(originalPng: Uint8Array, colour: (rgb: HealthbarRgb) => HealthbarRgb): Buffer {
  const { width, height, rgba } = decodeRgbaPng(originalPng);
  const out = new Uint8Array(rgba);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    const [r, g, b] = colour([out[i]!, out[i + 1]!, out[i + 2]!]);
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
  }
  return encodePng(width, height, out);
}

async function setupHealthbars(
  outputDir: string,
  healthbarSourceDir: string | undefined,
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<number> {
  const hbDir = path.join(outputDir, 'assets', 'ui', 'healthbar');
  mkdirSync(hbDir, { recursive: true });

  const originals = Object.entries(HEALTHBAR_PINS);
  let done = 0;
  for (const [name, expectedSha] of originals) {
    assertNotAborted(signal);
    const dest = path.join(hbDir, name);
    let bytes: Buffer | null = null;

    if (existsSync(dest)) {
      const existing = readFileSync(dest);
      if (sha256Buffer(existing) === expectedSha) bytes = existing;
    }

    if (!bytes && healthbarSourceDir) {
      const localSrc = path.join(healthbarSourceDir, name);
      if (!existsSync(localSrc)) {
        throw new Error(`Missing local healthbar source file: ${localSrc}`);
      }
      bytes = readFileSync(localSrc);
    }

    if (!bytes) {
      const url = `${HEALTHBAR_SOURCE_BASE}/${name}`;
      const { status, body } = await download(url);
      if (!body) throw new Error(`HTTP ${status} fetching RuneLite healthbar ${name}`);
      bytes = body;
    }

    const actual = sha256Buffer(bytes);
    if (actual !== expectedSha) {
      throw new Error(`RuneLite healthbar ${name} SHA-256 mismatch (got ${actual.slice(0, 12)}…)`);
    }
    writeAtomically(dest, bytes);
    done++;
    onProgress(done, originals.length);
  }

  for (const { prefix, from, colour } of HEALTHBAR_RECOLOURS) {
    for (const width of HEALTHBAR_WIDTHS) {
      assertNotAborted(signal);
      const original = readFileSync(path.join(hbDir, `${from}_${width}px.png`));
      writeAtomically(path.join(hbDir, `${prefix}_${width}px.png`), recolorHealthbarPng(original, colour));
    }
  }

  return healthbarFiles().length;
}

/**
 * Runs the complete first-launch setup pipeline into `options.outputDir`.
 * Idempotent and crash-safe (all outputs and the final marker are written atomically).
 */
export async function runRuntimeSetup(options: RuntimeSetupOptions): Promise<RuntimeSetupResult> {
  const emit = (progress: RuntimeSetupProgress) => options.onProgress?.(progress);
  mkdirSync(options.outputDir, { recursive: true });
  const tmpDir = path.join(options.outputDir, '.tmp');
  mkdirSync(tmpDir, { recursive: true });

  let downloadedZipToDelete: string | null = null;
  try {
    assertNotAborted(options.signal);

    // Step 1: Download or verify OpenRS2 cache zip.
    const { zipPath, deleteWhenDone } = await resolveVerifiedCacheZip(options, tmpDir, emit);
    if (deleteWhenDone) downloadedZipToDelete = zipPath;

    assertNotAborted(options.signal);

    // Step 2: Initialize Bzip2 WASM and unpack main_file_cache.* from disk.zip.
    emit({
      stepId: 'read-cache',
      stepIndex: 2,
      totalSteps: TOTAL_STEPS,
      label: 'Opening OSRS cache archive',
      detail: 'Loading Bzip2 decoder and reading cache tables…',
      percent: 50,
    });
    process.env.SCIM_BZIP2_DIR = options.bzip2Dir;
    await Bzip2.initWasm();
    const zip = await JSZip.loadAsync(readFileSync(zipPath));
    const files = new Map<string, ArrayBuffer>();
    for (const entry of Object.values(zip.files)) {
      const name = path.basename(entry.name);
      if (!entry.dir && name.startsWith('main_file_cache.')) {
        files.set(name, await entry.async('arraybuffer'));
      }
    }

    assertNotAborted(options.signal);

    // Step 3: Extract all interface sprites & animated click crosses.
    const manifest = JSON.parse(readFileSync(options.spriteManifestPath, 'utf-8')) as SpriteManifest;
    if (manifest.cache !== PINNED_CACHE.id) {
      throw new Error(`sprite-manifest.json expects cache ${manifest.cache}, not ${PINNED_CACHE.id}`);
    }
    emit({
      stepId: 'sprites',
      stepIndex: 3,
      totalSteps: TOTAL_STEPS,
      label: 'Extracting interface sprites',
      detail: `0 / ${manifest.sprites.length} sprites`,
      percent: 55,
    });
    const spriteCache = CacheSystem.fromMap('dat2', files, [8]);
    const spriteSource = new SpriteSource(spriteCache.getIndex(8));
    for (let i = 0; i < manifest.sprites.length; i++) {
      if (i % 100 === 0) {
        assertNotAborted(options.signal);
        const ratio = i / manifest.sprites.length;
        emit({
          stepId: 'sprites',
          stepIndex: 3,
          totalSteps: TOTAL_STEPS,
          label: 'Extracting interface sprites',
          detail: `${i} / ${manifest.sprites.length} sprites`,
          percent: Math.round(55 + ratio * 13),
        });
      }
      const recipe = manifest.sprites[i]!;
      const rel = stripPublicPrefix(recipe.path);
      const outPath = path.join(options.outputDir, rel);
      writeAtomically(outPath, encodeSpriteRecipe(spriteSource, recipe));
    }

    assertNotAborted(options.signal);

    // Step 4: Generate the 5 pixel TTF fonts.
    emit({
      stepId: 'fonts',
      stepIndex: 4,
      totalSteps: TOTAL_STEPS,
      label: 'Generating RuneScape pixel fonts',
      detail: 'Building RuneScape Plain, Bold, Quill, and Small TrueType fonts…',
      percent: 69,
    });
    const fonts = generateFonts(CacheSystem.fromMap('dat2', files, [8, 13]), path.join(options.outputDir, 'fonts'));

    assertNotAborted(options.signal);

    // Step 5: Bake Inferno arena terrain map.
    emit({
      stepId: 'inferno-map',
      stepIndex: 5,
      totalSteps: TOTAL_STEPS,
      label: 'Rendering Inferno arena map',
      detail: 'Baking level-0 map square terrain…',
      percent: 72,
    });
    await generateInfernoArenaMapPng(files, options.outputDir);

    assertNotAborted(options.signal);

    // Step 6: Pack trimmed runtime cache.pack.
    const keepSpec = parseTrimKeepList(JSON.parse(readFileSync(options.trimKeepListPath, 'utf-8')));
    emit({
      stepId: 'pack-cache',
      stepIndex: 6,
      totalSteps: TOTAL_STEPS,
      label: 'Packing trimmed 3D combat cache',
      detail: 'Extracting encounter models, animations, textures, and sounds…',
      percent: 76,
    });
    const store = MemoryStore.fromFiles(files);
    const packBytes = await packKeptArchives(
      store,
      keepSpec,
      (done, total) => {
        const ratio = total > 0 ? done / total : 1;
        emit({
          stepId: 'pack-cache',
          stepIndex: 6,
          totalSteps: TOTAL_STEPS,
          label: 'Packing trimmed 3D combat cache',
          detail: `Compressing cache chunks (${done} / ${total})…`,
          percent: Math.round(78 + ratio * 14),
        });
      },
      options.signal,
    );
    files.clear();

    const packSha256 = sha256Buffer(packBytes);
    const cacheDir = path.join(options.outputDir, 'osrs-cache');
    mkdirSync(cacheDir, { recursive: true });
    writeAtomically(path.join(cacheDir, 'cache.pack'), packBytes);
    writeAtomically(path.join(cacheDir, 'keys.json'), Buffer.from('[]\n', 'utf-8'));
    const cacheManifest = {
      id: PINNED_CACHE.id,
      scope: PINNED_CACHE.scope,
      game: PINNED_CACHE.game,
      language: PINNED_CACHE.language,
      environment: PINNED_CACHE.environment,
      timestamp: PINNED_CACHE.timestamp,
      builds: PINNED_CACHE.builds,
      size: packBytes.byteLength,
      fetchedAt: new Date().toISOString(),
      source: `openrs2:${PINNED_CACHE.id}`,
      trimmed: true,
      trimmedAt: new Date().toISOString(),
      trimmedFromSha256: PINNED_CACHE.diskZipSha256,
      trimmedFromBytes: PINNED_CACHE.diskZipBytes,
      packSha256,
      packBytes: packBytes.byteLength,
    };
    writeAtomically(path.join(cacheDir, 'manifest.json'), Buffer.from(`${JSON.stringify(cacheManifest, null, 2)}\n`));

    assertNotAborted(options.signal);

    // Step 7: Fetch and recolor RuneLite HD healthbars.
    emit({
      stepId: 'healthbars',
      stepIndex: 7,
      totalSteps: TOTAL_STEPS,
      label: 'Downloading RuneLite HD healthbars',
      detail: `Fetching pinned sprites (RuneLite ${RUNELITE_HEALTHBAR_COMMIT.slice(0, 8)})…`,
      percent: 93,
    });
    const healthbarCount = await setupHealthbars(
      options.outputDir,
      options.healthbarSourceDir,
      (done, total) => {
        emit({
          stepId: 'healthbars',
          stepIndex: 7,
          totalSteps: TOTAL_STEPS,
          label: 'Downloading RuneLite HD healthbars',
          detail: `Verified ${done} / ${total} healthbars`,
          percent: Math.round(93 + (done / total) * 5),
        });
      },
      options.signal,
    );

    const result: RuntimeSetupResult = {
      version: RUNTIME_SETUP_VERSION,
      cacheId: PINNED_CACHE.id,
      completedAt: new Date().toISOString(),
      packSha256,
      packBytes: packBytes.byteLength,
      spriteCount: manifest.sprites.length,
      fontCount: fonts.length,
      healthbarCount,
    };

    writeAtomically(
      path.join(options.outputDir, 'setup-complete.json'),
      Buffer.from(`${JSON.stringify(result, null, 2)}\n`),
    );

    emit({
      stepId: 'finalize',
      stepIndex: TOTAL_STEPS,
      totalSteps: TOTAL_STEPS,
      label: 'Setup complete',
      detail: `Ready! ${result.spriteCount} sprites, ${result.fontCount} fonts, and ${(result.packBytes / 1024 / 1024).toFixed(1)} MB trimmed cache prepared.`,
      percent: 100,
    });

    return result;
  } finally {
    if (downloadedZipToDelete) {
      try {
        rmSync(downloadedZipToDelete, { force: true });
      } catch {
        /* ignore cleanup errors */
      }
    }
    try {
      rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore cleanup errors */
    }
  }
}
