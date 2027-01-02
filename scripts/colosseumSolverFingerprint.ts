import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const FINGERPRINT_DIRS = ['src/encounters/colosseum', 'src/npcs/colosseum'] as const;

const FINGERPRINT_FILES = [
  'src/scenario/colosseumSolver.ts',
  'src/scenario/colosseumSimulation.ts',
  'src/scenario/colosseumCombat.ts',
  'src/scenario/colosseumSolverCache.ts',
  'src/scenario/customScenario.ts',
  'src/scenario/colosseumPresets.ts',
  'src/encounters/solHeredit/SolHereditEncounter.ts',
  'src/encounters/solHeredit/modifierEffects.ts',
  'src/encounters/catalog.ts',
  'src/encounters/simulationEngineFactory.ts',
  'src/core/SimulationEngine.ts',
  'scripts/solverCacheCatalog.ts',
] as const;

function collectTsFiles(rootDir: string, relDir: string, out: string[]): void {
  const absDir = path.join(rootDir, relDir);
  if (!existsSync(absDir)) return;
  for (const entry of readdirSync(absDir)) {
    if (entry === '__tests__') continue;
    const rel = `${relDir}/${entry}`;
    const full = path.join(rootDir, rel);
    const st = statSync(full);
    if (st.isDirectory()) collectTsFiles(rootDir, rel, out);
    else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) out.push(rel);
  }
}

/**
 * Computes a deterministic hash of all solver, wave, NPC, and combat modules that can affect
 * Colosseum solver plans or cache serialization, automatically invalidating caches on source changes.
 */
export function computeColosseumSolverFingerprint(repoRoot: string): string {
  const files = new Set<string>(FINGERPRINT_FILES);
  for (const dir of FINGERPRINT_DIRS) {
    const found: string[] = [];
    collectTsFiles(repoRoot, dir, found);
    for (const rel of found) files.add(rel);
  }
  const hash = createHash('sha256');
  for (const rel of [...files].sort()) {
    const full = path.join(repoRoot, rel);
    const raw = readFileSync(full, 'utf-8').replace(/\r\n/g, '\n');
    hash.update(`${rel}\0${raw}\0`);
  }
  return hash.digest('hex').slice(0, 16);
}
