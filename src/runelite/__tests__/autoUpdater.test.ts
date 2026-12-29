import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const autoUpdater = require('../../../electron/autoUpdater.cjs') as {
  parseSemver: (raw: string) => { major: number; minor: number; patch: number } | null;
  compareSemver: (a: string, b: string) => number;
  normalizeVersion: (raw: string) => string;
  extractExpectedSha256: (body: string) => string | null;
  selectPortableAsset: (release: unknown) => { name: string; downloadUrl: string; size: number } | null;
  buildWindowsSwapBatchContent: () => string;
};

describe('Electron portable autoUpdater helpers', () => {
  it('parses and compares semantic versions cleanly', () => {
    expect(autoUpdater.parseSemver('v1.2.0')).toEqual({ major: 1, minor: 2, patch: 0 });
    expect(autoUpdater.normalizeVersion('v1.2.1')).toBe('1.2.1');
    expect(autoUpdater.compareSemver('v1.2.1', '1.2.0')).toBe(1);
    expect(autoUpdater.compareSemver('1.2.0', 'v1.2.0')).toBe(0);
    expect(autoUpdater.compareSemver('1.1.9', '1.2.0')).toBe(-1);
    expect(autoUpdater.compareSemver('2.0.0', '1.99.99')).toBe(1);
    expect(autoUpdater.parseSemver('not-a-version')).toBeNull();
  });

  it('extracts SHA-256 checksum from GitHub release notes', () => {
    const hash = '0e56466ab1f2dd7912433e1689de1d3a6053970fc67f47c28a6c7846509da66d';
    expect(autoUpdater.extractExpectedSha256(`- **SHA-256:** \`${hash.toUpperCase()}\`\n`)).toBe(hash);
    expect(autoUpdater.extractExpectedSha256('No checksum in notes')).toBeNull();
  });

  it('selects the portable executable asset from a GitHub Release payload', () => {
    const picked = autoUpdater.selectPortableAsset({
      assets: [
        { name: 'checksums.txt', browser_download_url: 'https://github.com/a/b/checksums.txt', size: 120 },
        {
          name: 'RuneLite-Combat-Sim-Portable.exe',
          browser_download_url: 'https://github.com/a/b/RuneLite-Combat-Sim-Portable.exe',
          size: 112_932_331,
        },
      ],
    });
    expect(picked).toEqual({
      name: 'RuneLite-Combat-Sim-Portable.exe',
      downloadUrl: 'https://github.com/a/b/RuneLite-Combat-Sim-Portable.exe',
      size: 112_932_331,
    });
    expect(autoUpdater.selectPortableAsset({ assets: [] })).toBeNull();
  });

  it('builds a safe env-driven Windows swap batch script with backup rollback and optional relaunch', () => {
    const script = autoUpdater.buildWindowsSwapBatchContent();
    expect(script).toContain('RL_UPD_TARGET');
    expect(script).toContain('RL_UPD_STAGED');
    expect(script).toContain('ping -n 2 127.0.0.1 >nul');
    expect(script).toContain('copy /y /b "%RL_UPD_STAGED%" "%RL_UPD_TARGET%"');
    expect(script).toContain('move /y "%RL_UPD_BACKUP%" "%RL_UPD_TARGET%"');
    expect(script).toContain('if "%RL_UPD_RELAUNCH%"=="1" start "" "%RL_UPD_TARGET%"');
  });
});
