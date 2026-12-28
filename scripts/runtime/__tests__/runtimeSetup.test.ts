import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CacheSystem } from '../../../src/rs/cache/CacheSystem';
import { PackedCacheStore } from '../../../src/rs/cache/store/PackedCacheStore';
import { Brotli } from '../../../src/rs/compression/Brotli';
import { PINNED_CACHE } from '../../pinnedCache';
import { isPngBuffer } from '../pngCodec';
import { RUNTIME_SETUP_VERSION, runRuntimeSetup } from '../runtimeSetup';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const FULL_CACHE_ZIP = path.join(REPO_ROOT, '.setup-cache', `openrs2-${PINNED_CACHE.id}-disk.zip`);
const HEALTHBAR_DIR = path.join(REPO_ROOT, 'public', 'assets', 'ui', 'healthbar');
const SPRITE_MANIFEST = path.join(REPO_ROOT, 'scripts', 'assets', 'sprite-manifest.json');
const EXISTING_PACK = path.join(REPO_ROOT, 'public', 'osrs-cache', 'cache.pack');
const BZIP2_DIR = path.join(REPO_ROOT, 'public');

const tempDirs: string[] = [];
const prevBzip2Env = process.env.SCIM_BZIP2_DIR;

afterEach(() => {
  if (prevBzip2Env === undefined) delete process.env.SCIM_BZIP2_DIR;
  else process.env.SCIM_BZIP2_DIR = prevBzip2Env;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('runtimeSetup', () => {
  it('rejects a local cache zip whose size does not match pinned cache 2772', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'scim-runtime-setup-bad-'));
    tempDirs.push(dir);
    const badZip = path.join(dir, 'bad.zip');
    writeFileSync(badZip, Buffer.from('not a valid cache zip'));

    await expect(
      runRuntimeSetup({
        outputDir: path.join(dir, 'out'),
        spriteManifestPath: SPRITE_MANIFEST,
        trimKeepListPath: path.join(dir, 'keep.json'),
        bzip2Dir: BZIP2_DIR,
        localCacheZipPath: badZip,
      }),
    ).rejects.toThrow(/expected pinned OpenRS2 cache 2772/i);
  });

  it('generates sprites, fonts, Inferno map, healthbars, and valid cache.pack into a fresh directory', async () => {
    if (!existsSync(FULL_CACHE_ZIP) || !existsSync(EXISTING_PACK) || !existsSync(HEALTHBAR_DIR)) {
      return;
    }

    const dir = mkdtempSync(path.join(os.tmpdir(), 'scim-runtime-setup-full-'));
    tempDirs.push(dir);

    // Build integer-only keep-list matching scripts/build-cachefree-release.mts (including 9:0 kept textures)
    await Brotli.init();
    const packBuf = readFileSync(EXISTING_PACK);
    const ab = packBuf.buffer.slice(packBuf.byteOffset, packBuf.byteOffset + packBuf.byteLength);
    const existing = new PackedCacheStore(ab);
    const keepList: Record<string, number[]> = {};
    for (let idx = 0; idx <= 255; idx++) {
      if (!existing.hasIndex(idx)) continue;
      const ids: number[] = [];
      for (let a = 0; a < existing.archiveCount(idx); a++) {
        if (existing.hasArchive(idx, a)) ids.push(a);
      }
      keepList[String(idx)] = ids;
    }
    const existingCache = CacheSystem.fromStore(existing, [9]);
    const keptTextureIds = existingCache
      .getIndex(9)
      .getArchive(0)
      .files.filter((f) => f.data.length > 0)
      .map((f) => f.id);
    const keepListPath = path.join(dir, 'trim-keep-list.json');
    writeFileSync(keepListPath, JSON.stringify({ indices: keepList, keptFiles: { '9:0': keptTextureIds } }));

    const outDir = path.join(dir, 'runtime-assets');
    const seenSteps = new Set<string>();
    const result = await runRuntimeSetup({
      outputDir: outDir,
      spriteManifestPath: SPRITE_MANIFEST,
      trimKeepListPath: keepListPath,
      bzip2Dir: BZIP2_DIR,
      localCacheZipPath: FULL_CACHE_ZIP,
      healthbarSourceDir: HEALTHBAR_DIR,
      onProgress: (p) => seenSteps.add(p.stepId),
    });

    expect(result.version).toBe(RUNTIME_SETUP_VERSION);
    expect(result.cacheId).toBe(PINNED_CACHE.id);
    expect(result.spriteCount).toBe(1740);
    expect(result.fontCount).toBe(5);
    expect(result.healthbarCount).toBe(30);
    expect(result.packBytes).toBeGreaterThan(5 * 1024 * 1024);
    expect(seenSteps.has('download-cache')).toBe(true);
    expect(seenSteps.has('sprites')).toBe(true);
    expect(seenSteps.has('fonts')).toBe(true);
    expect(seenSteps.has('inferno-map')).toBe(true);
    expect(seenSteps.has('pack-cache')).toBe(true);
    expect(seenSteps.has('healthbars')).toBe(true);
    expect(seenSteps.has('finalize')).toBe(true);

    // Verify generated outputs exist and parse cleanly
    expect(existsSync(path.join(outDir, 'setup-complete.json'))).toBe(true);
    expect(existsSync(path.join(outDir, 'fonts', 'RuneScape-Plain-11.ttf'))).toBe(true);
    expect(existsSync(path.join(outDir, 'assets', 'ui', 'healthbar', 'teal_front_100px.png'))).toBe(true);
    expect(isPngBuffer(readFileSync(path.join(outDir, 'yellow_click.webp')))).toBe(true);
    expect(isPngBuffer(readFileSync(path.join(outDir, 'assets', 'encounters', 'inferno-arena-map.webp')))).toBe(true);

    const outManifest = JSON.parse(readFileSync(path.join(outDir, 'osrs-cache', 'manifest.json'), 'utf-8'));
    expect(outManifest.id).toBe(PINNED_CACHE.id);
    expect(outManifest.packSha256).toBe(result.packSha256);

    const outPack = readFileSync(path.join(outDir, 'osrs-cache', 'cache.pack'));
    const outAb = outPack.buffer.slice(outPack.byteOffset, outPack.byteOffset + outPack.byteLength);
    const repacked = new PackedCacheStore(outAb);
    expect(repacked.hasIndex(255)).toBe(true);
    expect(repacked.hasIndex(2)).toBe(true);
    expect(repacked.hasArchive(2, 10)).toBe(true);
    const repackedCache = CacheSystem.fromStore(repacked, [9]);
    const repackedTextureIds = repackedCache
      .getIndex(9)
      .getArchive(0)
      .files.filter((f) => f.data.length > 0)
      .map((f) => f.id);
    expect(repackedTextureIds).toEqual(keptTextureIds);
  }, 60_000);
});
