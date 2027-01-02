import { hasAttackReach, isUnderNpc } from '../core/combat/distance';
import { isEncounterVisualEvent } from '../core/events/encounterVisual';
import { applyPlayerInput, type PlayerInput } from '../core/playerInput';
import type { EngineAction, SimulationEngine } from '../core/SimulationEngine';
import { COLOSSEUM_DEFAULT_PRESETS, EQUIPMENT_PRESETS } from '../data/playerPresets';
import { CUSTOM_SCENARIO_SPAWN_TICK } from '../encounters/colosseum/waves/ColosseumWaveRun';
import { COLOSSUS_ATTACK_RANGE } from '../npcs/colosseum/colossusReach';
import {
  ARTILLERY_LANDING_TICKS,
  ARTILLERY_TARGET_TICKS,
  JAVELIN_COLOSSUS_SPOTANIMS,
} from '../npcs/colosseum/javelinColossus';
import { SERPENT_SHAMAN_ATTACK_RANGE } from '../npcs/colosseum/serpentShaman';
import { WARBAND_ATTACK_PERIOD_TICKS, WARBANDER_PROFILES } from '../npcs/colosseum/warband';
import type { ObjTypeLoader } from '../rs/config/objtype/ObjTypeLoader';
import { type Coordinate, type NpcState, PrayerType, type SimulationState } from '../types/simulation';
import type { SolverRoute, SolverTile, SolverWaypoint } from './colosseumSimulation';
import {
  COLOSSEUM_PILLARS,
  type ColosseumScenarioNpcKind,
  colosseumKindFromNpcType,
  isScenarioTileWalkable,
} from './customScenario';

export const WAVE_KIT = EQUIPMENT_PRESETS.sol_heredit![COLOSSEUM_DEFAULT_PRESETS.waves]!;
export const FIGHT_LIMIT = 600;
export interface MidFightPhase {
  readonly startTick: number;
  readonly cue?: string;
  readonly waypoints: readonly SolverWaypoint[];
  readonly holdUntil?: number;
  readonly fullL?: SolverRoute['fullL'];
}
export interface FightPolicy {
  readonly walk: boolean;
  readonly longWalk?: boolean;
  readonly seerFirst: boolean;
  readonly focus: 'nearest' | 'threat' | 'shockwave';
  readonly sidestep?: SolverWaypoint;
  readonly adjustments?: readonly SolverWaypoint[];
  readonly phases?: readonly MidFightPhase[];
  readonly lightSwitches?: boolean;
  readonly paced?: boolean;
  readonly styleSafe?: boolean;
}
export interface FightOptions {
  readonly loader: ObjTypeLoader;
  readonly policy: FightPolicy;
  /** First pass observes launches. Only the protected pass can claim a clear. */
  readonly prayers?: readonly (PrayerType | null)[];
}
export interface FightResult {
  readonly outcome: 'clear' | 'died' | 'incomplete';
  readonly kills: number;
  readonly damage: number;
  readonly offPrayer: number;
  readonly policy: FightPolicy;
}
export interface PlayerTurn {
  readonly actions: readonly EngineAction[];
  readonly destination: Coordinate;
  readonly move?: SolverWaypoint;
  readonly notes: readonly string[];
  readonly clicks: number;
}
type Enemy = NpcState & { kindId: ColosseumScenarioNpcKind };
const roles = {
  fremennikArcher: WARBANDER_PROFILES.archer,
  fremennikBerserker: WARBANDER_PROFILES.berserker,
  fremennikSeer: WARBANDER_PROFILES.seer,
};
function warband(kind: ColosseumScenarioNpcKind) {
  return kind === 'fremennikArcher' || kind === 'fremennikBerserker' || kind === 'fremennikSeer' ? roles[kind] : null;
}

// Individual switches from the existing Waves Max inventory. Player gear is never edited in place.
const weapons = {
  magic: { id: WAVE_KIT.equipment.weapon!, name: 'Shadow', prayer: PrayerType.Augury },
  range: { id: 20997, name: 'Twisted bow', prayer: PrayerType.Rigour },
  melee: { id: 22324, name: 'Rapier', prayer: PrayerType.Piety },
};

function distance([x, y]: SolverTile, [a, b]: SolverTile) {
  return Math.max(Math.abs(x - a), Math.abs(y - b));
}
function reaches(tile: SolverTile, n: Enemy, range: number) {
  return !isUnderNpc([...tile], n.position, n.size) && hasAttackReach(...tile, ...n.position, n.size, range);
}

export function npcThreatRange(kind: ColosseumScenarioNpcKind) {
  if (kind === 'javelinColossus' || kind === 'shockwaveColossus' || kind === 'manticore') return COLOSSUS_ATTACK_RANGE;
  if (kind === 'serpentShaman') return SERPENT_SHAMAN_ATTACK_RANGE;
  return 1;
}

function npcThreatMask(kind: ColosseumScenarioNpcKind) {
  if (kind === 'manticore') return 7;
  if (kind === 'javelinColossus' || kind === 'fremennikArcher') return 1;
  if (kind === 'shockwaveColossus' || kind === 'serpentShaman' || kind === 'fremennikSeer') return 2;
  return 4;
}

function threatProfile(tile: SolverTile, enemies: Enemy[]) {
  let mask = 0;
  let count = 0;
  for (const n of enemies) {
    if (!reaches(tile, n, npcThreatRange(n.kindId))) continue;
    count++;
    mask |= npcThreatMask(n.kindId);
  }
  const styles = (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
  return { styles, count };
}

// Long straight Ctrl-click walk along a pillar's safe shadow corridor (e.g. west behind NW/SW
// or east behind NE/SE) or safe wall edge, keeping heavy-mob exposure flat while minimizing clicks.
function warbandLongWalkTile(
  from: SolverTile,
  prev: SolverTile | null,
  enemies: Enemy[],
  blocked: (tile: SolverTile) => boolean,
): SolverTile | undefined {
  const heavy = enemies.filter((n) => !warband(n.kindId));
  const heavyCount = (tile: SolverTile) => heavy.filter((n) => reaches(tile, n, npcThreatRange(n.kindId))).length;
  const usable = (tile: SolverTile) =>
    (tile[0] !== from[0] || tile[1] !== from[1]) &&
    isScenarioTileWalkable('colosseum', ...tile) &&
    !blocked(tile) &&
    !heavy.some((n) => isUnderNpc([...tile], n.position, n.size));
  const [x, y] = from;
  const baseHeavy = heavyCount(from);
  const MAX_RUNWAY = 6;
  type Runway = { tile: SolverTile; len: number; inShadow: boolean; reversesPrev: boolean };
  const runways: Runway[] = [];
  const pushRay = (dx: number, dy: number, maxLen: number, inShadow: boolean) => {
    if (maxLen <= 0) return;
    let end: SolverTile | null = null;
    let len = 0;
    for (let k = 1; k <= maxLen; k++) {
      const t: SolverTile = [x + dx * k, y + dy * k];
      if (!usable(t) || heavyCount(t) > baseHeavy) break;
      end = t;
      len = k;
    }
    if (!end) return;
    const stepX = x + dx;
    const stepY = y + dy;
    const reversesPrev = prev !== null && stepX === prev[0] && stepY === prev[1];
    runways.push({ tile: end, len, inShadow, reversesPrev });
  };

  for (const p of COLOSSEUM_PILLARS) {
    const east = p.x + p.size - 1;
    const north = p.y + p.size - 1;
    const westFace = p.x - 1;
    const eastFace = east + 1;
    const southFace = p.y - 1;
    const northFace = north + 1;
    if (x <= westFace && y >= p.y && y <= north) {
      pushRay(-1, 0, MAX_RUNWAY, true);
      pushRay(1, 0, Math.min(MAX_RUNWAY, westFace - x), true);
      pushRay(0, -1, MAX_RUNWAY, false);
      pushRay(0, 1, MAX_RUNWAY, false);
    } else if (x >= eastFace && y >= p.y && y <= north) {
      pushRay(1, 0, MAX_RUNWAY, true);
      pushRay(-1, 0, Math.min(MAX_RUNWAY, x - eastFace), true);
      pushRay(0, -1, MAX_RUNWAY, false);
      pushRay(0, 1, MAX_RUNWAY, false);
    } else if (y >= northFace && x >= p.x && x <= east) {
      pushRay(0, 1, MAX_RUNWAY, true);
      pushRay(0, -1, Math.min(MAX_RUNWAY, y - northFace), true);
      pushRay(-1, 0, MAX_RUNWAY, false);
      pushRay(1, 0, MAX_RUNWAY, false);
    } else if (y <= southFace && x >= p.x && x <= east) {
      pushRay(0, -1, MAX_RUNWAY, true);
      pushRay(0, 1, Math.min(MAX_RUNWAY, southFace - y), true);
      pushRay(-1, 0, MAX_RUNWAY, false);
      pushRay(1, 0, MAX_RUNWAY, false);
    }
  }
  if (!runways.length) {
    pushRay(-1, 0, MAX_RUNWAY, false);
    pushRay(1, 0, MAX_RUNWAY, false);
    pushRay(0, -1, MAX_RUNWAY, false);
    pushRay(0, 1, MAX_RUNWAY, false);
  }
  if (!runways.length) return warbandWalkTile(from, prev, enemies, blocked);
  runways.sort((a, b) => {
    // Bounce back with a long straight runway rather than taking a 1-tile dead-end sidestep.
    const aUseful = a.len >= 3 ? 0 : 1;
    const bUseful = b.len >= 3 ? 0 : 1;
    if (a.inShadow !== b.inShadow) return Number(b.inShadow) - Number(a.inShadow);
    if (aUseful !== bUseful) return aUseful - bUseful;
    if (a.reversesPrev !== b.reversesPrev) return Number(a.reversesPrev) - Number(b.reversesPrev);
    return b.len - a.len;
  });
  return runways[0]!.tile;
}

// Pick a Ctrl-click walk destination along cover to keep Fremenniks off their
// adjacent attack slots without stepping into hazards or pulling extra heavy mobs.
function warbandWalkTile(
  from: SolverTile,
  prev: SolverTile | null,
  enemies: Enemy[],
  blocked: (tile: SolverTile) => boolean,
): SolverTile | undefined {
  const heavy = enemies.filter((n) => !warband(n.kindId));
  const heavyCount = (tile: SolverTile) => heavy.filter((n) => reaches(tile, n, npcThreatRange(n.kindId))).length;
  const usable = (tile: SolverTile) =>
    (tile[0] !== from[0] || tile[1] !== from[1]) &&
    isScenarioTileWalkable('colosseum', ...tile) &&
    !blocked(tile) &&
    !heavy.some((n) => isUnderNpc([...tile], n.position, n.size));
  const [x, y] = from;
  for (const p of COLOSSEUM_PILLARS) {
    const east = p.x + p.size - 1;
    const north = p.y + p.size - 1;
    const westFace = p.x - 1;
    const eastFace = east + 1;
    const southFace = p.y - 1;
    const northFace = north + 1;
    // West or east pillar face (including 1–2 tiles off-face if pushed out).
    if ((Math.abs(x - westFace) <= 2 || Math.abs(x - eastFace) <= 2) && y >= p.y && y <= north) {
      const low: SolverTile = [x, p.y];
      const high: SolverTile = [x, north];
      const mid: SolverTile = [x, p.y + 1];
      const candidates: SolverTile[] =
        y === p.y
          ? [high, mid]
          : y === north
            ? [low, mid]
            : prev && prev[1] > y
              ? [low, high]
              : prev && prev[1] < y
                ? [high, low]
                : [high, low];
      const baseHeavy = heavyCount(from);
      // Prefer a full 2-tile face walk when its endpoint doesn't pull extra heavy mobs,
      // otherwise step 1 tile along the face to keep moving without breaking cover.
      const safe = candidates.filter((t) => usable(t) && heavyCount(t) <= baseHeavy);
      if (safe.length) return safe[0];
      const ok = candidates.filter(usable);
      if (ok.length) return ok.sort((a, b) => heavyCount(a) - heavyCount(b))[0];
    }
    // North or south pillar face (including 1–2 tiles off-face).
    if ((Math.abs(y - southFace) <= 2 || Math.abs(y - northFace) <= 2) && x >= p.x && x <= east) {
      const low: SolverTile = [p.x, y];
      const high: SolverTile = [east, y];
      const mid: SolverTile = [p.x + 1, y];
      const candidates: SolverTile[] =
        x === p.x
          ? [high, mid]
          : x === east
            ? [low, mid]
            : prev && prev[0] > x
              ? [low, high]
              : prev && prev[0] < x
                ? [high, low]
                : [high, low];
      const baseHeavy = heavyCount(from);
      const safe = candidates.filter((t) => usable(t) && heavyCount(t) <= baseHeavy);
      if (safe.length) return safe[0];
      const ok = candidates.filter(usable);
      if (ok.length) return ok.sort((a, b) => heavyCount(a) - heavyCount(b))[0];
    }
  }
  const adjacent: SolverTile[] = [
    [x, y + 1],
    [x, y - 1],
    [x + 1, y],
    [x - 1, y],
  ];
  return adjacent
    .filter(usable)
    .sort(
      (a, b) =>
        heavyCount(a) - heavyCount(b) ||
        Number(prev !== null && a[0] === prev[0] && a[1] === prev[1]) -
          Number(prev !== null && b[0] === prev[0] && b[1] === prev[1]),
    )[0];
}

function warbandThreatensNextTick(tick: number, from: SolverTile, members: Enemy[]): boolean {
  for (const n of members) {
    const profile = warband(n.kindId);
    if (!profile) continue;
    // Use the actor's phase even for already-active stacks and delayed spawns.
    const spawn = (n.spawnTick ?? CUSTOM_SCENARIO_SPAWN_TICK) - CUSTOM_SCENARIO_SPAWN_TICK;
    const elapsed = tick + 1 - spawn - profile.attackPhase;
    if (elapsed < 0 || elapsed % WARBAND_ATTACK_PERIOD_TICKS !== 0) continue;
    // Warbanders run up to 2 tiles/tick to reach a cardinal adjacent slot.
    if (Math.abs(n.position[0] - from[0]) + Math.abs(n.position[1] - from[1]) <= 4) return true;
  }
  return false;
}

// Prefer the nearest opening that gives a shot without exposing the whole stack.
// When `styleSafe` is enabled, score by distinct incoming attack styles at real NPC
// reach (favoring 1v1 or same-style stacks over multi-style flicking).
// Once in combat these choices use live positions, never the original spawn layout.
function reveal(from: Coordinate, enemies: Enemy[], range: number, styleSafe = false): SolverTile | undefined {
  let best: SolverTile | undefined;
  let cost = Infinity;
  for (let dx = -4; dx <= 4; dx++) {
    for (let dy = -4; dy <= 4; dy++) {
      const tile: SolverTile = [from[0] + dx, from[1] + dy];
      if (
        !isScenarioTileWalkable('colosseum', ...tile) ||
        enemies.some((n) => isUnderNpc([...tile], n.position, n.size))
      )
        continue;
      const count = enemies.filter((n) => reaches(tile, n, range)).length;
      if (!count) continue;
      let score: number;
      if (styleSafe) {
        const threat = threatProfile(tile, enemies);
        score = threat.styles * 10 + threat.count * 3 + distance(tile, from);
      } else {
        score = count * 3 + distance(tile, from);
      }
      if (score < cost) {
        best = tile;
        cost = score;
      }
    }
  }
  return best;
}

export class WaveFighter {
  private destination: SolverTile | null = null;
  private prevTile: SolverTile | null = null;
  private opening = true;
  private nextInputTick = 0;
  private previousEnemyCount = 0;
  private activePhase = -1;
  private fullL: SolverRoute['fullL'];
  private lastAttack = -10;
  private dragging = 0;
  private healer?: string;
  private lastTargetId?: string;
  private readonly shadows = new Map<string, number>();
  private readonly inFlightKill = new Map<string, number>();
  constructor(
    private readonly route: SolverRoute,
    private readonly policy: FightPolicy,
    private readonly range: number,
  ) {
    this.fullL = route.fullL;
  }

  private exposure(tile: SolverTile, enemies: Enemy[], target: string | null) {
    if (this.policy.styleSafe) {
      const { styles, count } = threatProfile(tile, enemies);
      const keepTarget = enemies.some((n) => n.id === target && reaches(tile, n, this.range));
      return styles * 6 + count * 2 - (keepTarget ? 3 : 0);
    }
    return enemies.reduce((sum, n) => sum + (reaches(tile, n, this.range) ? (n.id === target ? -2 : 1) : 0), 0);
  }

  private isDoomed(id: string, tick: number) {
    const launchedAt = this.inFlightKill.get(id);
    return launchedAt !== undefined && tick - launchedAt <= 4;
  }

  launched(
    tick: number,
    targetId?: string,
    style?: 'magic' | 'range' | 'melee',
    targetKind?: ColosseumScenarioNpcKind,
  ) {
    this.lastAttack = tick;
    this.dragging = 0;
    if (!targetId || !targetKind || !style) return;
    const role = warband(targetKind);
    if (!role || role.weakness !== style) return;
    // Shadow always one-shots Berserker (48 HP), Twisted bow always one-shots Seer (50 HP),
    // and full melee switches one-shot Archer (50 HP); light melee needs a second swing.
    if (targetKind !== 'fremennikArcher' || !this.policy.lightSwitches) {
      this.inFlightKill.set(targetId, tick);
    }
  }

  turn(engine: SimulationEngine, state: SimulationState, tick: number): PlayerTurn {
    const actions: EngineAction[] = [];
    const notes: string[] = [];
    let clicks = 0;
    let move: SolverWaypoint | undefined;
    const input = (value: PlayerInput) => {
      clicks++;
      if (this.policy.paced) this.nextInputTick = tick + 2;
      const next = applyPlayerInput(
        {
          applyAction(action) {
            actions.push(action);
            engine.applyAction(action);
          },
          getGroundItem: (id) => engine.getGroundItem(id),
          getLocInteractionDestination: (key) => engine.getLocInteractionDestination(key),
          acceptsEncounterInput: (value) => engine.acceptsEncounterInput(value),
        },
        value,
      );
      if (next !== undefined) this.destination = next;
    };
    const result = (): PlayerTurn => ({
      actions,
      notes,
      move,
      clicks,
      destination: [...(this.destination ?? state.playerPosition)],
    });
    const startWalk = (to: SolverTile, walk = false) => {
      move = { tickOffset: tick, tile: to, note: `${walk ? 'Ctrl-click walk' : 'Run'} to (${to.join(', ')})` };
      input({ kind: 'walk', to, ...(walk ? { ctrl: true } : {}) });
    };
    const go = (to: SolverTile, walk = false) => {
      startWalk(to, walk);
      return result();
    };
    const from = state.playerPosition;
    const prevTile = this.prevTile;
    this.prevTile = [...from];
    // Always ingest encounter telegraphs before any early hold return so artillery
    // shadows and Minotaur heals are never missed across phase transitions.
    let artillery = false;
    for (const ev of engine.getLastTickEvents()) {
      if (!isEncounterVisualEvent(ev)) continue;
      for (const anim of ev.animations) {
        if (anim.clipId === 'heal') this.healer = anim.actorId;
        if (anim.clipId === 'artillery' && anim.actorId === state.attackTarget) artillery = true;
      }
      for (const graphic of ev.graphics) {
        if (graphic.spotAnimId === JAVELIN_COLOSSUS_SPOTANIMS.artilleryShadow && graphic.target.kind === 'tile')
          this.shadows.set(
            graphic.target.position.join(','),
            tick - 1 + ARTILLERY_LANDING_TICKS - ARTILLERY_TARGET_TICKS,
          );
      }
    }
    const enemies = state.npcs.flatMap((n) => {
      const kindId = colosseumKindFromNpcType(n.npcTypeId);
      return kindId && n.alive && n.hp > 0 ? [{ ...n, kindId }] : [];
    });
    const members = enemies.filter((n) => warband(n.kindId));
    // Give the player time to see a kill and change prayer before the next peek.
    if (this.policy.paced && enemies.length < this.previousEnemyCount) this.nextInputTick = tick + 3;
    this.previousEnemyCount = enemies.length;
    const phases = this.policy.phases;
    if (phases) {
      const started = phases.findIndex((ph) => ph.startTick === tick);
      if (started >= 0) {
        this.activePhase = started;
        const phase = phases[started]!;
        this.fullL = phase.fullL;
        if (phase.cue) notes.push(phase.cue);
      }
    }
    const phasePoint = phases?.flatMap((ph) => ph.waypoints).find((w) => w.tickOffset === tick);
    const adjPoint =
      this.policy.adjustments?.find((w) => w.tickOffset === tick) ??
      (this.policy.sidestep?.tickOffset === tick ? this.policy.sidestep : undefined);
    const point = adjPoint ?? phasePoint ?? this.route.waypoints.find((w) => w.tickOffset === tick);
    if (point && (!members.length || !this.policy.walk || point.tile[0] !== from[0] || point.tile[1] !== from[1]))
      return go(point.tile);
    if (this.destination && distance(from, this.destination) === 0) this.destination = null;
    const styleOf = (kind: ColosseumScenarioNpcKind): 'magic' | 'range' | 'melee' => {
      const r = warband(kind);
      return (
        r?.weakness ??
        (this.range === 1 ? 'melee' : kind === 'serpentShaman' || kind === 'jaguarWarrior' ? 'magic' : 'range')
      );
    };
    const equipForStyle = (style: 'magic' | 'range' | 'melee', budget: number): boolean => {
      const weapon = weapons[style];
      if (engine.playerEquipment.weapon !== weapon.id) {
        if (clicks >= budget) return false;
        const inventoryIndex = engine.inventory.findIndex((item) => item?.id === weapon.id);
        if (inventoryIndex < 0) throw new Error(`Missing ${weapon.name} in Waves Max.`);
        input({
          kind: 'action',
          action: { type: 'equipFromInventory', slot: 'weapon', itemId: weapon.id, inventoryIndex },
        });
        notes.push(`Equip ${weapon.name}`);
      }
      const kit =
        style === 'melee'
          ? ([
              ['amulet', 29804, 'Rancour'],
              ['ring', 28307, 'Ultor'],
              ['cape', 21295, 'Infernal cape'],
              ['hands', 22981, 'Ferocious gloves'],
            ] as const)
          : style === 'range'
            ? ([
                ['amulet', 33639, 'Rupture'],
                ['ring', 28310, 'Venator ring'],
                ['cape', 28955, 'Quiver'],
                ['hands', 26235, 'Vambraces'],
              ] as const)
            : ([
                ['amulet', 12002, 'Occult'],
                ['hands', 31106, 'Confliction gauntlets'],
              ] as const);
      for (const [slot, itemId, label] of kit) {
        // Also test a lower-input option. Its damage rolls, extra swings and
        // incoming attacks still have to beat the complete gear switch.
        if (this.policy.lightSwitches && slot !== 'amulet') continue;
        if (engine.playerEquipment[slot] === itemId) continue;
        if (clicks >= budget) return false;
        const inventoryIndex = engine.inventory.findIndex((item) => item?.id === itemId);
        if (inventoryIndex < 0) throw new Error(`Missing ${label} in Waves Max.`);
        input({ kind: 'action', action: { type: 'equipFromInventory', slot, itemId, inventoryIndex } });
        notes.push(label);
      }
      if (clicks >= budget) return false;
      if (!engine.boostPrayers.includes(weapon.prayer)) {
        input({ kind: 'action', action: { type: 'offensivePrayer', prayer: weapon.prayer } });
        notes.push(weapon.prayer);
      }
      return true;
    };

    let prepFullLOpening = false;
    if (this.opening) {
      const lastOpeningTick = this.route.waypoints.at(-1)?.tickOffset ?? 0;
      // On warband waves, start fighting and kiting as soon as the initial pillar run
      // finishes instead of freezing for a late rotation while Fremenniks swarm you.
      const holdForWaypoints =
        members.length && !this.route.pull ? tick < Math.min(lastOpeningTick, 4) : tick < lastOpeningTick;
      if (holdForWaypoints || this.destination || tick <= (this.route.pull?.alignedAt ?? -1)) {
        if (!(!this.policy.paced && !members.length && this.fullL)) return result();
        prepFullLOpening = true;
      } else {
        const wait = this.route.waitForTarget;
        if (
          wait &&
          tick < wait.until &&
          !members.length &&
          !this.shadows.size &&
          enemies.some((n) => n.id === wait.actorId && !reaches(from, n, this.range))
        )
          return result();
        this.opening = false;
        if (this.policy.paced) this.nextInputTick = Math.max(this.nextInputTick, tick + 1);
      }
    }
    if (prepFullLOpening && this.fullL) {
      if (tick >= this.nextInputTick) {
        const cornerPool = enemies.filter((n) => reaches(this.fullL!.corner, n, this.range));
        const cornerTarget =
          (this.policy.focus === 'shockwave' ? cornerPool.find((n) => n.kindId === 'shockwaveColossus') : undefined) ??
          cornerPool[0];
        if (cornerTarget) equipForStyle(styleOf(cornerTarget.kindId), 2);
      }
      return result();
    }
    const danger = state.encounter.kind === 'sol_heredit' ? state.encounter.state : null;
    const blocked = (tile: SolverTile): boolean =>
      Boolean(
        (this.shadows.get(tile.join(',')) ?? -1) > tick ||
          danger?.moltenPoolTiles?.some((t) => distance(t, tile) === 0) ||
          danger?.solarflareTiles.some((t) => distance(t, tile) === 0),
      );
    // A late sideways dodge can free the front NPC. Instead, when fighting
    // an isolated Javelin, bait the marker straight out from the pillar and
    // tuck back as soon as it locks. The gap between throws accommodates
    // one protected attack from the front NPC. Validate both in the fight.
    if (this.fullL && enemies.length > 1 && !members.length) {
      const { corner, bait } = this.fullL;
      const clear = (tile: SolverTile) =>
        isScenarioTileWalkable('colosseum', ...tile) &&
        !blocked(tile) &&
        !enemies.some((n) => isUnderNpc([...tile], n.position, n.size));
      if (artillery && !distance(from, corner) && clear(bait)) {
        notes.push('Bait artillery');
        return go(bait);
      }
      if (!distance(from, bait) && (this.shadows.get(bait.join(',')) ?? -1) > tick && clear(corner)) {
        notes.push('Return to corner');
        return go(corner);
      }
    }
    const landing = this.shadows.get(from.join(','));
    if (
      landing === tick + 1 ||
      (this.policy.paced && landing === tick + 2) ||
      danger?.moltenPoolTiles?.some((t) => distance(t, from) === 0)
    ) {
      const [x, y] = from;
      const choices: SolverTile[] = [
        [x, y + 1],
        [x, y - 1],
        [x + 1, y],
        [x - 1, y],
      ];
      const step = choices
        .filter(
          (t) =>
            isScenarioTileWalkable('colosseum', ...t) &&
            !blocked(t) &&
            !enemies.some((n) => isUnderNpc([...t], n.position, n.size)),
        )
        .sort(
          (a, b) => this.exposure(a, enemies, state.attackTarget) - this.exposure(b, enemies, state.attackTarget),
        )[0];
      if (step) {
        notes.push('Dodge');
        return go(step);
      }
    }
    if (this.activePhase >= 0 && phases) {
      const ph = phases[this.activePhase]!;
      if (tick < (ph.waypoints.at(-1)?.tickOffset ?? ph.startTick) || this.destination || tick <= (ph.holdUntil ?? -1))
        return result();
      this.activePhase = -1;
    }
    // Scheduled movement and hazard dodges above always take priority.
    if (!enemies.length || tick < this.nextInputTick) return result();
    const current = enemies.find((n) => n.id === state.attackTarget);
    if (this.fullL && !members.length && current && current.kindId !== 'fremennikArcher') {
      this.lastTargetId = current.id;
    }
    const activeMembers = members.filter((n) => !this.isDoomed(n.id, tick));
    const imminentWarband = members.length > 0 && this.policy.walk && warbandThreatensNextTick(tick, from, members);
    const nearbyWarband = activeMembers.some((n) => distance(from, n.position) <= 4);
    if (
      members.length &&
      this.policy.walk &&
      !this.destination &&
      (imminentWarband ||
        (activeMembers.length > 0 && state.playerAttackCooldown > 1 && (nearbyWarband || tick === this.lastAttack + 1)))
    ) {
      const end = this.policy.longWalk
        ? warbandLongWalkTile(from, prevTile, enemies, blocked)
        : warbandWalkTile(from, prevTile, enemies, blocked);
      // Do not return early: equipping gear and toggling offensive prayers keep the walk
      // active, so we prepare the next style in motion instead of standing still to swap.
      if (end) startWalk(end, true);
    }
    if (!members.length && (this.destination || (state.playerAttackCooldown > 1 && current))) return result();
    const priority = (n: Enemy) => {
      if (n.kindId === 'fremennikSeer') return this.policy.seerFirst ? 0 : 1;
      if (n.kindId === 'fremennikBerserker') return this.policy.seerFirst ? 1 : 0;
      if (n.kindId === 'fremennikArcher') return 2;
      if (this.policy.focus === 'nearest') return distance(from, n.position);
      return [
        'minotaur',
        'jaguarWarrior',
        'serpentShaman',
        'javelinColossus',
        'manticore',
        'shockwaveColossus',
      ].indexOf(n.kindId);
    };
    const healer = enemies.find((n) => n.id === this.healer);
    const pool = activeMembers.length
      ? activeMembers
      : members.length
        ? []
        : healer
          ? [healer]
          : enemies.filter((n) => reaches(from, n, this.range));
    if (members.length && !activeMembers.length) return result();
    if (!pool.length && !current) {
      const step = reveal(from, enemies, this.range, this.policy.styleSafe);
      if (step) return go(step);
    }
    // The Javelin can appear a tick before the rear Shockwave. Switch to the
    // mage once it is in range, without chasing it through cover.
    const shockwave =
      this.policy.focus === 'shockwave' ? pool.find((n) => n.kindId === 'shockwaveColossus') : undefined;
    const preferred =
      (current && pool.includes(current) ? current : undefined) ??
      (this.fullL && this.lastTargetId ? pool.find((n) => n.id === this.lastTargetId && n.hp < n.maxHp) : undefined);
    const target =
      shockwave ??
      preferred ??
      (pool.length ? pool : enemies).sort((a, b) => priority(a) - priority(b) || a.hp - b.hp)[0]!;
    if (target === healer && !reaches(from, target, this.range) && target !== current) {
      const step = reveal(from, [target], this.range, this.policy.styleSafe);
      if (step) return go(step);
    }
    const role = warband(target.kindId);
    const style = styleOf(target.kindId);
    if (target === current && engine.isAttackInteractionActive()) {
      if (++this.dragging < 10) return result();
      this.dragging = 0;
      const step = reveal(from, enemies, this.range, this.policy.styleSafe);
      if (step) return go(step);
    }
    const budget = this.policy.paced ? 1 : 2;
    if (!equipForStyle(style, budget)) return result();
    // Keep moving on any tick where standing still would let a Fremennik attack next tick.
    if (imminentWarband || state.playerAttackCooldown > 1 || clicks >= budget) return result();
    // Wait behind cover for the melee switch or approaching warbander rather than running out.
    if (role && !reaches(from, target, style === 'melee' ? 2 : this.range)) return result();
    // Attacking an NPC replaces any active walk in OSRS, so clear our tracked walk destination.
    this.destination = null;
    input({ kind: 'action', action: { type: 'attackTarget', targetId: target.id } });
    return result();
  }
}
