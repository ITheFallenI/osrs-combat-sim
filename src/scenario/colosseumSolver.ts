import type { ObjTypeLoader } from '../rs/config/objtype/ObjTypeLoader';
import { FIGHT_LIMIT, type FightPolicy, type MidFightPhase } from './colosseumCombat';
import {
  type ColosseumSolvePlan,
  type SolverRoute,
  type SolverTile,
  type SolverWaypoint,
  simulateRoute,
  solverNpcLabels,
} from './colosseumSimulation';
import {
  COLOSSEUM_PILLARS,
  type CustomScenarioConfig,
  hasScenarioLineOfSightToNpc,
  isScenarioTileWalkable,
  parseCustomScenario,
  scenarioNpcSize,
  serializeCustomScenario,
} from './customScenario';

export type { ColosseumSolvePlan } from './colosseumSimulation';

export interface ColosseumSolveReport {
  readonly scenario: CustomScenarioConfig;
  readonly fullWave?: boolean;
  readonly horizonTicks: number;
  readonly range: number;
  readonly tested: number;
  readonly easiest?: ColosseumSolvePlan;
  readonly relaxed?: ColosseumSolvePlan;
  readonly solutions: readonly ColosseumSolvePlan[];
}

export function hasWarband(scenario: CustomScenarioConfig) {
  return scenario.placements.some((p) => p.kind.startsWith('fremennik'));
}

export function solverScenario(scenario: CustomScenarioConfig, includeWarband: boolean): CustomScenarioConfig {
  const placements = scenario.placements.filter((p) => includeWarband || !p.kind.startsWith('fremennik'));
  // A warband-only exercise still needs its attackers.
  return { ...scenario, placements: placements.length ? placements : scenario.placements };
}

// Rank both recommendations by the same safety criterion. Never save a click
// by quietly accepting an extra clash or a known environmental hit.
function risk(a: ColosseumSolvePlan, b: ColosseumSolvePlan) {
  return (
    a.clashCount + a.hazardCount - b.clashCount - b.hazardCount ||
    b.possibleClashes - a.possibleClashes ||
    a.clashCount - b.clashCount
  );
}
function effort(a: ColosseumSolvePlan, b: ColosseumSolvePlan) {
  return (
    a.inputs + a.tightInputs - b.inputs - b.tightInputs ||
    a.inputs - b.inputs ||
    a.waypoints.length - b.waypoints.length ||
    a.playerPath.length - b.playerPath.length
  );
}
function comparePlans(a: ColosseumSolvePlan, b: ColosseumSolvePlan) {
  return (
    risk(a, b) ||
    a.activeNpcCount - b.activeNpcCount ||
    a.waypoints.length - b.waypoints.length ||
    a.switchCount - b.switchCount ||
    a.attackCount - b.attackCount
  );
}

export function moveAt(tickOffset: number, tile: SolverTile): SolverWaypoint {
  return { tickOffset, tile, note: `Move to (${tile.join(', ')})` };
}

// Custom mid-wave pillar stack drills spawn NPCs on tick 1, so T+0..T+2 carry the
// wave-start 3-tick spawn lockout (`COLOSSUS_FIRST_ATTACK_TICKS = 3`, `MANTICORE_FIRST_SPOT_TICKS = 3`)
// and the `spawnTick + 1` forced melee step. Starting pillar-stack moves at T+3 ensures every NPC
// is fully awake and cannot be abused by jumping out to the side before mobs can attack.
const PILLAR_STACK_AWAKE_TICK = 3;

function isPillarStackScenario(scenario: CustomScenarioConfig): boolean {
  if (hasWarband(scenario)) return false;
  const home = scenario.playerTile;
  const hidden =
    scenario.placements.length > 0 &&
    scenario.placements.every(
      (n) =>
        (n.spawnDelayTicks ?? 0) > 0 ||
        !hasScenarioLineOfSightToNpc('colosseum', ...home, n.x, n.y, scenarioNpcSize(n.kind)),
    );
  if (hidden) return true;
  return COLOSSEUM_PILLARS.some((pillar) => {
    const origin = [pillar.x, pillar.y] as const;
    const occupied = scenario.placements.some((n) => {
      const size = scenarioNpcSize(n.kind);
      return (
        n.x + size >= pillar.x &&
        n.x <= pillar.x + pillar.size &&
        n.y + size >= pillar.y &&
        n.y <= pillar.y + pillar.size
      );
    });
    for (const along of [0, 1] as const) {
      const across = along === 0 ? 1 : 0;
      const low = origin[along];
      const high = low + pillar.size - 1;
      const face = home[across] < origin[across] ? origin[across] - 1 : origin[across] + pillar.size;
      if (Math.abs(home[across] - face) <= (occupied ? 6 : 1) && home[along] >= low - 1 && home[along] <= high + 1) {
        return true;
      }
    }
    return false;
  });
}

function directRoutes(start: SolverTile, startTick = 0): SolverRoute[] {
  const routes: SolverRoute[] = [{ id: 'hold', name: 'Hold start tile', waypoints: [] }];
  // Cover both ends of every face on every pillar, even on east-side and stacked starts.
  for (const { x, y, size, key } of COLOSSEUM_PILLARS) {
    for (const side of [0, size - 1]) {
      const tiles: SolverTile[] = [
        [x - 1, y + side],
        [x + size, y + side],
        [x + side, y - 1],
        [x + side, y + size],
      ];
      for (const tile of tiles) {
        const base = tile[0] === 23 && tile[1] === 43;
        if (!base && tile[0] === start[0] && tile[1] === start[1]) continue;
        routes.push({
          id: base ? 'nw_a' : `${key}_${tile.join('_')}`,
          name: base ? 'NW A-tile (23,43)' : `${key.toUpperCase()} (${tile.join(',')})`,
          waypoints: [moveAt(startTick, tile)],
        });
      }
    }
  }
  return routes.sort((a, b) => Number(b.id === 'nw_a') - Number(a.id === 'nw_a'));
}

function distinct(plans: readonly ColosseumSolvePlan[], limit: number) {
  const result: ColosseumSolvePlan[] = [];
  const seen = new Set<string>();
  for (const plan of plans) {
    const key = plan.playerPath[plan.playerPath.length - 1]!.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(plan);
    if (result.length === limit) break;
  }
  return result;
}

// Search policy, not an encounter rule. Expand the best distinct approaches using their
// simulated arrival and first conflict, then test one-tick peeks and delayed returns.
function* branches(plan: ColosseumSolvePlan, depth: number, minTick = 0): Generator<SolverRoute> {
  const last = plan.waypoints.at(-1);
  const dest = last?.tile ?? plan.frames[0]!.playerTile;
  const arrival = plan.frames.find(
    (f) => f.tickOffset >= (last?.tickOffset ?? 0) && f.playerTile[0] === dest[0] && f.playerTile[1] === dest[1],
  );
  if (!arrival) return;
  const first = Math.max(minTick, arrival.tickOffset + 1);
  const conflict = plan.frames.find((f) => f.tickOffset >= first && (f.isClash || f.hazards.length))?.tickOffset;
  const times = depth === 1 ? [first, first + 1, first + 3, first + 5] : [first, first + 2];
  if (conflict !== undefined) times.push(Math.max(first, conflict - 2));
  const [x, y] = dest;
  const targets: SolverTile[] =
    depth === 1
      ? [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
          [x - 1, y + 1],
          [x + 1, y + 1],
          [x - 1, y - 1],
          [x + 1, y - 1],
        ]
      : [plan.waypoints.at(-2)?.tile ?? plan.playerPath[0]!, [x - 1, y], [x + 1, y], [x, y + 1], [x, y - 1]];
  if (depth === 1) {
    // Cross the whole adjacent face, e.g. from the west edge to the far
    // north corner. Moving only one tile can leave the back NPC on-tick.
    for (const pillar of COLOSSEUM_PILLARS) {
      const { x: west, y: south, size } = pillar;
      const east = west + size - 1,
        north = south + size - 1;
      if (x === west - 1 || x === east + 1) {
        if (y === north || y === south) targets.push([x < west ? east : west, y === north ? north + 1 : south - 1]);
      } else if ((y === north + 1 || y === south - 1) && (x === west || x === east)) {
        targets.push([x === west ? west - 1 : east + 1, y > north ? south : north]);
      }
    }
  }
  for (const tick of new Set(times)) {
    if (tick >= plan.frames.length - 1) continue;
    for (const tile of targets) {
      if (!isScenarioTileWalkable('colosseum', ...tile)) continue;
      yield {
        id: `${plan.id}_${tick}_${tile.join('_')}`,
        name: `${plan.name.split(' ')[0]} to (${tile.join(',')}) · +${tick}`,
        waypoints: [...plan.waypoints, moveAt(tick, tile)],
      };
    }
  }
}

// These are candidate player inputs. Creature motion, collisions and launch ticks always
// come from the encounter. Use both edges of each footprint so an obstructing neighbour
// can supply the row/column just beyond the target's south-west tile.
function* stackRoutes(scenario: CustomScenarioConfig, horizon: number, base = 0): Generator<SolverRoute> {
  const home = scenario.playerTile;
  for (const pillar of COLOSSEUM_PILLARS) {
    const origin = [pillar.x, pillar.y] as const;
    const occupied = scenario.placements.some((n) => {
      const size = scenarioNpcSize(n.kind);
      return (
        n.x + size >= pillar.x &&
        n.x <= pillar.x + pillar.size &&
        n.y + size >= pillar.y &&
        n.y <= pillar.y + pillar.size
      );
    });
    for (const along of [0, 1] as const) {
      const across = along === 0 ? 1 : 0;
      const low = origin[along];
      const high = low + pillar.size - 1;
      const face = home[across] < origin[across] ? origin[across] - 1 : origin[across] + pillar.size;
      const outward = face < origin[across] ? -1 : 1;
      if (Math.abs(home[across] - face) > (occupied ? 6 : 1) || home[along] < low - 1 || home[along] > high + 1)
        continue;
      const tile = (row: number, offset: number): SolverTile =>
        along === 0 ? [row, face + offset * outward] : [face + offset * outward, row];
      function* attempt(name: string, ...points: SolverWaypoint[]) {
        if (points.some((w) => w.tickOffset >= horizon - 2 || !isScenarioTileWalkable('colosseum', ...w.tile))) return;
        yield {
          id: `stack_${points.map((p) => [p.tickOffset, ...p.tile].join('_')).join('_')}`,
          name,
          waypoints: points,
        };
      }

      for (const sign of [-1, 1]) {
        const edge = sign < 0 ? low : high;
        const rows = new Set([edge + sign, edge + 2 * sign]);
        for (const n of scenario.placements) {
          const anchor = along === 0 ? n.x : n.y;
          const size = scenarioNpcSize(n.kind);
          for (const row of [anchor - 1, anchor, anchor + size - 1, anchor + size]) {
            const distance = sign * (row - edge);
            if (distance >= 1 && distance <= 6) rows.add(row);
          }
        }
        const corner = tile(edge, 0);
        const cornerDiffers = corner[0] !== home[0] || corner[1] !== home[1];
        // Try flush and wide step-outs, an immediate tuck, and a delayed tuck, always
        // starting at or after `base` so mobs are awake rather than in spawn lockout.
        for (const row of rows) {
          for (const width of [0, 2, 4]) {
            const out = tile(row, width);
            const travel = Math.max(1, Math.ceil(Math.max(Math.abs(out[0] - home[0]), Math.abs(out[1] - home[1])) / 2));
            yield* attempt('Step out', moveAt(base, out));
            for (const offset of [0, 1, 3]) {
              const start = base + offset;
              for (const wait of [0, 2]) {
                yield* attempt('Step out and return', moveAt(start, out), moveAt(start + travel + wait, home));
              }
            }
            if (cornerDiffers) {
              for (const wait of [0, 2]) {
                yield* attempt('Step out and tuck', moveAt(base, out), moveAt(base + travel + wait, corner));
              }
            }
          }
        }
        // Stagger first sight with a corner step, a lateral drag along the face or
        // a Z (show, hide, re-peek). Also try carrying the peek into a pillar rotation.
        for (const width of [0, 1, 2]) {
          const peek = tile(edge + sign, width);
          const deep = tile(edge + sign * 3, 0);
          yield* attempt('Corner step', moveAt(base, corner), moveAt(base + 1, peek), moveAt(base + 2, deep));
          const zStart = Math.max(base, 2);
          for (const delay of [1, 2, 3, 4, 5]) {
            yield* attempt(
              'Z step',
              moveAt(zStart, peek),
              moveAt(zStart + 1, corner),
              moveAt(zStart + 1 + delay, deep),
            );
            yield* attempt('Z step', moveAt(zStart, deep), moveAt(zStart + 2, home), moveAt(zStart + 2 + delay, peek));
          }
          for (const other of COLOSSEUM_PILLARS) {
            if (other === pillar) continue;
            const dest: SolverTile = [other.x - 1, other.y + other.size - 1];
            yield* attempt(
              `Peek and rotate ${other.key.toUpperCase()}`,
              moveAt(zStart, peek),
              moveAt(zStart + 1, corner),
              moveAt(zStart + 2, dest),
            );
          }
        }
        // A diagonal exposure followed by a return to the centre can start
        // only the rear attacker's cooldown. Re-open the flush or wide lane
        // before that cooldown ends, without forcing the first peek through a corner.
        const diagStart = Math.max(base, 2);
        for (const width of [0, 1, 2]) {
          const out = tile(edge + sign, width);
          for (const wait of [1, 2, 3, 4]) {
            for (const offset of [0, 1]) {
              yield* attempt(
                'Diagonal Z step',
                moveAt(diagStart, out),
                moveAt(diagStart + 1, home),
                moveAt(diagStart + 1 + wait, tile(edge + sign, offset)),
              );
            }
          }
        }
        for (const width of [1, 2, 4, 6]) {
          const back = tile(edge, width);
          yield* attempt('Drag along face', moveAt(base, back));
          yield* attempt('Drag and tuck', moveAt(base, back), moveAt(base + 4, home));
          yield* attempt('Wide step', moveAt(base, back), moveAt(base + 3, tile(edge + sign * 2, width)));
        }
        // Wide destack-and-tuck: step far enough outward to out-range or unwrap a
        // rear attacker around the pillar, then tuck onto the matching pillar corner
        // so only the pulled mob has line of sight.
        for (const width of [4, 5, 6, 7]) {
          const back = tile(edge, width);
          const backTravel = Math.max(
            1,
            Math.ceil(Math.max(Math.abs(back[0] - home[0]), Math.abs(back[1] - home[1])) / 2),
          );
          for (const depth of [2, 3]) {
            const dest = tile(edge + sign * depth, width);
            const directTravel = Math.max(
              1,
              Math.ceil(Math.max(Math.abs(dest[0] - home[0]), Math.abs(dest[1] - home[1])) / 2),
            );
            for (const wait of [1, 2]) {
              yield* attempt('Destack', moveAt(base, dest), moveAt(base + directTravel + wait, corner));
              yield* attempt(
                'Destack',
                moveAt(base, back),
                moveAt(base + backTravel, dest),
                moveAt(base + backTravel + Math.ceil(depth / 2) + wait, corner),
              );
            }
          }
        }
        // Manticore pre-charge peek-and-tuck: spot an uncharged Manticore with a
        // 1-tick peek, hide while its 4-tick charge and companion cooldowns advance,
        // then re-peek cleanly synced or off-ticked right at the pillar.
        if (
          scenario.placements.some(
            (n) =>
              n.kind === 'manticore' && n.manticoreMode !== 'charged_ranged' && n.manticoreMode !== 'charged_magic',
          )
        ) {
          for (const width of [0, 1]) {
            const peek = tile(edge + sign, width);
            for (const delay of [5, 6, 7, 8, 9, 10]) {
              yield* attempt(
                'Pre-charge peek',
                moveAt(base, peek),
                moveAt(base + 1, home),
                moveAt(base + 1 + delay, peek),
              );
              if (cornerDiffers) {
                yield* attempt(
                  'Pre-charge peek',
                  moveAt(base, peek),
                  moveAt(base + 1, corner),
                  moveAt(base + 1 + delay, peek),
                );
              }
            }
          }
        }
        // 5-tile / 6-tile back-of-pillar gap: walk straight back behind cover first,
        // then step out or Z-step from the far gap to alter LoS angles and range-15 reach.
        if (Math.abs(home[across] - face) <= 1 && scenario.placements.length >= 3) {
          for (const width of [5, 6]) {
            const back = tile(edge, width);
            const backTravel = Math.max(
              1,
              Math.ceil(Math.max(Math.abs(back[0] - home[0]), Math.abs(back[1] - home[1])) / 2),
            );
            const stepOut = tile(edge + sign, width);
            yield* attempt('5-tile step-out', moveAt(base, back), moveAt(base + backTravel, stepOut));
            for (const wait of [2, 3, 4]) {
              yield* attempt(
                '5-tile Z step',
                moveAt(base, back),
                moveAt(base + backTravel, stepOut),
                moveAt(base + backTravel + 1, back),
                moveAt(base + backTravel + 1 + wait, stepOut),
              );
            }
          }
        }
      }
    }
  }
}

function describeStack(plan: ColosseumSolvePlan, hold: ColosseumSolvePlan): ColosseumSolvePlan {
  if (plan.id === 'hold' || plan.id === 'nw_a') return plan;
  const npc = plan.isolated;
  if (npc) {
    const label = solverNpcLabels[npc.kind];
    const original = hold.frames.at(-1)!.npcs.find((n) => n.id === npc.id);
    const [x, y] = plan.frames.at(-1)!.playerTile;
    // A pull requires a displaced NPC compared with standing still, a return to cover,
    // and a stable settled position. True-tile alignment (e.g. Minotaur) is a Pull;
    // unwrapping a ranged/magic mob around the pillar into solo sight is a Destack.
    if (
      original &&
      plan.waypoints.length >= 2 &&
      Math.max(Math.abs(original.x - npc.x), Math.abs(original.y - npc.y)) >= 2 &&
      Math.max(Math.abs(x - plan.playerPath[0]![0]), Math.abs(y - plan.playerPath[0]![1])) <= 2
    ) {
      let alignedAt = plan.frames.length - 1;
      while (alignedAt > 0) {
        const prev = plan.frames[alignedAt - 1]!;
        const pos = prev.npcs.find((n) => n.id === npc.id);
        if (!pos || pos.x !== npc.x || pos.y !== npc.y || prev.playerTile[0] !== x || prev.playerTile[1] !== y) break;
        alignedAt--;
      }
      const aligned =
        (npc.x === x || npc.y === y) &&
        Math.max(Math.abs(npc.x - x), Math.abs(npc.y - y)) <= scenarioNpcSize(npc.kind) + 1;
      return {
        ...plan,
        name: `${aligned ? 'Pull' : 'Destack'} ${label}`,
        pull: { actorId: npc.id, label, alignedAt },
      };
    }
    return { ...plan, name: `Isolate ${label}` };
  }
  if (!plan.clashCount && plan.volley) {
    const tactic = plan.volley === 'synced' ? 'Match prayers' : 'Off-tick';
    return { ...plan, name: `${tactic} · ${plan.name}` };
  }
  return plan;
}

// When a straight run is unsafe, change which mobs get sight before reaching
// cover. Sample a one-tick detour on each side of the direct line to every pillar.
function* openingDetours(start: SolverTile, plans: readonly ColosseumSolvePlan[]): Generator<SolverRoute> {
  const [x, y] = start;
  for (const pillar of COLOSSEUM_PILLARS) {
    const endpoints = plans
      .filter((p) => p.waypoints.length === 1 && p.id.startsWith(`${pillar.key}_`))
      .sort(comparePlans)
      .slice(0, 2);
    for (const p of endpoints) {
      for (const dx of [-2, 0, 2]) {
        for (const dy of [-2, 0, 2]) {
          const step: SolverTile = [x + dx, y + dy];
          if (!isScenarioTileWalkable('colosseum', ...step)) continue;
          for (const tick of [1, 2]) {
            const waypoints = [moveAt(tick, p.waypoints[0]!.tile)];
            if (dx || dy) waypoints.unshift(moveAt(0, step));
            yield {
              id: `${p.id}_approach_${[dx, dy, tick].join('_')}`,
              name: `Stagger to ${pillar.key.toUpperCase()}`,
              waypoints,
            };
          }
        }
      }
    }
  }
}

function recommendations(plans: ColosseumSolvePlan[], stack: boolean, hold: ColosseumSolvePlan) {
  // In a pillar drill, hiding forever with no target in sight is a comparison,
  // not a solve. For a wave opening, full cover is a useful outcome of its own.
  const ranked = stack ? plans.map((p) => describeStack(p, hold)) : plans;
  const exposed = stack ? ranked.filter((p) => p.reachable.length) : [];
  const pool = exposed.length ? exposed : ranked;
  const safest = (a: ColosseumSolvePlan, b: ColosseumSolvePlan) =>
    risk(a, b) ||
    (stack ? Number(!a.isolated) - Number(!b.isolated) || a.endTargets.length - b.endTargets.length : 0) ||
    a.activeNpcCount - b.activeNpcCount ||
    a.attackCount - b.attackCount ||
    effort(a, b);
  pool.sort(safest);
  const best = pool[0]!;
  const easiest = pool.reduce((a, b) => ((risk(a, b) || effort(a, b) || safest(a, b)) <= 0 ? a : b));
  const options = [best];
  function add(p?: ColosseumSolvePlan) {
    if (p && !options.some((o) => o.id === p.id)) options.push(p);
  }
  add(easiest);
  if (stack) {
    ranked.sort(safest);
    // Diversify by outcome, even when a return to the same tile hides all but one NPC.
    const pulls = ranked.filter((p) => p.pull && p.isolated?.kind === 'minotaur');
    add(pulls[0]);
    const short = pulls.slice().sort((a, b) => a.playerPath.length - b.playerPath.length || safest(a, b))[0];
    if (short && short.playerPath.length < pulls[0]!.playerPath.length) add({ ...short, name: 'Short Minotaur pull' });
    add(ranked.find((p) => p.pull));
    for (const volley of ['staggered', 'synced'])
      add(pool.find((p) => !p.clashCount && p.volley === volley && !p.isolated));
    add(pool.find((p) => p.name.includes('Z step') && p.attackCount && !p.clashCount));
    add(pool.find((p) => p.name.includes('Pre-charge') && p.attackCount && !p.clashCount));
    for (const p of pool) {
      if (p.isolated && !options.some((o) => o.isolated?.kind === p.isolated!.kind)) add(p);
    }
    for (const p of pool) {
      if (p.pull && !options.some((o) => o.pull && o.isolated?.kind === p.isolated?.kind)) add(p);
    }
    add(ranked.find((p) => p.waypoints.length && !p.clashCount && !p.endTargets.length && p.playerPath.length > 5));
    add(hold);
  } else {
    for (const plan of distinct(ranked, 4)) add(plan);
  }
  return { solutions: options, easiest };
}

// A fresh drill for the remaining stack. Keep the final geometry and the chosen
// first-orb style. No HP, attack cooldown or elapsed combat time is inferred.
export function afterTarget(
  report: ColosseumSolveReport,
  plan: ColosseumSolvePlan,
  id: string,
): CustomScenarioConfig | null {
  const final = plan.frames.at(-1);
  if (
    plan.fight ||
    !final ||
    final.npcs.length < 2 ||
    !plan.reachable.some((n) => n.id === id) ||
    report.scenario.placements.some((n) => (n.spawnDelayTicks ?? 0) >= report.horizonTicks) ||
    (report.scenario.reinforcements?.length && report.horizonTicks <= 66)
  )
    return null;
  const { reinforcements: _gate, ...rest } = report.scenario;
  return {
    ...rest,
    playerTile: final.playerTile,
    placements: final.npcs.filter((n) => n.id !== id).map((n, i) => ({ ...n, id: `stack_${i}` })),
  };
}

export function trySolverMove(report: ColosseumSolveReport, plan: ColosseumSolvePlan, tick: number, tile: SolverTile) {
  if (
    !Number.isInteger(tick) ||
    tick < 0 ||
    !!plan.fight ||
    tick >= report.horizonTicks ||
    !isScenarioTileWalkable('colosseum', ...tile)
  )
    return plan;
  const waypoints = [...plan.waypoints.filter((w) => w.tickOffset !== tick), moveAt(tick, tile)].sort(
    (a, b) => a.tickOffset - b.tickOffset,
  );
  return simulateRoute(
    report.scenario,
    { id: 'custom', name: 'Your route', waypoints },
    report.horizonTicks,
    report.range,
  );
}

/** Each yield leaves the live arena installed. A UI consumer may pause or drop the iterator at any point. */
export function* searchColosseum(
  input: CustomScenarioConfig,
  horizonTicks = 28,
  includeWarband = false,
  range = 10,
): Generator<number, ColosseumSolveReport> {
  const scenario = solverScenario(input, includeWarband);
  const empty = { scenario, horizonTicks, range, solutions: [], tested: 0 };
  if (scenario.arena !== 'colosseum' || !scenario.placements.length) return empty;
  if (
    !isScenarioTileWalkable('colosseum', ...scenario.playerTile) ||
    !parseCustomScenario(serializeCustomScenario(scenario), 'colosseum')
  ) {
    throw new Error('Check the player tile and scenario settings.');
  }
  if (!scenario.placements.some((p) => (p.spawnDelayTicks ?? 0) < horizonTicks)) {
    throw new Error('No mobs arrive in this window. Choose more ticks or an earlier spawn.');
  }
  const plans: ColosseumSolvePlan[] = [];
  const seen = new Set<string>();
  function duplicate(route: SolverRoute) {
    const key = route.waypoints.map((w) => [w.tickOffset, ...w.tile].join(',')).join('/');
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  }
  const minTick = isPillarStackScenario(scenario) ? PILLAR_STACK_AWAKE_TICK : 0;
  let batch = directRoutes(scenario.playerTile, minTick);
  let baseline: ColosseumSolvePlan | undefined;
  for (let depth = 0; depth <= 2; depth++) {
    const level: ColosseumSolvePlan[] = [];
    for (const route of batch) {
      if (duplicate(route)) continue;
      const plan = simulateRoute(scenario, route, horizonTicks, range);
      if (plan.id === 'nw_a') baseline = plan;
      plans.push(plan);
      level.push(plan);
      yield plans.length;
    }
    if (depth === 2 || !level.length) break;
    const beam = distinct(level.sort(comparePlans), 4);
    if (depth === 0 && baseline && !beam.includes(baseline)) beam.push(baseline);
    batch = beam.flatMap((plan) => [...branches(plan, depth + 1, minTick)]);
  }
  const hold = plans.find((p) => p.id === 'hold')!;
  let hasStackRoutes = false;
  for (const route of stackRoutes(scenario, horizonTicks, minTick)) {
    if (duplicate(route)) continue;
    hasStackRoutes = true;
    plans.push(simulateRoute(scenario, route, horizonTicks, range));
    yield plans.length;
  }
  if (!hasStackRoutes && !plans.some((p) => !p.clashCount && !p.hazardCount)) {
    for (const route of openingDetours(scenario.playerTile, plans)) {
      if (duplicate(route)) continue;
      plans.push(simulateRoute(scenario, route, horizonTicks, range));
      yield plans.length;
    }
  }
  // If a direct reveal never gives a usable shot, cut back across the face
  // from a wide diagonal. Test both corners before committing to a rotation.
  if (hasStackRoutes && !plans.some((p) => !p.clashCount && !p.hazardCount && p.reachable.length)) {
    const [x, y] = scenario.playerTile;
    const ends: SolverTile[] = [
      [x - 2, y],
      [x + 2, y],
      [x, y - 2],
      [x, y + 2],
      ...directRoutes(scenario.playerTile, minTick).flatMap((r) => r.waypoints.map((w) => w.tile)),
    ];
    for (const dx of [-2, 2]) {
      for (const dy of [-2, 2]) {
        const out: SolverTile = [x + dx, y + dy];
        if (!isScenarioTileWalkable('colosseum', ...out)) continue;
        for (const tile of ends) {
          if (
            !isScenarioTileWalkable('colosseum', ...tile) ||
            Math.max(Math.abs(x - tile[0]), Math.abs(y - tile[1])) > 7
          )
            continue;
          for (const delay of [1, 2, 3, 5]) {
            const route = {
              id: `cross_${dx}_${dy}_${delay}_${tile.join('_')}`,
              name: 'Cross the pillar face',
              waypoints: [moveAt(minTick, out), moveAt(minTick + delay, tile)],
            };
            if (duplicate(route)) continue;
            plans.push(simulateRoute(scenario, route, horizonTicks, range));
            yield plans.length;
          }
        }
      }
    }
  }
  // React to a hazard or a clash in the best approaches. A late sidestep can
  // hide one thrower, but a delayed return can reveal a different one.
  const threatened = plans.filter((p) => p.hazardCount || p.clashCount).sort(comparePlans);
  const clean = plans.some((p) => !p.clashCount && !p.hazardCount && p.reachable.length);
  const refine = clean ? threatened.filter((p) => p.hazardCount) : threatened;
  for (const plan of distinct(refine, clean ? 4 : 10)) {
    const hit = plan.frames.find((f) => f.hazards.length || (!clean && f.isClash))!;
    if (hit.tickOffset < Math.max(2, minTick + 1)) continue;
    for (const lead of clean ? [1] : [1, 3]) {
      const tick = hit.tickOffset - lead;
      if (tick < Math.max(1, minTick)) continue;
      const [x, y] = plan.frames[tick - 1]!.playerTile;
      for (const d of clean ? [1] : [1, 2]) {
        for (const tile of [
          [x - d, y],
          [x + d, y],
          [x, y - d],
          [x, y + d],
        ] as const) {
          if (!isScenarioTileWalkable('colosseum', ...tile)) continue;
          const waypoints = [...plan.waypoints.filter((w) => w.tickOffset < tick), moveAt(tick, tile)];
          for (const back of clean ? [false] : [false, true]) {
            const moves = [...waypoints];
            if (back && hit.tickOffset + 1 < horizonTicks) moves.push(moveAt(hit.tickOffset + 1, [x, y]));
            const route = {
              id: `${plan.id}_dodge_${tick}_${tile.join('_')}_${back}`,
              name: `Sidestep at T+${tick}`,
              waypoints: moves,
            };
            if (duplicate(route)) continue;
            plans.push(simulateRoute(scenario, route, horizonTicks, range));
            yield plans.length;
          }
        }
      }
    }
  }
  const { solutions, easiest } = recommendations(plans, hasStackRoutes, hold);
  if (
    baseline &&
    (!hasStackRoutes || scenario.playerTile[0] !== 23 || scenario.playerTile[1] !== 43) &&
    !solutions.includes(baseline)
  )
    solutions.push(baseline);
  return { scenario, horizonTicks, range, solutions, easiest, tested: plans.length };
}

export function solveColosseumScenario(
  scenario: CustomScenarioConfig,
  horizonTicks = 28,
  includeWarband = false,
  range = 10,
) {
  const search = searchColosseum(scenario, horizonTicks, includeWarband, range);
  let step = search.next();
  while (!step.done) step = search.next();
  return step.value;
}

// Do not rank an untouched stack above a successful kill. A dead player cannot
// continue through the gate, even if the last projectile killed its target.
function fightRisk(a: ColosseumSolvePlan, b: ColosseumSolvePlan) {
  const x = a.fight!,
    y = b.fight!;
  const clearX = x.outcome === 'clear',
    clearY = y.outcome === 'clear';
  return (
    Number(clearY) - Number(clearX) ||
    (!clearX ? y.kills - x.kills || Number(x.outcome === 'died') - Number(y.outcome === 'died') : 0) ||
    x.offPrayer + a.hazardCount - y.offPrayer - b.hazardCount ||
    a.clashCount - a.possibleClashes - (b.clashCount - b.possibleClashes) ||
    x.damage - y.damage ||
    a.possibleClashes - b.possibleClashes
  );
}

// Prefer easier stacks to fight: fewer simultaneous styles, less active multi-style
// juggling, fewer rapid clicks, and fewer total inputs.
function fightEffortPoints(p: ColosseumSolvePlan) {
  return p.maxStyles * 12 + p.juggleAttacks * 2 + p.tightInputs + p.inputs;
}

function fightEffort(a: ColosseumSolvePlan, b: ColosseumSolvePlan) {
  return (
    a.maxStyles - b.maxStyles ||
    a.juggleAttacks * 2 + a.tightInputs + a.inputs - (b.juggleAttacks * 2 + b.tightInputs + b.inputs) ||
    a.juggleAttacks - b.juggleAttacks ||
    a.switchCount - b.switchCount ||
    effort(a, b)
  );
}

// Same no-extra-damage safety floor as fightRisk, without letting unrevealed-orb
// warnings block a genuinely easier 0-damage clear for Least effort (no damage).
function easiestFightRisk(a: ColosseumSolvePlan, b: ColosseumSolvePlan) {
  const x = a.fight!,
    y = b.fight!;
  const clearX = x.outcome === 'clear',
    clearY = y.outcome === 'clear';
  return (
    Number(clearY) - Number(clearX) ||
    (!clearX ? y.kills - x.kills || Number(x.outcome === 'died') - Number(y.outcome === 'died') : 0) ||
    x.offPrayer + a.hazardCount - y.offPrayer - b.hazardCount ||
    a.clashCount - a.possibleClashes - (b.clashCount - b.possibleClashes) ||
    x.damage - y.damage
  );
}

function planMinHP(plan: ColosseumSolvePlan) {
  let min = Infinity;
  for (const f of plan.frames) if (f.playerHP < min) min = f.playerHP;
  return min;
}

function pickRelaxedFight(
  fights: readonly ColosseumSolvePlan[],
  best: ColosseumSolvePlan,
  easiest: ColosseumSolvePlan,
): ColosseumSolvePlan | undefined {
  if (best.fight?.outcome !== 'clear' || easiest.fight?.outcome !== 'clear') return undefined;
  const basePoints = fightEffortPoints(easiest);
  let chosen: ColosseumSolvePlan | undefined;
  let chosenScore = basePoints;
  for (const p of fights) {
    const f = p.fight;
    if (!f || f.outcome !== 'clear' || p === best || p === easiest) continue;
    if (p.hazardCount > best.hazardCount) continue;
    if (f.offPrayer <= easiest.fight.offPrayer && f.damage <= easiest.fight.damage) continue;
    if (f.offPrayer > best.fight.offPrayer + 2) continue;
    if (planMinHP(p) < 40) continue;
    const pts = fightEffortPoints(p);
    if (basePoints - pts < 20) continue;
    const riskPenalty =
      Math.max(0, f.offPrayer - easiest.fight.offPrayer) * 28 + Math.max(0, f.damage - easiest.fight.damage) * 0.75;
    const total = pts + riskPenalty;
    if (total < chosenScore) {
      chosenScore = total;
      chosen = p;
    }
  }
  return chosen;
}

function runFight(
  scenario: CustomScenarioConfig,
  route: SolverRoute,
  loader: ObjTypeLoader,
  policy: FightPolicy,
  range: number,
) {
  const trial = simulateRoute(scenario, route, FIGHT_LIMIT, range, { loader, policy });
  const prayers = trial.frames.map((f) => f.samplePrayer);
  // Validate with limited HP. If a prayer changed later launches, use the newly
  // observed schedule. Never return a plan that asks playback to guess inputs.
  for (let pass = 0; pass < 3; pass++) {
    const plan = simulateRoute(scenario, route, FIGHT_LIMIT, range, { loader, policy, prayers });
    if (plan.frames.every((f, i) => f.samplePrayer === (prayers[i] ?? null))) return plan;
    for (const f of plan.frames) prayers[f.tickOffset] = f.samplePrayer;
  }
  return null;
}

export function* searchColosseumRoom(
  input: CustomScenarioConfig,
  loader: ObjTypeLoader,
  includeWarband = true,
  range = 10,
): Generator<number, ColosseumSolveReport> {
  const scenario = solverScenario(input, includeWarband);
  const base = { scenario, range, fullWave: true, horizonTicks: FIGHT_LIMIT };
  if (scenario.arena !== 'colosseum' || !scenario.placements.length) return { ...base, solutions: [], tested: 0 };
  if (
    !parseCustomScenario(serializeCustomScenario(scenario), 'colosseum') ||
    !isScenarioTileWalkable('colosseum', ...scenario.playerTile)
  )
    throw new Error('Check the player tile and scenario settings.');
  // Keep the expensive damage simulation off the hundreds of short geometry
  // probes. A late-only wave must still play the initial empty interval.
  const early = scenario.placements.some((p) => (p.spawnDelayTicks ?? 0) < 28);
  const opener = early ? yield* searchColosseum(scenario, 28, true, range) : undefined;
  let tested = opener?.tested ?? 0;
  const routes: SolverRoute[] = [];
  const warband = hasWarband(scenario);
  const seen = new Set<string>();
  const add = (route: SolverRoute) => {
    const key = route.waypoints.map((w) => [w.tickOffset, ...w.tile].join(',')).join('/');
    if (seen.has(key)) return;
    seen.add(key);
    routes.push({ id: route.id, name: route.name, waypoints: route.waypoints, pull: route.pull });
  };
  for (const plan of opener?.solutions ?? []) {
    if (warband && (!plan.waypoints.length || !alongFace(plan.waypoints.at(-1)!.tile))) continue;
    add(plan);
  }
  if (warband || !routes.length) {
    for (const route of directRoutes(scenario.playerTile)) {
      const tile = route.waypoints[0]?.tile;
      if (tile && (tile[0] === 23 || tile[0] === 42)) add(route);
    }
  }
  const fights: ColosseumSolvePlan[] = [];
  const origins = new Map<string, SolverRoute>();
  const firstMoveTick = isPillarStackScenario(scenario) ? PILLAR_STACK_AWAKE_TICK : 0;
  for (const route of routes) {
    // Always Ctrl-click walk/kite during Fremennik Warband waves; standing still lets
    // all three warbanders surround the player and attack on consecutive ticks.
    for (let index = 0; index < 2; index++) {
      const policy: FightPolicy = {
        walk: warband,
        seerFirst: index === 1,
        focus: index === 0 ? 'threat' : 'nearest',
        ...(firstMoveTick ? { firstMoveTick } : {}),
      };
      const name =
        route.name +
        (warband
          ? index === 1
            ? ' / Walk, Seer first'
            : ' / Walk, Berserker first'
          : index === 1
            ? ' / Nearest'
            : ' / Priority');
      const plan = runFight(scenario, { ...route, id: `${route.id}_${index}`, name }, loader, policy, range);
      if (plan) {
        fights.push(plan);
        origins.set(plan.id, route);
      }
      yield ++tested;
    }
  }
  if (!fights.length) throw new Error('Could not verify the prayer schedule for this room.');
  const bestFirst = (a: ColosseumSolvePlan, b: ColosseumSolvePlan) =>
    fightRisk(a, b) || a.frames.length - b.frames.length || fightEffort(a, b);
  const easiestFirst = (a: ColosseumSolvePlan, b: ColosseumSolvePlan) =>
    easiestFightRisk(a, b) || fightEffort(a, b) || a.frames.length - b.frames.length;
  fights.sort(bestFirst);
  // Compare lighter gear switches AND style-safe re-peeks on the strongest
  // and easiest-stack approaches so neither speed nor stack simplicity is missed.
  const refineSeeds = [...new Set([...fights.slice(0, 3), ...fights.slice().sort(easiestFirst).slice(0, 2)])];
  const refineVariants: readonly { suffix: string; label: string; patch: Partial<FightPolicy> }[] = warband
    ? [
        { suffix: 'long', label: 'Long Ctrl-walk', patch: { longWalk: true } },
        {
          suffix: 'long_light',
          label: 'Long Ctrl-walk, light switches',
          patch: { longWalk: true, lightSwitches: true },
        },
        { suffix: 'light', label: 'Light switches', patch: { lightSwitches: true } },
        { suffix: 'safe', label: 'Single-style peeks', patch: { styleSafe: true } },
      ]
    : [
        { suffix: 'light', label: 'Light switches', patch: { lightSwitches: true } },
        { suffix: 'safe', label: 'Single-style peeks', patch: { styleSafe: true } },
      ];
  for (const seed of refineSeeds) {
    const origin = origins.get(seed.id)!;
    for (const variant of refineVariants) {
      const policy = { ...seed.fight!.policy, ...variant.patch };
      const plan = runFight(
        scenario,
        { ...origin, id: `${seed.id}_${variant.suffix}`, name: `${seed.name} / ${variant.label}` },
        loader,
        policy,
        range,
      );
      if (plan) {
        fights.push(plan);
        origins.set(plan.id, origin);
      }
      yield ++tested;
    }
  }
  fights.sort(bestFirst);
  // Multi-stage post-kill stack re-solving and iterative clash repair:
  // 1) Rescue openings that had 0 opening clashes (e.g. a clean Stage-1 isolation or
  //    Minotaur/Manticore pull) but clashed or died on a subsequent hidden stack.
  // 2) Iteratively repair mid-fight clashes (up to 3 rounds) using BOTH a fast
  //    live-state pillar stack micro-search (destack/pull/Z-step/pre-charge) AND
  //    targeted sidesteps / pillar tucks.
  const openingEnd = (origin: SolverRoute) =>
    Math.max(origin.pull?.alignedAt ?? origin.waypoints.at(-1)?.tickOffset ?? 0, firstMoveTick);
  const firstMidClash = (plan: ColosseumSolvePlan, origin: SolverRoute) =>
    plan.frames.find((f) => f.sampleClash && f.tickOffset > openingEnd(origin) + 2);

  const repairCandidates: ColosseumSolvePlan[] = [];
  if (fights[0]!.fight!.outcome !== 'clear' || fights[0]!.fight!.offPrayer > 0) {
    repairCandidates.push(fights[0]!);
    // Also rescue clean-opener fights (e.g. Pull Manticore, Destack, or a clean pillar
    // rotation that ran smoothly through the warband) that got clean kills before their
    // first clash, preferring the distinct route that stayed clash-free the longest.
    const cleanOpeners = fights
      .map((f) => {
        if (repairCandidates.includes(f)) return null;
        const orig = origins.get(f.id);
        if (!orig) return null;
        const floor = openingEnd(orig);
        const firstClash = f.frames.find((fr) => fr.sampleClash);
        if (!firstClash || firstClash.tickOffset <= floor + 5) return null;
        if (!f.frames.some((fr) => fr.tickOffset < firstClash.tickOffset && fr.events.some((e) => e.kind === 'kill')))
          return null;
        return { plan: f, origin: orig, firstClashTick: firstClash.tickOffset };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => b.firstClashTick - a.firstClashTick || bestFirst(a.plan, b.plan));
    const seenOrigins = new Set([origins.get(fights[0]!.id)?.id]);
    for (const entry of cleanOpeners) {
      if (seenOrigins.has(entry.origin.id)) continue;
      seenOrigins.add(entry.origin.id);
      repairCandidates.push(entry.plan);
      if (repairCandidates.length >= 3) break;
    }
  }

  const triedPhases = new Set<string>();
  for (const initial of repairCandidates) {
    let current = initial;
    const origin = origins.get(current.id)!;
    for (let round = 0; round < 3; round++) {
      if (current.fight!.outcome === 'clear' && current.fight!.offPrayer === 0) break;
      const conflict = firstMidClash(current, origin);
      if (!conflict) break;
      const floor = Math.max(
        openingEnd(origin),
        current.fight!.policy.phases?.at(-1)?.holdUntil ??
          current.fight!.policy.phases?.at(-1)?.waypoints.at(-1)?.tickOffset ??
          0,
      );
      let improved: ColosseumSolvePlan | undefined;
      const consider = (candidate: ColosseumSolvePlan | null) => {
        if (!candidate) return;
        fights.push(candidate);
        origins.set(candidate.id, origin);
        if (bestFirst(candidate, improved ?? current) < 0) improved = candidate;
      };

      // Stage A: If the player was in pillar cover before this clash (e.g. right after
      // a kill or warband clear), re-solve the live remaining stack with destacks/pulls/Z-steps.
      const phaseTick = findHiddenStackTick(current, conflict.tickOffset, floor);
      if (phaseTick !== null) {
        const solvedPhases = searchMidFightStack(scenario, current, phaseTick, range);
        for (const phase of solvedPhases) {
          const sig = `${origin.id}|${phaseTick}|${phase.waypoints.map((w) => `${w.tickOffset}:${w.tile.join(',')}`).join('/')}`;
          if (triedPhases.has(sig)) continue;
          triedPhases.add(sig);
          const policy: FightPolicy = {
            ...current.fight!.policy,
            phases: [...(current.fight!.policy.phases ?? []), phase.phase],
          };
          consider(
            runFight(
              scenario,
              { ...origin, id: `stage_${tested}`, name: `${current.name} / ${phase.label} T+${phaseTick}` },
              loader,
              policy,
              range,
            ),
          );
          yield ++tested;
          if (improved && improved.fight!.outcome === 'clear' && improved.fight!.offPrayer === 0) break;
        }
      }

      // Stage B: Targeted sidesteps and pillar tucks right before the clash tick.
      if (!improved || improved.fight!.outcome !== 'clear' || improved.fight!.offPrayer > 0) {
        const existingAdj = current.fight!.policy.adjustments ?? [];
        for (const lead of [2, 4, 1, 3]) {
          const tick = conflict.tickOffset - lead;
          const before = current.frames[tick - 1];
          if (!before || tick <= floor) continue;
          const [x, y] = before.playerTile;
          const stepTiles: SolverTile[] = [
            [x - 2, y],
            [x + 2, y],
            [x, y - 2],
            [x, y + 2],
            [x, y - 1],
            [x, y + 1],
            [x - 1, y],
            [x + 1, y],
          ];
          const cover = nearestPillarCover([x, y]);
          if (cover && (cover[0] !== x || cover[1] !== y)) stepTiles.unshift(cover);
          const triedTile = new Set<string>();
          for (const tile of stepTiles) {
            const tk = tile.join(',');
            if (triedTile.has(tk) || !isScenarioTileWalkable('colosseum', ...tile)) continue;
            triedTile.add(tk);
            const policy: FightPolicy = {
              ...current.fight!.policy,
              adjustments: [...existingAdj.filter((w) => w.tickOffset !== tick), moveAt(tick, tile)],
            };
            consider(
              runFight(
                scenario,
                { ...origin, id: `adjust_${tested}`, name: `${current.name} / Step T+${tick} (${tile.join(',')})` },
                loader,
                policy,
                range,
              ),
            );
            yield ++tested;
            if (improved && improved.fight!.outcome === 'clear' && improved.fight!.offPrayer === 0) break;
          }
          if (improved && improved.fight!.outcome === 'clear' && improved.fight!.offPrayer === 0) break;
        }
      }
      if (!improved) break;
      current = improved;
    }
  }
  fights.sort(bestFirst);

  // Stage C (Easy-stack polish): if the easiest clean solve still spends many ticks
  // juggling mixed styles after a post-kill cover moment, try splicing a Stage-2
  // destack/isolation so Least effort finds chill 1v1 cleanups too.
  const easiestSeed = fights.reduce((a, b) => (easiestFirst(a, b) <= 0 ? a : b));
  const easyOrigin = origins.get(easiestSeed.id);
  if (easyOrigin && easiestSeed.fight!.outcome === 'clear' && easiestSeed.juggleAttacks >= 12) {
    const phaseTick = findPostKillCoverTick(easiestSeed, openingEnd(easyOrigin));
    if (phaseTick !== null) {
      const solvedPhases = searchMidFightStack(scenario, easiestSeed, phaseTick, range);
      for (const phase of solvedPhases) {
        const policy: FightPolicy = {
          ...easiestSeed.fight!.policy,
          phases: [...(easiestSeed.fight!.policy.phases ?? []), phase.phase],
        };
        const candidate = runFight(
          scenario,
          { ...easyOrigin, id: `easy_stage_${tested}`, name: `${easiestSeed.name} / ${phase.label} T+${phaseTick}` },
          loader,
          policy,
          range,
        );
        if (candidate) {
          fights.push(candidate);
          origins.set(candidate.id, easyOrigin);
        }
        yield ++tested;
      }
      fights.sort(bestFirst);
    }
  }

  const easiest = fights.reduce((a, b) => (easiestFirst(a, b) <= 0 ? a : b));
  const best = fights[0]!;
  const relaxed = pickRelaxedFight(fights, best, easiest);
  const solutions = [...new Set([best, easiest, ...(relaxed ? [relaxed] : []), ...fights])];
  return { ...base, solutions, easiest, ...(relaxed ? { relaxed } : {}), tested };
}

function nearPillar([x, y]: SolverTile) {
  return COLOSSEUM_PILLARS.some((p) => x >= p.x - 2 && x <= p.x + p.size + 1 && y >= p.y - 2 && y <= p.y + p.size + 1);
}

function nearestPillarCover([x, y]: SolverTile): SolverTile | undefined {
  let best: SolverTile | undefined;
  let dist = Infinity;
  for (const p of COLOSSEUM_PILLARS) {
    const candidates: SolverTile[] = [
      [p.x - 1, p.y],
      [p.x - 1, p.y + 1],
      [p.x - 1, p.y + p.size - 1],
      [p.x + p.size, p.y],
      [p.x + p.size, p.y + 1],
      [p.x + p.size, p.y + p.size - 1],
      [p.x, p.y - 1],
      [p.x + p.size - 1, p.y - 1],
      [p.x, p.y + p.size],
      [p.x + p.size - 1, p.y + p.size],
    ];
    for (const tile of candidates) {
      const d = Math.max(Math.abs(tile[0] - x), Math.abs(tile[1] - y));
      if (d > 0 && d <= 4 && d < dist && isScenarioTileWalkable('colosseum', ...tile)) {
        dist = d;
        best = tile;
      }
    }
  }
  return best;
}

function findHiddenStackTick(plan: ColosseumSolvePlan, clashTick: number, floorTick: number): number | null {
  let start = floorTick + 1;
  for (let t = clashTick - 1; t > floorTick; t--) {
    if (plan.frames[t]?.events.some((e) => e.kind === 'kill')) {
      start = t + 1;
      break;
    }
  }
  for (let t = start; t < clashTick; t++) {
    const f = plan.frames[t];
    if (!f || f.npcs.length < 2) continue;
    const inSight = f.npcs.some((n) =>
      hasScenarioLineOfSightToNpc('colosseum', ...f.playerTile, n.x, n.y, scenarioNpcSize(n.kind)),
    );
    if (!inSight && nearPillar(f.playerTile)) return t;
  }
  return null;
}

function findPostKillCoverTick(plan: ColosseumSolvePlan, floorTick: number): number | null {
  for (let t = floorTick + 1; t < plan.frames.length - 10; t++) {
    if (!plan.frames[t]?.events.some((e) => e.kind === 'kill')) continue;
    for (let k = t + 1; k <= Math.min(t + 6, plan.frames.length - 5); k++) {
      const f = plan.frames[k];
      if (!f || f.npcs.length < 2) break;
      const inSight = f.npcs.some((n) =>
        hasScenarioLineOfSightToNpc('colosseum', ...f.playerTile, n.x, n.y, scenarioNpcSize(n.kind)),
      );
      if (!inSight && nearPillar(f.playerTile)) return k;
    }
  }
  return null;
}

function searchMidFightStack(
  baseScenario: CustomScenarioConfig,
  plan: ColosseumSolvePlan,
  phaseTick: number,
  range: number,
): readonly { readonly label: string; readonly phase: MidFightPhase; readonly waypoints: readonly SolverWaypoint[] }[] {
  const frame = plan.frames[phaseTick];
  if (!frame || frame.npcs.length < 2) return [];
  const sub: CustomScenarioConfig = {
    version: 1,
    arena: 'colosseum',
    waveNumber: baseScenario.waveNumber,
    playerTile: frame.playerTile,
    placements: frame.npcs.map((n, i) => ({
      id: `mid_${i}`,
      kind: n.kind,
      x: n.x,
      y: n.y,
      ...(n.manticoreMode ? { manticoreMode: n.manticoreMode } : {}),
    })),
    manticoreFirstStyle: baseScenario.manticoreFirstStyle,
    redFlag: baseScenario.redFlag,
    modifiers: baseScenario.modifiers,
  };
  const horizon = 27;
  const base = PILLAR_STACK_AWAKE_TICK;
  const home = sub.playerTile;
  const hold = simulateRoute(sub, { id: 'hold', name: 'Hold', waypoints: [] }, horizon, range);
  const candidates: ColosseumSolvePlan[] = [];
  const seen = new Set<string>();
  const test = (name: string, wps: SolverWaypoint[]) => {
    if (wps.some((w) => w.tickOffset >= horizon - 2 || !isScenarioTileWalkable('colosseum', ...w.tile))) return;
    const key = wps.map((w) => `${w.tickOffset}:${w.tile.join(',')}`).join('/');
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(
      describeStack(simulateRoute(sub, { id: `m_${seen.size}`, name, waypoints: wps }, horizon, range), hold),
    );
  };

  for (const pillar of COLOSSEUM_PILLARS) {
    const origin = [pillar.x, pillar.y] as const;
    for (const along of [0, 1] as const) {
      const across = along === 0 ? 1 : 0;
      const low = origin[along];
      const high = low + pillar.size - 1;
      const face = home[across] < origin[across] ? origin[across] - 1 : origin[across] + pillar.size;
      const outward = face < origin[across] ? -1 : 1;
      if (Math.abs(home[across] - face) > 2 || home[along] < low - 1 || home[along] > high + 1) continue;
      const tile = (row: number, offset: number): SolverTile =>
        along === 0 ? [row, face + offset * outward] : [face + offset * outward, row];
      for (const sign of [-1, 1]) {
        const edge = sign < 0 ? low : high;
        const corner = tile(edge, 0);
        // 1) Wide out-range destacks & corner tucks (starting after spawn lockout)
        for (const width of [4, 5, 6, 7]) {
          for (const depth of [2, 3]) {
            const dest = tile(edge + sign * depth, width);
            const travel = Math.max(
              1,
              Math.ceil(Math.max(Math.abs(dest[0] - home[0]), Math.abs(dest[1] - home[1])) / 2),
            );
            for (const wait of [1, 2]) test('Destack', [moveAt(base, dest), moveAt(base + travel + wait, corner)]);
          }
        }
        // 2) Corner step-outs, pulls & tucks
        for (const step of [1, 2, 3]) {
          const out = tile(edge + sign * step, 0);
          const travel = Math.max(1, Math.ceil(Math.max(Math.abs(out[0] - home[0]), Math.abs(out[1] - home[1])) / 2));
          test('Step out', [moveAt(base, out)]);
          test('Pull', [moveAt(base, out), moveAt(base + travel + 1, corner)]);
          test('Pull', [moveAt(base, out), moveAt(base + travel + 1, home)]);
        }
        // 3) Diagonal Z-steps & Manticore pre-charge peeks
        for (const width of [0, 1]) {
          const peek = tile(edge + sign, width);
          for (const wait of [1, 2, 3, 4, 6, 8, 10]) {
            test('Z step', [moveAt(base, peek), moveAt(base + 1, home), moveAt(base + 1 + wait, tile(edge + sign, 0))]);
          }
        }
      }
    }
  }

  const clean = candidates
    .filter((p) => p.clashCount === 0 && p.hazardCount === 0 && p.reachable.length > 0)
    .sort(
      (a, b) =>
        Number(!a.isolated) - Number(!b.isolated) ||
        a.endTargets.length - b.endTargets.length ||
        a.switchCount - b.switchCount ||
        effort(a, b),
    );
  const picked: ColosseumSolvePlan[] = [];
  for (const c of clean) {
    if (picked.some((p) => p.name === c.name && p.isolated?.kind === c.isolated?.kind)) continue;
    picked.push(c);
    if (picked.length >= 3) break;
  }
  return picked.map((p) => {
    const shifted = p.waypoints.map((w) => moveAt(phaseTick + Math.max(0, w.tickOffset - base), w.tile));
    return {
      label: p.name,
      waypoints: shifted,
      phase: {
        startTick: phaseTick,
        waypoints: shifted,
        ...(p.pull ? { holdUntil: phaseTick + Math.max(0, p.pull.alignedAt - base) } : {}),
      },
    };
  });
}

function alongFace([x, y]: SolverTile) {
  return COLOSSEUM_PILLARS.some(
    (p) =>
      ((x === p.x - 1 || x === p.x + p.size) && y >= p.y && y < p.y + p.size) ||
      ((y === p.y - 1 || y === p.y + p.size) && x >= p.x && x < p.x + p.size),
  );
}
