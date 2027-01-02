import type { ObjTypeLoader } from '../rs/config/objtype/ObjTypeLoader';
import { PrayerType } from '../types/simulation';
import { FIGHT_LIMIT, type FightPolicy } from './colosseumCombat';
import {
  type ColosseumSolvePlan,
  type SolverRoute,
  type SolverTile,
  type SolverWaypoint,
  simulateRoute,
} from './colosseumSimulation';
import { type ColosseumSolveReport, moveAt, solverScenario } from './colosseumSolver';
import { COLOSSEUM_SOLVER_CACHE_VERSION } from './colosseumSolverVersion';
import { type CustomScenarioConfig, defaultColosseumStart } from './customScenario';

export { COLOSSEUM_SOLVER_CACHE_VERSION } from './colosseumSolverVersion';

type CompactWaypoint = readonly [number, number, number] | readonly [number, number, number, string];

export interface CachedSolvePlanRecipe {
  readonly id: string;
  readonly name: string;
  readonly w: readonly CompactWaypoint[];
  readonly fullL?: readonly [number, number, number, number];
  readonly pull?: ColosseumSolvePlan['pull'];
  readonly waitForTarget?: ColosseumSolvePlan['waitForTarget'];
  readonly policy?: FightPolicy;
  readonly prayers?: string;
}

export interface CachedSolveReport {
  readonly v: string;
  readonly tested: number;
  readonly fullWave?: boolean;
  readonly horizonTicks: number;
  readonly range: number;
  readonly easiestIndex?: number;
  readonly relaxedIndex?: number;
  readonly routes: readonly CachedSolvePlanRecipe[];
}

export interface PrecomputedSolverPack {
  readonly version: string;
  readonly entries: Readonly<Record<string, CachedSolveReport>>;
}

interface StoredSolveRecord {
  readonly key: string;
  readonly accessedAt: number;
  readonly entry: CachedSolveReport;
}

const MAX_MEMORY_REPORTS = 48;
const MAX_IDB_ENTRIES = 250;
const IDB_NAME = 'scimgg-colosseum-solver-cache';
const IDB_VERSION = 1;
const IDB_STORE = 'reports';

const memoryCache = new Map<string, ColosseumSolveReport>();
let precomputedPromise: Promise<PrecomputedSolverPack | null> | null = null;
let idbPromise: Promise<IDBDatabase | null> | null = null;

function prayerToChar(prayer: PrayerType | null): string {
  if (prayer === PrayerType.ProtectRange) return 'R';
  if (prayer === PrayerType.ProtectMagic) return 'M';
  if (prayer === PrayerType.ProtectMelee) return 'E';
  return '.';
}

function charToPrayer(ch: string | undefined): PrayerType | null {
  if (ch === 'R') return PrayerType.ProtectRange;
  if (ch === 'M') return PrayerType.ProtectMagic;
  if (ch === 'E') return PrayerType.ProtectMelee;
  return null;
}

function encodeWaypoints(waypoints: readonly SolverWaypoint[]): CompactWaypoint[] {
  return waypoints.map((wp) => {
    const defaultNote = `Move to (${wp.tile[0]}, ${wp.tile[1]})`;
    return wp.note && wp.note !== defaultNote
      ? [wp.tickOffset, wp.tile[0], wp.tile[1], wp.note]
      : [wp.tickOffset, wp.tile[0], wp.tile[1]];
  });
}

function decodeWaypoints(compact: readonly CompactWaypoint[]): SolverWaypoint[] {
  return compact.map((item) => {
    const [tickOffset, x, y, note] = item;
    const tile: SolverTile = [x, y];
    return note ? { tickOffset, tile, note } : moveAt(tickOffset, tile);
  });
}

function routeFamilyKey(plan: ColosseumSolvePlan): string {
  const family = plan.name.split(' / ')[0] ?? plan.name;
  const phaseEnd = plan.fight?.policy?.phases?.at(-1)?.waypoints.at(-1)?.tile.join(',') ?? '';
  return `${family}|${plan.pull?.label ?? ''}|${plan.fullL ? phaseEnd || 'fl' : ''}`;
}

function tacticKey(plan: ColosseumSolvePlan): string {
  const policy = plan.fight?.policy;
  return [
    routeFamilyKey(plan),
    policy?.focus ?? '',
    policy?.longWalk ? 1 : 0,
    policy?.lightSwitches ? 1 : 0,
    policy?.paced ? 1 : 0,
    policy?.styleSafe ? 1 : 0,
  ].join('|');
}

/**
 * Canonical cache key capturing every scenario and solver parameter that can change plans,
 * automatically invalidated whenever `COLOSSEUM_SOLVER_CACHE_VERSION` changes.
 */
export function buildColosseumSolverKey(
  scenario: CustomScenarioConfig,
  horizonTicks: number,
  includeWarband: boolean,
  range: number,
): string {
  const fullWave = horizonTicks === 0;
  const effectiveWarband = fullWave || includeWarband;
  const effectiveRange = fullWave ? 10 : range;
  const base = solverScenario(scenario, effectiveWarband);
  const startMode = base.colosseumStart ?? defaultColosseumStart(base.playerTile);
  const placements = base.placements.map((p) => {
    const mode = p.kind === 'manticore' && p.manticoreMode && p.manticoreMode !== 'uncharged' ? p.manticoreMode : '';
    const delay = p.spawnDelayTicks ?? 0;
    return delay ? [p.kind, p.x, p.y, mode, delay] : mode ? [p.kind, p.x, p.y, mode] : [p.kind, p.x, p.y];
  });
  const destroyed = base.destroyedPillars
    ? Object.entries(base.destroyedPillars)
        .filter(([, gone]) => Boolean(gone))
        .map(([key]) => key)
        .sort()
    : [];
  const modifiers = base.modifiers
    ? Object.entries(base.modifiers)
        .filter(([, tier]) => tier > 0)
        .sort(([a], [b]) => a.localeCompare(b))
    : [];
  const reinforcements = base.reinforcements?.length ? base.reinforcements : undefined;

  return JSON.stringify([
    COLOSSEUM_SOLVER_CACHE_VERSION,
    horizonTicks,
    effectiveWarband ? 1 : 0,
    effectiveRange,
    startMode,
    base.waveNumber ?? 1,
    base.redFlag ? 1 : 0,
    base.manticoreFirstStyle ?? 'random',
    base.playerTile,
    placements,
    destroyed,
    modifiers,
    reinforcements ?? [],
  ]);
}

export function encodeSolveRecipe(plan: ColosseumSolvePlan): CachedSolvePlanRecipe {
  const sourceWaypoints = plan.openingWaypoints ?? plan.waypoints;
  const prayers = plan.fight
    ? plan.frames
        .map((f) => prayerToChar(f.samplePrayer))
        .join('')
        .replace(/\.+$/, '')
    : undefined;
  return {
    id: plan.id,
    name: plan.name,
    w: encodeWaypoints(sourceWaypoints),
    ...(plan.fullL ? { fullL: [...plan.fullL.corner, ...plan.fullL.bait] as const } : {}),
    ...(plan.pull ? { pull: plan.pull } : {}),
    ...(plan.waitForTarget ? { waitForTarget: plan.waitForTarget } : {}),
    ...(plan.fight ? { policy: plan.fight.policy } : {}),
    ...(prayers ? { prayers } : {}),
  };
}

/**
 * Compresses a `ColosseumSolveReport` into compact replay recipes, keeping Best solve,
 * Least effort, Lowest effort (when present), Minotaur pulls, and top distinct routes.
 */
export function compressColosseumSolveReport(report: ColosseumSolveReport, maxRoutes = 24): CachedSolveReport {
  const selected: ColosseumSolvePlan[] = [];
  const seenPlans = new Set<ColosseumSolvePlan>();
  const seenFamilies = new Set<string>();
  const seenTactics = new Set<string>();
  const keep = (plan: ColosseumSolvePlan | undefined, mode: 'family' | 'tactic' | 'all') => {
    if (!plan || seenPlans.has(plan)) return;
    const fKey = routeFamilyKey(plan);
    const tKey = tacticKey(plan);
    if (mode === 'family' && seenFamilies.has(fKey)) return;
    if (mode === 'tactic' && seenTactics.has(tKey)) return;
    seenPlans.add(plan);
    seenFamilies.add(fKey);
    seenTactics.add(tKey);
    selected.push(plan);
  };

  keep(report.solutions[0], 'all');
  keep(report.easiest, 'all');
  keep(report.relaxed, 'all');
  keep(
    report.solutions.find((p) => p.pull?.label === 'Minotaur'),
    'all',
  );
  // Keep one top route per distinct tactical family before policy variants so pillar rotations
  // are never crowded out of bounded precomputed packs.
  for (const plan of report.solutions) {
    if (selected.length >= maxRoutes) break;
    keep(plan, 'family');
  }
  for (const plan of report.solutions) {
    if (selected.length >= maxRoutes) break;
    keep(plan, 'tactic');
  }
  for (const plan of report.solutions) {
    if (selected.length >= maxRoutes) break;
    keep(plan, 'all');
  }

  const easiestIndex = report.easiest ? selected.indexOf(report.easiest) : -1;
  const relaxedIndex = report.relaxed ? selected.indexOf(report.relaxed) : -1;
  return {
    v: COLOSSEUM_SOLVER_CACHE_VERSION,
    tested: report.tested,
    ...(report.fullWave ? { fullWave: true } : {}),
    horizonTicks: report.horizonTicks,
    range: report.range,
    ...(easiestIndex >= 0 ? { easiestIndex } : {}),
    ...(relaxedIndex >= 0 ? { relaxedIndex } : {}),
    routes: selected.map(encodeSolveRecipe),
  };
}

/**
 * Reconstructs full `ColosseumSolvePlan`s from cached compact recipes via `simulateRoute`,
 * yielding after each route so the UI batch runner never blocks input.
 */
export function* hydrateCachedColosseumReport(
  input: CustomScenarioConfig,
  cached: CachedSolveReport,
  includeWarband: boolean,
  range: number,
  loader?: ObjTypeLoader | null,
): Generator<number, ColosseumSolveReport | null> {
  if (cached.v !== COLOSSEUM_SOLVER_CACHE_VERSION) return null;
  const fullWave = cached.horizonTicks === 0;
  const scenario = solverScenario(input, fullWave || includeWarband);
  if (!cached.routes.length) {
    return {
      scenario,
      ...(cached.fullWave ? { fullWave: true } : {}),
      horizonTicks: cached.horizonTicks,
      range,
      tested: cached.tested,
      solutions: [],
    };
  }

  const plans: ColosseumSolvePlan[] = [];
  for (const recipe of cached.routes) {
    if (recipe.policy && !loader) return null;
    const route: SolverRoute = {
      id: recipe.id,
      name: recipe.name,
      waypoints: decodeWaypoints(recipe.w),
      ...(recipe.fullL
        ? { fullL: { corner: [recipe.fullL[0], recipe.fullL[1]], bait: [recipe.fullL[2], recipe.fullL[3]] } }
        : {}),
      ...(recipe.pull ? { pull: recipe.pull } : {}),
      ...(recipe.waitForTarget ? { waitForTarget: recipe.waitForTarget } : {}),
    };
    let plan: ColosseumSolvePlan;
    if (recipe.policy) {
      const len = recipe.prayers?.length ?? 0;
      const prayers: (PrayerType | null)[] = Array.from({ length: FIGHT_LIMIT }, (_, t) =>
        t < len ? charToPrayer(recipe.prayers![t]) : null,
      );
      plan = simulateRoute(scenario, route, FIGHT_LIMIT, range, {
        loader: loader!,
        policy: recipe.policy,
        prayers,
      });
    } else {
      const raw = simulateRoute(scenario, route, cached.horizonTicks, range);
      plan = {
        ...raw,
        name: recipe.name,
        ...(recipe.pull ? { pull: recipe.pull } : {}),
        ...(recipe.waitForTarget ? { waitForTarget: recipe.waitForTarget } : {}),
      };
    }
    if (plan.randomMovementTick !== undefined) return null;
    plans.push(plan);
    yield plans.length;
  }

  const easiest =
    cached.easiestIndex !== undefined && plans[cached.easiestIndex] ? plans[cached.easiestIndex] : plans[0];
  const relaxed =
    cached.relaxedIndex !== undefined && plans[cached.relaxedIndex] ? plans[cached.relaxedIndex] : undefined;
  return {
    scenario,
    ...(cached.fullWave ? { fullWave: true } : {}),
    horizonTicks: cached.horizonTicks,
    range,
    tested: cached.tested,
    ...(easiest ? { easiest } : {}),
    ...(relaxed ? { relaxed } : {}),
    solutions: plans,
  };
}

export function getMemoryCachedSolveReport(key: string): ColosseumSolveReport | undefined {
  const hit = memoryCache.get(key);
  if (!hit) return undefined;
  memoryCache.delete(key);
  memoryCache.set(key, hit);
  return hit;
}

export function setMemoryCachedSolveReport(key: string, report: ColosseumSolveReport): void {
  if (memoryCache.has(key)) memoryCache.delete(key);
  memoryCache.set(key, report);
  while (memoryCache.size > MAX_MEMORY_REPORTS) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    memoryCache.delete(oldest);
  }
}

export async function loadPrecomputedSolverPack(): Promise<PrecomputedSolverPack | null> {
  if (!precomputedPromise) {
    precomputedPromise = import('./colosseumPrecomputed.json')
      .then((mod) => {
        const pack = (mod.default ?? mod) as unknown as PrecomputedSolverPack | undefined;
        if (!pack || pack.version !== COLOSSEUM_SOLVER_CACHE_VERSION || !pack.entries) return null;
        return pack;
      })
      .catch(() => null);
  }
  return precomputedPromise;
}

function openSolverDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!idbPromise) {
    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return idbPromise;
}

async function getFromIdb(key: string): Promise<CachedSolveReport | null> {
  const db = await openSolverDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        const record = req.result as StoredSolveRecord | undefined;
        if (!record || record.entry.v !== COLOSSEUM_SOLVER_CACHE_VERSION) {
          resolve(null);
          return;
        }
        resolve(record.entry);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putInIdb(key: string, entry: CachedSolveReport): Promise<void> {
  const db = await openSolverDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put({ key, accessedAt: Date.now(), entry } satisfies StoredSolveRecord);
      const listReq = store.getAll();
      listReq.onsuccess = () => {
        const all = (listReq.result as StoredSolveRecord[] | undefined) ?? [];
        const active: StoredSolveRecord[] = [];
        for (const rec of all) {
          if (rec.entry.v !== COLOSSEUM_SOLVER_CACHE_VERSION) store.delete(rec.key);
          else active.push(rec);
        }
        if (active.length > MAX_IDB_ENTRIES) {
          active.sort((a, b) => a.accessedAt - b.accessedAt);
          for (const victim of active.slice(0, active.length - MAX_IDB_ENTRIES)) {
            store.delete(victim.key);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function lookupPersistedColosseumSolve(key: string): Promise<CachedSolveReport | null> {
  const pack = await loadPrecomputedSolverPack();
  const bundled = pack?.entries[key];
  if (bundled && bundled.v === COLOSSEUM_SOLVER_CACHE_VERSION) return bundled;
  return getFromIdb(key);
}

export async function persistColosseumSolve(key: string, report: ColosseumSolveReport): Promise<void> {
  const pack = await loadPrecomputedSolverPack();
  if (pack?.entries[key]?.v === COLOSSEUM_SOLVER_CACHE_VERSION) return;
  await putInIdb(key, compressColosseumSolveReport(report, 32));
}

/** Test helper: clears in-memory LRU cache and IndexedDB handles between isolated tests. */
export async function clearColosseumSolverCache(): Promise<void> {
  memoryCache.clear();
  precomputedPromise = null;
  const db = await idbPromise?.catch(() => null);
  if (db) {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
    } catch {}
  }
}
