import { hasAttackReach, isUnderNpcRaw } from '../core/combat/distance';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../core/constants';
import { isEncounterVisualEvent } from '../core/events/encounterVisual';
import { isCoreEvent } from '../core/events/types';
import { ReplayRecorder } from '../core/ReplayRecorder';
import type { ReplayOverlays } from '../core/replayPresentation';
import { SimulationEngine } from '../core/SimulationEngine';
import { BEES_DAMAGE_SOURCE } from '../encounters/colosseum/modifiers/bees';
import { SOLARFLARE_DAMAGE_SOURCE } from '../encounters/colosseum/modifiers/solarflare';
import { VOLATILITY_DAMAGE_SOURCE } from '../encounters/colosseum/modifiers/volatility';
import { colosseumWaveArenaPlaceholder } from '../encounters/colosseum/waves/arena';
import { CUSTOM_SCENARIO_SPAWN_TICK } from '../encounters/colosseum/waves/ColosseumWaveRun';
import { COLOSSEUM_START_WAVE_KEY } from '../encounters/solHeredit/controls';
import { SolHereditEncounter } from '../encounters/solHeredit/SolHereditEncounter';
import { JAVELIN_ARTILLERY_SOURCE } from '../npcs/colosseum/javelinColossus';
import { CollisionFlag } from '../rs/collision/CollisionFlag';
import { createCollisionMap } from '../rs/collision/WalkabilityAnalyzer';
import { MAP_SQUARE_SIZE } from '../rs/map/MapLoader';
import type { PlayerEquipment } from '../rs/model/PlayerModelLoader';
import type { NpcHighlightEntry } from '../types/npcHighlight';
import { type Coordinate, PrayerType } from '../types/simulation';
import { DEFAULT_TILE_INDICATOR_CONFIG } from '../types/tileIndicators';
import {
  COLOSSEUM_CUSTOM_SCENARIO_KEY,
  COLOSSEUM_PILLARS,
  type ColosseumScenarioNpcKind,
  type CustomScenarioConfig,
  colosseumKindFromNpcType,
  hasScenarioLineOfSightToNpc,
  heldManticoreMode,
  isScenarioTileWalkable,
  type ScenarioPlacement,
  scenarioNpcSize,
  serializeCustomScenario,
} from './customScenario';

type SolverNpc = ScenarioPlacement & { kind: ColosseumScenarioNpcKind };
export type SolverPrayer = 'range' | 'magic' | 'melee' | 'manticore_unknown';
export type SolverTile = readonly [number, number];
export interface SolverWaypoint {
  readonly tickOffset: number;
  readonly tile: SolverTile;
  readonly note: string;
}

interface SolverEvent {
  readonly actorId: string;
  readonly npcLabel: string;
  readonly kind: 'attack' | 'charge' | 'arrival';
  readonly style?: SolverPrayer;
  readonly orbIndex?: number;
}

export interface SolverFrame {
  readonly tickOffset: number;
  readonly playerTile: SolverTile;
  readonly npcs: readonly SolverNpc[];
  readonly events: readonly SolverEvent[];
  readonly moveNote?: string;
  readonly recommendedPrayer: SolverPrayer | null;
  /** The order actually rolled by the preview engine, used only to play the example in 3D. */
  readonly samplePrayer: PrayerType | null;
  readonly hazards: readonly string[];
  readonly isClash: boolean;
  readonly dependsOnOrbs: boolean;
}

export interface SolverRoute {
  readonly id: string;
  readonly name: string;
  readonly waypoints: readonly SolverWaypoint[];
}

export interface ColosseumSolvePlan extends SolverRoute {
  readonly verdict: 'safespotted' | 'clean_offtick' | 'clash';
  readonly clashCount: number;
  readonly possibleClashes: number;
  readonly activeNpcCount: number;
  /** A sustained single sightline at the end, including a pulled melee NPC still out of reach. */
  readonly isolated?: SolverNpc;
  readonly pull?: { actorId: string; label: string; alignedAt: number };
  readonly volley: 'staggered' | 'synced' | null;
  readonly attackCount: number;
  readonly switchCount: number;
  readonly hazardCount: number;
  readonly endTargets: readonly SolverNpc[];
  readonly reachable: readonly SolverNpc[];
  readonly inputs: number;
  readonly tightInputs: number;
  readonly timeline: readonly SolverFrame[];
  readonly frames: readonly SolverFrame[];
  readonly playerPath: readonly SolverTile[];
}

export function solverPrayerLabel(prayer: SolverPrayer): string {
  return { range: 'Range', magic: 'Mage', melee: 'Melee', manticore_unknown: 'Read orbs' }[prayer];
}

const hazardsBySource = new Map<string, string>([
  [JAVELIN_ARTILLERY_SOURCE, 'Artillery'],
  [SOLARFLARE_DAMAGE_SOURCE, 'Solarflare'],
  [BEES_DAMAGE_SOURCE, 'Bees'],
  [VOLATILITY_DAMAGE_SOURCE, 'Volatility'],
]);
const protection = { range: PrayerType.ProtectRange, magic: PrayerType.ProtectMagic, melee: PrayerType.ProtectMelee };
export const solverNpcLabels = {
  manticore: 'Manticore',
  javelinColossus: 'Javelin',
  serpentShaman: 'Shaman',
  shockwaveColossus: 'Shockwave',
  minotaur: 'Minotaur',
  jaguarWarrior: 'Jaguar',
  fremennikArcher: 'Archer',
  fremennikSeer: 'Seer',
  fremennikBerserker: 'Berserker',
};

// The builder can run before the cache has loaded a Colosseum. Use its floor and pillar geometry
// for every candidate AND playback, so changing the loaded encounter never changes the preview.
function buildSolverArena() {
  const base = colosseumWaveArenaPlaceholder();
  const map = createCollisionMap(MAP_SQUARE_SIZE, MAP_SQUARE_SIZE);
  for (let x = 0; x < map.sizeX; x++) {
    for (let y = 0; y < map.sizeY; y++) {
      if (!base.walkableTiles?.has(`${x},${y}`)) map.flag(x, y, CollisionFlag.FLOOR);
    }
  }
  for (const pillar of COLOSSEUM_PILLARS) {
    for (let x = pillar.x; x < pillar.x + pillar.size; x++) {
      for (let y = pillar.y; y < pillar.y + pillar.size; y++) {
        map.flag(x, y, CollisionFlag.OBJECT | CollisionFlag.OBJECT_PROJECTILE_BLOCKER);
      }
    }
  }
  return { ...base, collisionMap: map };
}

let solverArena: ReturnType<typeof buildSolverArena> | undefined;

function withEngine<T>(scenario: CustomScenarioConfig, run: (engine: SimulationEngine) => T): T {
  const arena = getArenaConfig();
  const fallback = getArenaAllowUnboundedFallback();
  try {
    const engine = new SimulationEngine({
      encounter: new SolHereditEncounter(42),
      enableIntro: false,
      combatSeed: 42,
      mechanics: {
        infiniteHealth: true,
        infinitePrayer: true,
        infiniteStamina: true,
        [COLOSSEUM_START_WAVE_KEY]: String(scenario.waveNumber ?? 11),
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario(scenario),
      },
    });
    solverArena ??= buildSolverArena();
    setArenaConfig(solverArena, false);
    return run(engine);
  } finally {
    // Restore even between batches of a cancelled search, before the browser can paint.
    setArenaConfig(arena, fallback);
  }
}

function targetAt(route: SolverRoute, offset: number, start: SolverTile): Coordinate {
  let tile = start;
  for (const point of route.waypoints) {
    if (point.tickOffset > offset) break;
    tile = point.tile;
  }
  return [...tile];
}

export function simulateRoute(
  scenario: CustomScenarioConfig,
  route: SolverRoute,
  horizon: number,
  range = 10,
): ColosseumSolvePlan {
  if (
    !Number.isInteger(range) ||
    range < 1 ||
    range > 10 ||
    scenario.arena !== 'colosseum' ||
    !Number.isInteger(horizon) ||
    horizon < 1 ||
    horizon > 240 ||
    route.waypoints.some((wp) => !isScenarioTileWalkable('colosseum', ...wp.tile))
  ) {
    throw new Error('Invalid route or preview length.');
  }
  return withEngine(scenario, (engine) => {
    const frames: SolverFrame[] = [];
    const playerPath: SolverTile[] = [scenario.playerTile];
    const attacks = new Set<string>();
    const orbCount = new Map<string, number>();
    const randomOrder = !scenario.manticoreFirstStyle || scenario.manticoreFirstStyle === 'random';
    // ColosseumWaveRun admits placements in order within a species and spawn tick. Match at
    // admission, including delayed spawns, before either the player or the NPC can move it.
    const manticores = scenario.placements
      .filter((p) => p.kind === 'manticore')
      .sort((a, b) => (a.spawnDelayTicks ?? 0) - (b.spawnDelayTicks ?? 0));
    const modes = new Map<string, ScenarioPlacement['manticoreMode']>();
    const known = new Map<string, string>();
    let attackCount = 0;
    let switchCount = 0;
    let lastPrayer: PrayerType | null = null;
    let inputs = 0;
    let tightInputs = 0;
    let previousInput = -2;
    const countInput = (tick: number) => {
      inputs++;
      if (tick - previousInput <= 1) tightInputs++;
      previousInput = tick;
    };

    for (let tickOffset = 0; tickOffset < horizon; tickOffset++) {
      engine.advanceTick(targetAt(route, tickOffset, scenario.playerTile));
      const state = engine.getState();
      if (state.currentTick !== tickOffset + CUSTOM_SCENARIO_SPAWN_TICK)
        throw new Error('The wave stopped before the last tick.');
      const playerTile: SolverTile = [...state.playerPosition];
      const last = playerPath[playerPath.length - 1]!;
      if (last[0] !== playerTile[0] || last[1] !== playerTile[1]) playerPath.push(playerTile);

      const events: SolverEvent[] = [];
      const npcs: SolverNpc[] = [];
      for (const npc of state.npcs) {
        const kind = colosseumKindFromNpcType(npc.npcTypeId);
        if (!npc.alive || !kind) continue;
        if (!known.has(npc.id)) {
          known.set(npc.id, solverNpcLabels[kind]);
          if (kind === 'manticore') modes.set(npc.id, manticores[modes.size]?.manticoreMode ?? 'uncharged');
          if (tickOffset > 0) events.push({ actorId: npc.id, npcLabel: solverNpcLabels[kind], kind: 'arrival' });
        }
        npcs.push({
          id: npc.id,
          kind,
          x: npc.position[0],
          y: npc.position[1],
          ...(kind === 'manticore' ? { manticoreMode: heldManticoreMode(state, npc.id) } : {}),
        });
      }

      const styles = new Set<PrayerType>();
      const prayers: PrayerType[] = [];
      let uncertain = false;
      let fixed = false;
      let recommendedPrayer: SolverPrayer | null = null;
      for (const ev of engine.getLastTickEvents()) {
        if (isEncounterVisualEvent(ev)) {
          for (const anim of ev.animations) {
            if (anim.clipId === 'charge' && modes.has(anim.actorId)) {
              orbCount.set(anim.actorId, 0);
              events.push({ actorId: anim.actorId, npcLabel: 'Manticore', kind: 'charge' });
            }
          }
        }
        if (!isCoreEvent(ev, 'attack_started') || ev.targetId !== 'player' || ev.style === 'typeless') continue;
        const id = ev.sourceId;
        const npcLabel = known.get(id);
        if (!npcLabel) continue;
        const orbIndex = modes.has(id) ? ((orbCount.get(id) ?? 0) % 3) + 1 : undefined;
        if (orbIndex) orbCount.set(id, orbIndex);
        const unknown = randomOrder && modes.get(id) === 'uncharged' && ev.style !== 'melee';
        if (unknown) uncertain = true;
        else fixed = true;
        styles.add(protection[ev.style]);
        prayers.push(protection[ev.style]);
        attackCount++;
        attacks.add(id);
        recommendedPrayer = unknown ? 'manticore_unknown' : ev.style;
        events.push({ actorId: id, npcLabel, kind: 'attack', style: recommendedPrayer, orbIndex });
      }
      // Random Manticores share a wave order. Two of the same orb slot agree under either
      // order, but a fixed style alongside a hidden first or second orb can conflict.
      const isClash = styles.size > 1 || (uncertain && fixed);
      const knownStyles = new Set(events.flatMap((e) => (e.style && e.style !== 'manticore_unknown' ? [e.style] : [])));
      const dependsOnOrbs =
        uncertain &&
        knownStyles.size === 1 &&
        !knownStyles.has('melee') &&
        new Set(events.filter((e) => e.style === 'manticore_unknown').map((e) => e.orbIndex)).size === 1;
      // On a clash, keep the current prayer if applicable, otherwise protect the
      // most attacks. This is a playable example, not a promise of zero damage.
      const count = (prayer: PrayerType) => prayers.filter((p) => p === prayer).length;
      const samplePrayer: PrayerType | null =
        [...styles].sort((a, b) => count(b) - count(a) || Number(b === lastPrayer) - Number(a === lastPrayer))[0] ??
        null;
      const moveNote = route.waypoints.find((w) => w.tickOffset === tickOffset)?.note;
      if (moveNote) countInput(tickOffset);
      if (samplePrayer !== null) {
        if (lastPrayer !== samplePrayer) countInput(tickOffset);
        if (lastPrayer && lastPrayer !== samplePrayer) switchCount++;
        lastPrayer = samplePrayer;
      }
      const hazards: string[] = [];
      for (let j = state.damageHistory.length - 1; j >= 0; j--) {
        const hit = state.damageHistory[j]!;
        if (hit.tick < state.currentTick) break;
        const name = hazardsBySource.get(hit.source);
        if (name && hit.targetId === 'player' && hit.tick === state.currentTick) hazards.push(name);
      }
      frames.push({
        tickOffset,
        playerTile,
        npcs,
        events,
        moveNote,
        hazards,
        dependsOnOrbs,
        recommendedPrayer: dependsOnOrbs
          ? [...knownStyles][0]!
          : uncertain
            ? 'manticore_unknown'
            : isClash
              ? samplePrayer === PrayerType.ProtectRange
                ? 'range'
                : samplePrayer === PrayerType.ProtectMagic
                  ? 'magic'
                  : 'melee'
              : recommendedPrayer,
        samplePrayer,
        isClash,
      });
    }
    const final = frames[frames.length - 1]!;
    const visible = (f: SolverFrame) =>
      f.npcs.filter((n) =>
        hasScenarioLineOfSightToNpc('colosseum', ...f.playerTile, n.x, n.y, scenarioNpcSize(n.kind)),
      );
    const seen = visible(final);
    const reachable = seen.filter((n) => {
      const size = scenarioNpcSize(n.kind);
      return (
        !isUnderNpcRaw(...final.playerTile, n.x, n.y, size) &&
        hasAttackReach(...final.playerTile, n.x, n.y, size, range)
      );
    });
    const activeNpcCount = new Set([...attacks, ...seen.map((n) => n.id)]).size;
    const solo = seen.length === 1 && final.npcs.length > 1 ? reachable[0] : undefined;
    const isolated =
      solo &&
      frames.length >= 3 &&
      frames.slice(-3, -1).every((f) => {
        const prior = visible(f);
        return prior.length === 1 && prior[0]!.id === solo.id;
      })
        ? solo
        : undefined;
    const volley =
      attacks.size < 2
        ? null
        : frames.some((f) => f.events.filter((e) => e.kind === 'attack').length > 1)
          ? 'synced'
          : 'staggered';
    const hazardCount = frames.reduce((sum, f) => sum + f.hazards.length, 0);
    const clashCount = frames.filter((f) => f.isClash).length;
    return {
      ...route,
      possibleClashes: frames.filter((f) => f.dependsOnOrbs).length,
      frames,
      playerPath,
      inputs,
      tightInputs,
      reachable,
      endTargets: seen,
      hazardCount,
      attackCount,
      switchCount,
      clashCount,
      activeNpcCount,
      isolated,
      volley,
      verdict: clashCount
        ? 'clash'
        : final.npcs.length && !activeNpcCount && !attackCount
          ? 'safespotted'
          : 'clean_offtick',
      timeline: frames.filter((f) => f.moveNote || f.events.length || f.hazards.length),
    };
  });
}

/** Re-run only the chosen route with prayer inputs, recording real engine states, animations,
 * projectiles and actions. Frame zero is the setup; frame one is the end of T+0. */
export function recordSolve(
  scenario: CustomScenarioConfig,
  plan: ColosseumSolvePlan,
  equipment?: PlayerEquipment,
  overlays?: ReplayOverlays,
) {
  return withEngine(scenario, (engine) => {
    if (equipment) engine.setEquipment(equipment);
    const recorder = new ReplayRecorder({}, undefined, { idleClock: 'held' });
    recorder.startRun(engine.getRunConfig());
    const highlights = new Map<number, NpcHighlightEntry>();
    const start = engine.getState();
    recorder.recordFrame(start.currentTick, start.playerPosition, start, [], { activeGamePanelTab: 'prayer' });
    for (const frame of plan.frames) {
      const target = targetAt(plan, frame.tickOffset, scenario.playerTile);
      const prayer = frame.samplePrayer;
      if (prayer && prayer !== engine.activePrayer) {
        engine.queueProtectionPrayer(prayer);
        recorder.recordAction({ type: 'protectionPrayer', prayer });
      }
      engine.advanceTick(target);
      const state = engine.getState();
      if (
        state.currentTick !== frame.tickOffset + CUSTOM_SCENARIO_SPAWN_TICK ||
        state.playerPosition[0] !== frame.playerTile[0] ||
        state.playerPosition[1] !== frame.playerTile[1]
      ) {
        throw new Error('The recorded path diverged. Try another route.');
      }
      for (const npc of state.npcs) {
        const kind = colosseumKindFromNpcType(npc.npcTypeId);
        if (!kind || !npc.npcTypeId || !npc.alive) continue;
        const predicted = frame.npcs.find((p) => p.id === npc.id);
        if (!predicted || predicted.x !== npc.position[0] || predicted.y !== npc.position[1]) {
          throw new Error('A recorded NPC diverged. Try another route.');
        }
        highlights.set(npc.npcTypeId, {
          npcTypeId: npc.npcTypeId,
          npcName: solverNpcLabels[kind],
          mode: 'trueTile',
          color: kind === plan.isolated?.kind ? '#ffbf4d' : '#cf98ff',
        });
      }
      const moving = state.playerPosition[0] !== target[0] || state.playerPosition[1] !== target[1];
      recorder.recordFrame(state.currentTick, target, state, engine.getLastTickEvents(), {
        activeGamePanelTab: 'prayer',
        destinationTile: moving ? target : null,
      });
    }
    const data = recorder.exportData();
    if (!overlays) return data;
    // Preview-only markers. Never write into the user's saved tiles or NPC tags.
    const preview: ReplayOverlays = {
      ...overlays,
      lineMarkers: [],
      showLineMarkers: false,
      showTileMarkers: true,
      showTileMarkerLabels: true,
      tileMarkers: plan.waypoints.map(({ tile: [x, y], tickOffset }) => ({
        x,
        y,
        color: '#00e5ff',
        opacity: 1,
        fillOpacity: 0.12,
        label: `T+${tickOffset}`,
      })),
      plugins: overlays.plugins && {
        ...overlays.plugins,
        npcHighlights: { entries: [...highlights.values()], show: true, colorMenuEntries: false },
        tileIndicators: {
          enabled: true,
          config: {
            ...DEFAULT_TILE_INDICATOR_CONFIG,
            trueTile: { ...DEFAULT_TILE_INDICATOR_CONFIG.trueTile, color: '#00e5ff', width: 2 },
          },
        },
      },
    };
    return { ...data, overlays: preview };
  });
}
