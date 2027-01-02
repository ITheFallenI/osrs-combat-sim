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
import type { ObjTypeLoader } from '../rs/config/objtype/ObjTypeLoader';
import { MAP_SQUARE_SIZE } from '../rs/map/MapLoader';
import type { PlayerEquipment } from '../rs/model/PlayerModelLoader';
import type { NpcHighlightEntry } from '../types/npcHighlight';
import { type Coordinate, PrayerType, type SimulationState } from '../types/simulation';
import { DEFAULT_TILE_INDICATOR_CONFIG } from '../types/tileIndicators';
import {
  FIGHT_LIMIT,
  type FightOptions,
  type FightResult,
  npcThreatRange,
  type PlayerTurn,
  WAVE_KIT,
  WaveFighter,
} from './colosseumCombat';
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

export const COLOSSEUM_SOLVER_SEED = 42;

type SolverNpc = ScenarioPlacement & { kind: ColosseumScenarioNpcKind; hp: number };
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
  readonly kind: 'attack' | 'charge' | 'artillery' | 'arrival' | 'target' | 'launch' | 'hit' | 'kill';
  readonly damage?: number;
  readonly hp?: number;
  readonly style?: SolverPrayer;
  readonly orbIndex?: number;
}

export interface SolverFrame {
  readonly tickOffset: number;
  readonly playerTile: SolverTile;
  readonly npcs: readonly SolverNpc[];
  readonly events: readonly SolverEvent[];
  readonly moveNote?: string;
  readonly turn?: PlayerTurn;
  readonly playerHP: number;
  readonly recommendedPrayer: SolverPrayer | null;
  /** The order actually rolled by the preview engine, used only to play the example in 3D. */
  readonly samplePrayer: PrayerType | null;
  readonly hazards: readonly string[];
  readonly isClash: boolean;
  readonly sampleClash: boolean;
  readonly dependsOnOrbs: boolean;
}

export interface SolverRoute {
  readonly id: string;
  readonly name: string;
  readonly waypoints: readonly SolverWaypoint[];
  /** End of a full L around a pillar and the next tile away from its face. */
  readonly fullL?: { readonly corner: SolverTile; readonly bait: SolverTile };
  readonly pull?: { actorId: string; label: string; alignedAt: number };
  /** Stay behind the new pillar while an isolated target walks into reach. */
  readonly waitForTarget?: { actorId: string; until: number };
}

export interface ColosseumSolvePlan extends SolverRoute {
  /** Initial waypoints passed to simulateRoute before combat auto-movement expands `waypoints`. */
  readonly openingWaypoints?: readonly SolverWaypoint[];
  /** First NPC movement draw, including attempts that rolled a blocked direction. */
  readonly randomMovementTick?: number;
  readonly verdict: 'safespotted' | 'clean_offtick' | 'clash';
  readonly clashCount: number;
  readonly possibleClashes: number;
  readonly activeNpcCount: number;
  /** A sustained single sightline at the end, including a pulled melee NPC still out of reach. */
  readonly isolated?: SolverNpc;
  readonly fight?: FightResult;
  readonly volley: 'staggered' | 'synced' | null;
  readonly attackCount: number;
  readonly switchCount: number;
  readonly consecutiveSwitches: number;
  readonly juggleAttacks: number;
  readonly maxStyles: number;
  readonly hazardCount: number;
  readonly endTargets: readonly SolverNpc[];
  readonly reachable: readonly SolverNpc[];
  readonly inputs: number;
  readonly tightInputs: number;
  readonly timeline: readonly SolverFrame[];
  /** Replay frame zero, before the first ground click and all T+0 turns. */
  readonly start: Pick<SolverFrame, 'playerTile' | 'playerHP' | 'npcs' | 'events'>;
  readonly frames: readonly SolverFrame[];
  readonly playerPath: readonly SolverTile[];
}

function solverNpcs(state: SimulationState): SolverNpc[] {
  const npcs: SolverNpc[] = [];
  for (const npc of state.npcs) {
    const kind = colosseumKindFromNpcType(npc.npcTypeId);
    if (!npc.alive || !kind) continue;
    npcs.push({
      id: npc.id,
      hp: npc.hp,
      kind,
      x: npc.position[0],
      y: npc.position[1],
      ...(kind === 'manticore' ? { manticoreMode: heldManticoreMode(state, npc.id) } : {}),
    });
  }
  return npcs;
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
function sampledStyle(prayer: PrayerType | null): SolverPrayer | null {
  if (prayer === null) return null;
  return prayer === PrayerType.ProtectRange ? 'range' : prayer === PrayerType.ProtectMagic ? 'magic' : 'melee';
}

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

function withEngine<T>(
  scenario: CustomScenarioConfig,
  loader: ObjTypeLoader | undefined,
  finiteHP: boolean,
  run: (engine: SimulationEngine, movement: { firstDraw?: number }) => T,
): T {
  const arena = getArenaConfig();
  const fallback = getArenaAllowUnboundedFallback();
  try {
    const movement: { firstDraw?: number } = {};
    const engine = new SimulationEngine({
      encounter: new SolHereditEncounter(
        COLOSSEUM_SOLVER_SEED,
        {},
        {
          onRandomMovement(tick) {
            movement.firstDraw ??= tick - CUSTOM_SCENARIO_SPAWN_TICK;
          },
        },
      ),
      enableIntro: false,
      combatSeed: COLOSSEUM_SOLVER_SEED,
      mechanics: {
        infiniteHealth: !finiteHP,
        ...(loader ? { autoPrepot: true } : {}),
        infinitePrayer: true,
        infiniteStamina: true,
        [COLOSSEUM_START_WAVE_KEY]: String(scenario.waveNumber ?? 11),
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario(scenario),
      },
    });
    if (loader) {
      engine.setObjTypeLoader(loader);
      engine.setEquipment({ ...WAVE_KIT.equipment });
      engine.setInventory(structuredClone(WAVE_KIT.inventory));
      engine.setCombatSupplies(WAVE_KIT.supplies!);
      engine.applyPrepotEffects();
    }
    solverArena ??= buildSolverArena();
    setArenaConfig(solverArena, false);
    return run(engine, movement);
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

// Move known protection changes into nearby gaps. Keep the launch reminder,
// and let the protected simulation and replay use the same earlier input.
function spaceProtection(frames: SolverFrame[]) {
  let earliest = 0;
  let last: PrayerType | null = null;
  const busy = (tick: number) => !!frames[tick]?.turn?.clicks;
  for (const f of frames) {
    const { tickOffset: tick, samplePrayer, recommendedPrayer } = f;
    if (samplePrayer && samplePrayer !== last && !f.isClash && recommendedPrayer === sampledStyle(samplePrayer)) {
      let chosen = tick;
      for (let i = Math.max(earliest, tick - 4); i <= tick; i++) {
        if (busy(i)) continue;
        if (chosen === tick) chosen = i;
        if (!busy(i - 1) && !busy(i + 1)) {
          chosen = i;
          break;
        }
      }
      if (chosen < tick) {
        const early = frames[chosen]!;
        const turn = early.turn!;
        frames[chosen] = {
          ...early,
          samplePrayer,
          recommendedPrayer,
          turn: { ...turn, notes: [...turn.notes, 'Switch early'] },
        };
      }
    }
    if (samplePrayer) last = samplePrayer;
    if (samplePrayer || f.events.some((e) => e.kind === 'kill')) earliest = tick + 1;
  }
}

function countInputs(frames: SolverFrame[]) {
  let inputs = 0;
  let tightInputs = 0;
  let previous = -2;
  let prayer: PrayerType | null = null;
  for (const f of frames) {
    const change = f.samplePrayer !== null && f.samplePrayer !== prayer;
    if (change) prayer = f.samplePrayer;
    const clicks = (f.turn?.clicks ?? Number(!!f.moveNote)) + Number(change);
    if (!clicks) continue;
    inputs += clicks;
    tightInputs += clicks - 1 + Number(f.tickOffset - previous <= 1);
    previous = f.tickOffset;
  }
  return { inputs, tightInputs };
}

export function simulateRoute(
  scenario: CustomScenarioConfig,
  route: SolverRoute,
  horizon: number,
  range = 10,
  combat?: FightOptions,
): ColosseumSolvePlan {
  if (
    !Number.isInteger(range) ||
    range < 1 ||
    range > 10 ||
    scenario.arena !== 'colosseum' ||
    !Number.isInteger(horizon) ||
    horizon < 1 ||
    horizon > (combat ? FIGHT_LIMIT : 240) ||
    route.waypoints.some((wp) => !isScenarioTileWalkable('colosseum', ...wp.tile))
  ) {
    throw new Error('Invalid route or preview length.');
  }
  return withEngine(scenario, combat?.loader, !!combat?.prayers, (engine, movement) => {
    const fighter = combat && new WaveFighter(route, combat.policy, range);
    const moves: SolverWaypoint[] = [];
    let previous = engine.getState();
    const start: ColosseumSolvePlan['start'] = {
      playerTile: [...previous.playerPosition],
      playerHP: previous.playerHP,
      npcs: solverNpcs(previous),
      events: [],
    };
    let kills = 0;
    let cleared = false;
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
    const copies = new Map<ColosseumScenarioNpcKind, number>();
    let attackCount = 0;
    let switchCount = 0;
    let consecutiveSwitches = 0;
    let juggleAttacks = 0;
    let maxStyles = 0;
    let lastPrayer: PrayerType | null = null;
    let lastPrayerTick = -10;
    const recentPrayers: { tick: number; prayer: PrayerType }[] = [];

    for (let tickOffset = 0; tickOffset < horizon; tickOffset++) {
      const expectedPrayer = combat?.prayers?.[tickOffset];
      if (expectedPrayer && engine.activePrayer !== expectedPrayer) engine.queueProtectionPrayer(expectedPrayer);
      const turn = fighter?.turn(engine, previous, tickOffset);
      if (turn?.move) moves.push(turn.move);
      engine.advanceTick(turn?.destination ?? targetAt(route, tickOffset, scenario.playerTile));
      const state = engine.getState();
      if (state.currentTick !== tickOffset + CUSTOM_SCENARIO_SPAWN_TICK)
        throw new Error('The wave stopped before the last tick.');
      const playerTile: SolverTile = [...state.playerPosition];
      const last = playerPath[playerPath.length - 1]!;
      if (last[0] !== playerTile[0] || last[1] !== playerTile[1]) playerPath.push(playerTile);

      const events: SolverEvent[] = [];
      const npcs = solverNpcs(state);
      for (const npc of npcs) {
        const { kind } = npc;
        if (!known.has(npc.id)) {
          const number = (copies.get(kind) ?? 0) + 1;
          copies.set(kind, number);
          const repeated = scenario.placements.filter((p) => p.kind === kind).length > 1;
          const label = solverNpcLabels[kind] + (combat && (repeated || number > 1) ? ` ${number}` : '');
          known.set(npc.id, label);
          if (kind === 'manticore') modes.set(npc.id, manticores[modes.size]?.manticoreMode ?? 'uncharged');
          if (tickOffset > 0) events.push({ actorId: npc.id, npcLabel: label, kind: 'arrival' });
        }
      }

      for (const action of turn?.actions ?? []) {
        if (action.type === 'attackTarget' && action.targetId) {
          const clicked = previous.npcs.find((n) => n.id === action.targetId)!;
          events.push({
            kind: 'target',
            actorId: action.targetId,
            npcLabel: `${known.get(action.targetId)!} (${clicked.position.join(',')})`,
          });
        }
      }
      const styles = new Set<PrayerType>();
      const prayers: PrayerType[] = [];
      let uncertain = false;
      let fixed = false;
      for (const ev of engine.getLastTickEvents()) {
        if (isEncounterVisualEvent(ev)) {
          for (const anim of ev.animations) {
            if (anim.clipId === 'artillery' && known.has(anim.actorId)) {
              events.push({
                actorId: anim.actorId,
                npcLabel: `${known.get(anim.actorId)} artillery`,
                kind: 'artillery',
              });
            }
            if (anim.clipId === 'charge' && modes.has(anim.actorId)) {
              orbCount.set(anim.actorId, 0);
              events.push({ actorId: anim.actorId, npcLabel: known.get(anim.actorId)!, kind: 'charge' });
            }
          }
        }
        if (isCoreEvent(ev, 'attack_started') && ev.sourceId === 'player' && known.has(ev.targetId)) {
          const targetNpc =
            state.npcs.find((n) => n.id === ev.targetId) ?? previous.npcs.find((n) => n.id === ev.targetId);
          const targetKind = targetNpc ? colosseumKindFromNpcType(targetNpc.npcTypeId) : null;
          fighter?.launched(
            tickOffset,
            ev.targetId,
            ev.style === 'typeless' ? undefined : ev.style,
            targetKind ?? undefined,
          );
          events.push({
            kind: 'launch',
            actorId: ev.targetId,
            npcLabel: known.get(ev.targetId)!,
            style: ev.style === 'typeless' ? undefined : ev.style,
          });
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
        events.push({
          actorId: id,
          npcLabel,
          kind: 'attack',
          style: unknown ? 'manticore_unknown' : ev.style,
          orbIndex,
        });
      }
      // Random Manticores share a wave order. Two of the same orb slot agree under either
      // order, but a fixed style alongside a hidden first or second orb can conflict.
      const isClash = styles.size > 1 || (uncertain && fixed);
      const knownStyles = new Set(
        events.flatMap((e) => (e.kind === 'attack' && e.style && e.style !== 'manticore_unknown' ? [e.style] : [])),
      );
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
      // A ground click under a mob must bypass the NPC action. Check the tile
      // before the click, not after this tick's movement has changed the stack.
      const move = turn ? turn.move : route.waypoints.find((w) => w.tickOffset === tickOffset);
      const underMob = move && previous.npcs.some((n) => n.alive && isUnderNpcRaw(...move.tile, ...n.position, n.size));
      const moveNote = underMob
        ? `${turn?.actions.some((a) => a.type === 'ctrlClick' && a.ctrlKey) ? 'Shift+Ctrl-click walk' : 'Shift-click run'} to (${move.tile.join(', ')})`
        : move?.note;
      if (samplePrayer !== null) {
        if (lastPrayer && lastPrayer !== samplePrayer) {
          switchCount++;
          if (tickOffset === lastPrayerTick + 1) consecutiveSwitches++;
          if (tickOffset - lastPrayerTick <= 5) juggleAttacks++;
        }
        recentPrayers.push({ tick: tickOffset, prayer: samplePrayer });
        while (recentPrayers.length && tickOffset - recentPrayers[0]!.tick > 5) recentPrayers.shift();
        const windowStyles = new Set(recentPrayers.map((entry) => entry.prayer)).size;
        if (windowStyles > maxStyles) maxStyles = windowStyles;
        lastPrayer = samplePrayer;
        lastPrayerTick = tickOffset;
      }
      const hazards: string[] = [];
      for (let j = state.damageHistory.length - 1; j >= 0; j--) {
        const hit = state.damageHistory[j]!;
        if (hit.tick < state.currentTick) break;
        if (turn && hit.tick === state.currentTick && known.has(hit.targetId) && hit.hpBefore > 0) {
          const kill = hit.hpAfter === 0;
          if (kill) kills++;
          events.push({
            kind: kill ? 'kill' : 'hit',
            actorId: hit.targetId,
            npcLabel: known.get(hit.targetId)!,
            damage: hit.effectiveDamage,
            hp: hit.hpAfter,
          });
        }
        const name = hazardsBySource.get(hit.source);
        if (name && hit.targetId === 'player' && hit.tick === state.currentTick) hazards.push(name);
      }
      frames.push({
        tickOffset,
        playerTile,
        npcs,
        events,
        moveNote,
        turn,
        playerHP: state.playerHP,
        hazards,
        dependsOnOrbs,
        // A colour in a sample replay cannot tell a practising player which
        // of the two opening orb orders they will see.
        recommendedPrayer: !uncertain
          ? sampledStyle(samplePrayer)
          : dependsOnOrbs
            ? [...knownStyles][0]!
            : 'manticore_unknown',
        samplePrayer,
        isClash,
        sampleClash: styles.size > 1,
      });
      previous = state;
      if (fighter) {
        cleared =
          state.encounter.kind === 'sol_heredit' && state.encounter.state.run?.stage === 'intermission' && kills > 0;
        if (cleared || !state.isAlive || !engine.canAdvance()) break;
      }
    }
    if (combat?.policy.paced) spaceProtection(frames);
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
    // Ignore idle pillar-pinned NPCs outside their own attack range when checking
    // whether an L or corner stack genuinely isolates a single live threat.
    const tail = frames.length >= 3 ? frames.slice(-3) : [];
    const pinnedOutOfRange = new Set(
      seen
        .filter((n) => {
          if (attacks.has(n.id) || tail.length < 3) return false;
          const reach = Math.max(range, npcThreatRange(n.kind));
          const size = scenarioNpcSize(n.kind);
          return tail.every((f) => {
            const match = f.npcs.find((p) => p.id === n.id);
            return (
              match &&
              match.x === n.x &&
              match.y === n.y &&
              !hasAttackReach(...f.playerTile, match.x, match.y, size, reach)
            );
          });
        })
        .map((n) => n.id),
    );
    const threats = (f: SolverFrame) => visible(f).filter((n) => !pinnedOutOfRange.has(n.id));
    const endThreats = threats(final);
    const activeNpcCount = new Set([...attacks, ...endThreats.map((n) => n.id)]).size;
    const solo = endThreats.length === 1 && final.npcs.length > 1 ? reachable[0] : undefined;
    const isolated =
      solo &&
      frames.length >= 3 &&
      frames.slice(-3, -1).every((f) => {
        const prior = threats(f);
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
      start,
      randomMovementTick: movement.firstDraw,
      ...(combat
        ? {
            openingWaypoints: route.waypoints,
            waypoints: moves,
            fight: {
              policy: combat.policy,
              outcome: !previous.isAlive ? 'died' : cleared && combat.prayers ? 'clear' : 'incomplete',
              kills,
              damage: previous.damageHistory.reduce(
                (sum, h) => sum + (h.targetId === 'player' ? h.effectiveDamage : 0),
                0,
              ),
              offPrayer: previous.damageHistory.filter((h) => h.targetId === 'player' && h.prayedCorrectly === false)
                .length,
            } satisfies FightResult,
          }
        : {}),
      possibleClashes: frames.filter((f) => f.dependsOnOrbs).length,
      frames,
      playerPath,
      ...countInputs(frames),
      reachable,
      endTargets: seen,
      hazardCount,
      attackCount,
      switchCount,
      consecutiveSwitches,
      juggleAttacks,
      maxStyles,
      clashCount,
      activeNpcCount,
      isolated,
      volley,
      verdict: clashCount
        ? 'clash'
        : final.npcs.length && !activeNpcCount && !attackCount
          ? 'safespotted'
          : 'clean_offtick',
      timeline: frames.filter((f) => f.moveNote || f.events.length || f.hazards.length || f.turn?.notes.length),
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
  loader?: ObjTypeLoader | null,
) {
  if (plan.fight && !loader) throw new Error('Wait for item stats before playing a full solve.');
  return withEngine(scenario, plan.fight ? loader! : undefined, !!plan.fight, (engine) => {
    if (!plan.fight && equipment) engine.setEquipment(equipment);
    const recorder = new ReplayRecorder({}, undefined, { idleClock: 'held' });
    recorder.startRun(engine.getRunConfig());
    const highlights = new Map<number, NpcHighlightEntry>();
    const start = engine.getState();
    recorder.recordFrame(start.currentTick, start.playerPosition, start, [], { activeGamePanelTab: 'prayer' });
    for (const frame of plan.frames) {
      const target = frame.turn?.destination ?? targetAt(plan, frame.tickOffset, scenario.playerTile);
      const prayer = frame.samplePrayer;
      if (prayer && prayer !== engine.activePrayer) {
        engine.queueProtectionPrayer(prayer);
        recorder.recordAction({ type: 'protectionPrayer', prayer });
      }
      for (const action of frame.turn?.actions ?? []) {
        engine.applyAction(action);
        recorder.recordAction(action);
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
      if (
        plan.fight &&
        (state.playerHP !== frame.playerHP ||
          state.npcs.filter((n) => n.alive && colosseumKindFromNpcType(n.npcTypeId)).length !== frame.npcs.length)
      )
        throw new Error('The recorded fight diverged. Try another route.');
      for (const npc of state.npcs) {
        const kind = colosseumKindFromNpcType(npc.npcTypeId);
        if (!kind || !npc.npcTypeId || !npc.alive) continue;
        const predicted = frame.npcs.find((p) => p.id === npc.id);
        if (
          !predicted ||
          (plan.fight && predicted.hp !== npc.hp) ||
          predicted.x !== npc.position[0] ||
          predicted.y !== npc.position[1]
        ) {
          throw new Error('A recorded NPC diverged. Try another route.');
        }
        highlights.set(npc.npcTypeId, {
          npcTypeId: npc.npcTypeId,
          npcName: solverNpcLabels[kind],
          mode: 'trueTile',
          color: kind === plan.isolated?.kind ? '#ffbf4d' : '#cf98ff',
        });
      }
      const moving =
        !state.attackTarget && (state.playerPosition[0] !== target[0] || state.playerPosition[1] !== target[1]);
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
