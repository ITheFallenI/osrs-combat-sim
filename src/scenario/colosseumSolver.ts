import { ARTILLERY_TARGET_TICKS, JAVELIN_ATTACKS_PER_ARTILLERY } from '../npcs/colosseum/javelinColossus';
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
  const { colosseumPracticeSeed: _legacySeed, ...setup } = scenario;
  // A warband-only exercise still needs its attackers.
  return { ...setup, placements: placements.length ? placements : scenario.placements };
}

function predictableMovement(plan: ColosseumSolvePlan) {
  return plan.randomMovementTick === undefined;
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

// The encounter owns initial NPC readiness. A route can start on the first manual input tick.
function directRoutes(start: SolverTile): SolverRoute[] {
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
          waypoints: [moveAt(0, tile)],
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
function* branches(plan: ColosseumSolvePlan, depth: number): Generator<SolverRoute> {
  const last = plan.waypoints.at(-1);
  const dest = last?.tile ?? plan.frames[0]!.playerTile;
  const arrival = plan.frames.find(
    (f) => f.tickOffset >= (last?.tickOffset ?? 0) && f.playerTile[0] === dest[0] && f.playerTile[1] === dest[1],
  );
  if (!arrival) return;
  const first = arrival.tickOffset + 1;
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

// Start at one end of a pillar face and click across the far corner.
// Running the full length of the first face gives the stack time to align.
// Starting midway along it can let the front NPC out.
function* fullLRoutes(home: SolverTile): Generator<SolverRoute> {
  const pillar = pillarAt(home);
  if (!pillar) return;
  const origin = [pillar.x, pillar.y] as const;
  for (const along of [0, 1] as const) {
    const across = along === 0 ? 1 : 0;
    const low = origin[along];
    const high = low + pillar.size - 1;
    const inward = home[across] < origin[across] ? 1 : -1;
    const face = inward > 0 ? origin[across] - 1 : origin[across] + pillar.size;
    if (Math.abs(home[across] - face) > 1 || home[along] < low - 1 || home[along] > high + 1) continue;
    const tile = (a: number, b: number): SolverTile => (along === 0 ? [a, b] : [b, a]);
    for (const direction of [-1, 1]) {
      const start = tile(direction > 0 ? low : high, face);
      const end = direction > 0 ? high + 1 : low - 1;
      const corner = tile(end, face + inward * pillar.size);
      const bait = tile(end + direction, face + inward * pillar.size);
      if (!isScenarioTileWalkable('colosseum', ...start) || !isScenarioTileWalkable('colosseum', ...corner)) continue;
      const travel = Math.ceil(Math.max(Math.abs(home[0] - start[0]), Math.abs(home[1] - start[1])) / 2);
      const setup = travel ? [moveAt(0, start)] : [];
      for (const wait of [0, 1, 2]) {
        const tick = travel + wait;
        yield {
          id: `full_l_${start.join('_')}_${corner.join('_')}_${tick}`,
          name: 'Full L',
          fullL: { corner, bait },
          waypoints: [...setup, moveAt(tick, corner)],
        };
      }
    }
  }
}

// A drill has no fighter to react to specials. Use the observed casts to
// schedule the same two clicks, then replay the whole drill to verify them.
// Full fights use the real casts and shadows, including after any early kill.
function fullLDrill(scenario: CustomScenarioConfig, plan: ColosseumSolvePlan, range: number) {
  const target = plan.isolated;
  if (!plan.fullL || target?.kind !== 'javelinColossus') return plan;
  const { corner, bait } = plan.fullL;
  if (!isScenarioTileWalkable('colosseum', ...bait)) return plan;
  const waypoints = [...plan.waypoints];
  for (const frame of plan.frames) {
    if (!frame.events.some((e) => e.kind === 'artillery' && e.actorId === target.id)) continue;
    const out = frame.tickOffset + 1;
    const back = out + ARTILLERY_TARGET_TICKS;
    // Avoid scoring a partial dodge as easier just because the return
    // click falls one tick outside the drill.
    if (back >= plan.frames.length) return;
    waypoints.push({ ...moveAt(out, bait), note: `Bait artillery at (${bait.join(', ')})` });
    waypoints.push({ ...moveAt(back, corner), note: `Return to (${corner.join(', ')})` });
  }
  if (waypoints.length === plan.waypoints.length) return plan;
  return simulateRoute(
    scenario,
    { id: plan.id, name: 'Full L · Bait artillery', waypoints, fullL: plan.fullL },
    plan.frames.length,
    range,
  );
}

// These are candidate player inputs. Creature motion, collisions and launch ticks always
// come from the encounter. Use both edges of each footprint so an obstructing neighbour
// can supply the row/column just beyond the target's south-west tile.
function* stackRoutes(scenario: CustomScenarioConfig, horizon: number): Generator<SolverRoute> {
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
        // Try flush and wide step-outs with immediate and delayed tucks.
        for (const row of rows) {
          for (const width of [0, 2, 4]) {
            const out = tile(row, width);
            const travel = Math.max(1, Math.ceil(Math.max(Math.abs(out[0] - home[0]), Math.abs(out[1] - home[1])) / 2));
            yield* attempt('Step out', moveAt(0, out));
            for (const start of [0, 1, 3]) {
              for (const wait of [0, 2]) {
                yield* attempt('Step out and return', moveAt(start, out), moveAt(start + travel + wait, home));
              }
            }
            if (cornerDiffers) {
              for (const wait of [0, 2]) {
                yield* attempt('Step out and tuck', moveAt(0, out), moveAt(travel + wait, corner));
              }
            }
          }
        }
        // Stagger first sight with a corner step, a lateral drag along the face or
        // a Z (show, hide, re-peek). Also try carrying the peek into a pillar rotation.
        for (const width of [0, 1, 2]) {
          const peek = tile(edge + sign, width);
          const travel = Math.max(1, Math.ceil(Math.max(Math.abs(peek[0] - home[0]), Math.abs(peek[1] - home[1])) / 2));
          const deep = tile(edge + sign * 3, 0);
          yield* attempt('Corner step', moveAt(0, corner), moveAt(1, peek), moveAt(2, deep));

          for (const delay of [1, 2, 3, 4, 5]) {
            yield* attempt('Z step', moveAt(0, peek), moveAt(1, corner), moveAt(1 + delay, deep));
            yield* attempt('Z step', moveAt(0, deep), moveAt(2, home), moveAt(2 + delay, peek));
            // Starting on the opposite corner can put the first sightline
            // two turns away. A one-tick return would cancel the peek.
            if (travel > 1)
              yield* attempt('Diagonal Z step', moveAt(0, peek), moveAt(travel, home), moveAt(travel + delay, peek));
          }
          for (const other of COLOSSEUM_PILLARS) {
            if (other === pillar) continue;
            // Stagger the first sighting, then run to either end of the
            // next pillar's far face. Include time to reach a wider peek.
            const next = [other.x, other.y] as const;
            if (occupied && next[across] === origin[across] && Math.sign(next[along] - origin[along]) === sign) {
              const far = next[along] + (sign > 0 ? other.size : -1);
              for (const side of [next[across], next[across] + other.size - 1]) {
                const end: SolverTile = along === 0 ? [far, side] : [side, far];
                for (const leave of [1, 2, 3]) {
                  yield* attempt(`Rotate ${other.key.toUpperCase()}`, moveAt(0, peek), moveAt(leave, end));
                }
                for (const wait of [1, 2]) {
                  yield* attempt(
                    `Tuck and rotate ${other.key.toUpperCase()}`,
                    moveAt(0, peek),
                    moveAt(travel, corner),
                    moveAt(travel + wait, end),
                  );
                }
              }
            }
            const dest: SolverTile = [other.x - 1, other.y + other.size - 1];
            yield* attempt(
              `Peek and rotate ${other.key.toUpperCase()}`,
              moveAt(0, peek),
              moveAt(1, corner),
              moveAt(2, dest),
            );
          }
        }
        // A diagonal exposure followed by a return to the centre can start
        // only the rear attacker's cooldown. Re-open the flush or wide lane
        // before that cooldown ends, without forcing the first peek through a corner.

        for (const width of [0, 1, 2]) {
          const out = tile(edge + sign, width);
          for (const wait of [1, 2, 3, 4]) {
            for (const offset of [0, 1]) {
              yield* attempt(
                'Diagonal Z step',
                moveAt(0, out),
                moveAt(1, home),
                moveAt(1 + wait, tile(edge + sign, offset)),
              );
            }
          }
        }
        for (const width of [1, 2, 4, 6]) {
          const back = tile(edge, width);
          yield* attempt('Drag along face', moveAt(0, back));
          yield* attempt('Drag and tuck', moveAt(0, back), moveAt(4, home));
          yield* attempt('Wide step', moveAt(0, back), moveAt(3, tile(edge + sign * 2, width)));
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
              yield* attempt('Destack', moveAt(0, dest), moveAt(directTravel + wait, corner));
              yield* attempt(
                'Destack',
                moveAt(0, back),
                moveAt(backTravel, dest),
                moveAt(backTravel + Math.ceil(depth / 2) + wait, corner),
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
              yield* attempt('Pre-charge peek', moveAt(0, peek), moveAt(1, home), moveAt(1 + delay, peek));
              if (cornerDiffers) {
                yield* attempt('Pre-charge peek', moveAt(0, peek), moveAt(1, corner), moveAt(1 + delay, peek));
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
            yield* attempt('5-tile step-out', moveAt(0, back), moveAt(backTravel, stepOut));
            for (const wait of [2, 3, 4]) {
              yield* attempt(
                '5-tile Z step',
                moveAt(0, back),
                moveAt(backTravel, stepOut),
                moveAt(backTravel + 1, back),
                moveAt(backTravel + 1 + wait, stepOut),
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
  if (plan.fullL) return npc ? { ...plan, name: `Full L · Isolate ${solverNpcLabels[npc.kind]}` } : plan;
  const home = pillarAt(plan.start.playerTile);
  const destination = pillarAt(plan.frames.at(-1)!.playerTile);
  if (home && destination && home !== destination) {
    return {
      ...plan,
      name: `Rotate ${destination.key.toUpperCase()}${npc ? ` · Isolate ${solverNpcLabels[npc.kind]}` : ''}`,
      ...(npc ? { waitForTarget: { actorId: npc.id, until: plan.frames.length } } : {}),
    };
  }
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
  const ranked = stack && predictableMovement(hold) ? plans.map((p) => describeStack(p, hold)) : plans;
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
  const easiest = pool.reduce((a, b) =>
    (risk(a, b) || inputEffort(a) - inputEffort(b) || effort(a, b) || safest(a, b)) <= 0 ? a : b,
  );
  const options = [best];
  function add(p?: ColosseumSolvePlan) {
    if (p && !options.some((o) => o.id === p.id)) options.push(p);
  }
  add(easiest);
  if (stack) {
    ranked.sort(safest);
    // Keep a local trap in the full-room comparison even when a long
    // rotation shows fewer attacks during the fixed opening window.
    add(pool.find((p) => p.fullL && !p.clashCount && !p.hazardCount));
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
    // Preserve a route to each other pillar and two different ways of
    // exposing only a ranger and mage. A quick peek can leave one tick
    // between their attacks, while a tuck can buy a wider prayer window.
    const home = pillarAt(hold.start.playerTile);
    if (home)
      for (const pillar of COLOSSEUM_PILLARS) {
        if (pillar !== home) add(pool.find((p) => pillarAt(p.frames.at(-1)!.playerTile) === pillar));
      }
    const sides = pool.filter(
      (p) =>
        !p.clashCount &&
        p.reachable.some((n) => n.kind === 'shockwaveColossus') &&
        p.reachable.some((n) => n.kind === 'javelinColossus') &&
        p.endTargets.every((n) => n.kind === 'shockwaveColossus' || n.kind === 'javelinColossus') &&
        !p.frames.some((f) => f.events.some((e) => e.kind === 'attack' && e.orbIndex)),
    );
    add(sides.find((p) => p.waypoints.length === 1));
    // A late artillery hit in a stationary drill is dodged by the full fighter.
    add(
      sides.sort(
        (a, b) =>
          a.consecutiveSwitches - b.consecutiveSwitches ||
          a.playerPath.length - b.playerPath.length ||
          a.hazardCount - b.hazardCount ||
          effort(a, b),
      )[0],
    );
    for (const p of pool) {
      if (p.isolated && !options.some((o) => o.isolated?.kind === p.isolated!.kind)) add(p);
    }
    for (const p of pool) {
      if (p.pull && !options.some((o) => o.pull && o.isolated?.kind === p.isolated?.kind)) add(p);
    }
    add(ranked.find((p) => p.waypoints.length && !p.clashCount && !p.endTargets.length && p.playerPath.length > 5));
    if (predictableMovement(hold)) add(hold);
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
    colosseumStart: 'active',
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
  purpose: 'drill' | 'opening' = 'drill',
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
    const key = routeKey(route);
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  }

  let batch = directRoutes(scenario.playerTile);
  let baseline: ColosseumSolvePlan | undefined;
  for (let depth = 0; depth <= 2; depth++) {
    const level: ColosseumSolvePlan[] = [];
    for (const route of batch) {
      if (duplicate(route)) continue;
      const plan = simulateRoute(scenario, route, horizonTicks, range);
      if (plan.id === 'nw_a' && predictableMovement(plan)) baseline = plan;
      plans.push(plan);
      level.push(plan);
      yield plans.length;
    }
    if (depth === 2 || !level.length) break;
    const beam = distinct(level.filter(predictableMovement).sort(comparePlans), 4);
    if (depth === 0 && baseline && !beam.includes(baseline)) beam.push(baseline);
    batch = beam.flatMap((plan) => [...branches(plan, depth + 1)]);
  }
  const hold = plans.find((p) => p.id === 'hold')!;
  let hasStackRoutes = false;
  for (const route of stackRoutes(scenario, horizonTicks)) {
    if (duplicate(route)) continue;
    hasStackRoutes = true;
    plans.push(simulateRoute(scenario, route, horizonTicks, range));
    yield plans.length;
  }
  if (!hasStackRoutes && !plans.some((p) => predictableMovement(p) && !p.clashCount && !p.hazardCount)) {
    for (const route of openingDetours(scenario.playerTile, plans)) {
      if (duplicate(route)) continue;
      plans.push(simulateRoute(scenario, route, horizonTicks, range));
      yield plans.length;
    }
  }
  // If a direct reveal never gives a usable shot, cut back across the face
  // from a wide diagonal. Test both corners before committing to a rotation.
  const cleanShot = (p: ColosseumSolvePlan) =>
    predictableMovement(p) && !p.clashCount && !p.hazardCount && p.reachable.length;
  if (hasStackRoutes && !plans.some(cleanShot)) {
    const [x, y] = scenario.playerTile;
    const ends: SolverTile[] = [
      [x - 2, y],
      [x + 2, y],
      [x, y - 2],
      [x, y + 2],
      ...directRoutes(scenario.playerTile).flatMap((r) => r.waypoints.map((w) => w.tile)),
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
              waypoints: [moveAt(0, out), moveAt(delay, tile)],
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
  const threatened = plans.filter((p) => predictableMovement(p) && (p.hazardCount || p.clashCount)).sort(comparePlans);
  const clean = plans.some(cleanShot);
  const refine = clean ? threatened.filter((p) => p.hazardCount) : threatened;
  for (const plan of distinct(refine, clean ? 4 : 10)) {
    const hit = plan.frames.find((f) => f.hazards.length || (!clean && f.isClash))!;
    if (hit.tickOffset < 2) continue;
    for (const lead of clean ? [1] : [1, 3]) {
      const tick = hit.tickOffset - lead;
      if (tick < 1) continue;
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
  // A single L click and separate clicks on both legs can follow exactly
  // the same tiles. Replace those duplicates with the verified turn, so
  // ending a drill just before impact can't make skipping the bait cheaper.
  // Keep the tick of every step so different alignment timings stay distinct.
  const trace = (p: ColosseumSolvePlan) => p.frames.map((f) => f.playerTile.join(',')).join('/');
  const turns = new Map<string, ColosseumSolvePlan>();
  let tested = plans.length;
  if (scenario.placements.length > 1) {
    for (const route of fullLRoutes(scenario.playerTile)) {
      if (route.waypoints.at(-1)!.tickOffset + 2 >= horizonTicks) continue;
      const plan = simulateRoute(scenario, route, horizonTicks, range);
      yield ++tested;
      if (!plan.isolated || plan.activeNpcCount !== 1 || !predictableMovement(plan)) continue;
      const candidate = purpose === 'drill' ? fullLDrill(scenario, plan, range) : plan;
      if (!candidate || !predictableMovement(candidate)) continue;
      if (candidate !== plan) yield ++tested;
      hasStackRoutes = true;
      turns.set(trace(plan), candidate);
    }
  }
  const stable = plans.filter((p) => predictableMovement(p) && (!turns.size || !p.isolated || !turns.has(trace(p))));
  stable.push(...turns.values());
  if (baseline && turns.size) baseline = turns.get(trace(baseline)) ?? baseline;
  if (!stable.length) return { ...empty, tested };
  const { solutions, easiest } = recommendations(stable, hasStackRoutes, hold);
  if (
    baseline &&
    (!hasStackRoutes || scenario.playerTile[0] !== 23 || scenario.playerTile[1] !== 43) &&
    !solutions.includes(baseline)
  )
    solutions.push(baseline);
  return { scenario, horizonTicks, range, solutions, easiest, tested };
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

// A Manticore that happened to match another attacker's style in the replay
// may clash in practice. Count every conflict once, including a hit that
// rolled zero. One conflicted tick can also leave several hits unprotected.
function protectionRisk(plan: ColosseumSolvePlan) {
  return Math.max(plan.fight!.offPrayer, plan.clashCount) + plan.hazardCount;
}

function protectedClear(plan: ColosseumSolvePlan) {
  return plan.fight?.outcome === 'clear' && protectionRisk(plan) === 0;
}

function fightRisk(a: ColosseumSolvePlan, b: ColosseumSolvePlan) {
  const x = a.fight!,
    y = b.fight!;
  const clearX = x.outcome === 'clear',
    clearY = y.outcome === 'clear';
  return (
    Number(clearY) - Number(clearX) ||
    (!clearX ? y.kills - x.kills || Number(x.outcome === 'died') - Number(y.outcome === 'died') : 0) ||
    protectionRisk(a) - protectionRisk(b) ||
    x.offPrayer - y.offPrayer ||
    a.clashCount - a.possibleClashes - (b.clashCount - b.possibleClashes) ||
    x.damage - y.damage ||
    a.possibleClashes - b.possibleClashes
  );
}

// Prefer easier stacks to fight: fewer simultaneous styles, less active multi-style
// juggling, fewer rapid clicks, and fewer total inputs.
function inputEffort(p: ColosseumSolvePlan) {
  // In a fight a dodge, prayer and re-click in a burst is harder than spaced
  // inputs even when the two protection switches are several ticks apart.
  return p.consecutiveSwitches * 4 + p.tightInputs * (p.fight ? 3 : 1) + p.inputs;
}

function fightEffortPoints(p: ColosseumSolvePlan) {
  const policy = p.fight!.policy;
  // Prefer reacting to the kill over an extra timed detour for a marginal
  // reduction in inputs. A manual player's kill ticks can vary.
  const detours = (policy.phases?.length ?? 0) + (policy.adjustments?.length ?? 0);
  return p.maxStyles * 12 + p.juggleAttacks * 2 + inputEffort(p) + detours * 2;
}

function fightEffort(a: ColosseumSolvePlan, b: ColosseumSolvePlan) {
  return (
    a.maxStyles - b.maxStyles ||
    fightEffortPoints(a) - fightEffortPoints(b) ||
    a.juggleAttacks - b.juggleAttacks ||
    a.switchCount - b.switchCount ||
    effort(a, b)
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
    if (p.hazardCount > best.hazardCount || p.possibleClashes > best.possibleClashes) continue;
    if (f.offPrayer <= easiest.fight.offPrayer && f.damage <= easiest.fight.damage) continue;
    if (f.offPrayer > best.fight.offPrayer + 2) continue;
    if (planMinHP(p) < 40) continue;
    const pts = fightEffortPoints(p);
    if (basePoints - pts < 20) continue;
    const riskPenalty =
      Math.max(0, f.offPrayer - easiest.fight.offPrayer) * 28 + Math.max(0, f.damage - easiest.fight.damage) * 0.5;
    const total = pts + riskPenalty;
    if (total < chosenScore) {
      chosenScore = total;
      chosen = p;
    }
  }
  return chosen;
}

function routeKey(route: SolverRoute) {
  return route.waypoints.map((w) => [w.tickOffset, ...w.tile].join(',')).join('/');
}

// Continue out from the L to either end of the next pillar's far face.
// Let pathing and the follow-up fight decide whether the front NPC stays pinned.
function* rotationTiles(
  { corner, bait }: NonNullable<SolverRoute['fullL']>,
  includeOtherPillars = false,
): Generator<{ tile: SolverTile; pillar: string }> {
  const home = pillarAt(corner);
  if (!home) return;
  const dx = bait[0] - corner[0];
  const dy = bait[1] - corner[1];
  const next = COLOSSEUM_PILLARS.find((p) => Math.sign(p.x - home.x) === dx && Math.sign(p.y - home.y) === dy);
  const yieldWalkable = function* (pillar: (typeof COLOSSEUM_PILLARS)[number], tile: SolverTile) {
    if (isScenarioTileWalkable('colosseum', ...tile)) yield { tile, pillar: pillar.key.toUpperCase() };
  };
  if (next) {
    for (const end of [0, next.size - 1]) {
      yield* yieldWalkable(next, [
        next.x + (dx === 0 ? end : dx > 0 ? next.size : -1),
        next.y + (dy === 0 ? end : dy > 0 ? next.size : -1),
      ]);
    }
  }
  if (!includeOtherPillars) return;
  for (const pillar of COLOSSEUM_PILLARS) {
    if (pillar === home || pillar === next) continue;
    const sx = Math.sign(home.x - pillar.x);
    const sy = Math.sign(home.y - pillar.y);
    if (pillar.x === home.x) {
      const farY = sy > 0 ? pillar.y - 1 : pillar.y + pillar.size;
      for (const end of [0, pillar.size - 1]) yield* yieldWalkable(pillar, [pillar.x + end, farY]);
    } else if (pillar.y === home.y) {
      const farX = sx > 0 ? pillar.x - 1 : pillar.x + pillar.size;
      for (const end of [0, pillar.size - 1]) yield* yieldWalkable(pillar, [farX, pillar.y + end]);
    } else {
      const farY = sy > 0 ? pillar.y - 1 : pillar.y + pillar.size;
      const farX = sx > 0 ? pillar.x : pillar.x + pillar.size - 1;
      const nearX = sx > 0 ? pillar.x + pillar.size - 1 : pillar.x;
      yield* yieldWalkable(pillar, [farX, farY]);
      yield* yieldWalkable(pillar, [pillar.x + 1, farY]);
      yield* yieldWalkable(pillar, [nearX, farY]);
    }
  }
}

function* withDepartureLeeway(options: readonly MidFightPhase[]): Generator<MidFightPhase> {
  // Avoid a route whose initial separation requires a tick-perfect departure.
  const depart = (p: MidFightPhase) => p.waypoints.at(-1)!.tickOffset;
  for (const option of options) {
    if (options.some((p) => Math.abs(depart(p) - depart(option)) === 1)) yield option;
  }
}

function* javelinRotations(
  scenario: CustomScenarioConfig,
  opening: ColosseumSolvePlan,
  range: number,
): Generator<MidFightPhase> {
  if (!opening.fullL || opening.isolated?.kind !== 'javelinColossus') return;
  const { id } = opening.isolated;
  const cast = opening.frames.find((f) => f.events.some((e) => e.kind === 'artillery' && e.actorId === id));
  if (!cast) return;
  const throws = opening.frames
    .slice(0, cast.tickOffset)
    .filter((f) => f.events.some((e) => e.kind === 'attack' && e.actorId === id));
  if (throws.length !== JAVELIN_ATTACKS_PER_ARTILLERY - 1) return;
  const last = throws.at(-1)!.tickOffset;
  for (const { tile, pillar } of rotationTiles(opening.fullL)) {
    const options: MidFightPhase[] = [];
    for (let startTick = last + 1; startTick < cast.tickOffset; startTick++) {
      const move = moveAt(startTick, tile);
      const preview = simulateRoute(
        scenario,
        { id: opening.id, name: opening.name, waypoints: [...opening.waypoints, move] },
        startTick + 28,
        range,
      );
      if (
        preview.isolated?.id !== id ||
        !predictableMovement(preview) ||
        preview.clashCount ||
        preview.hazardCount ||
        preview.consecutiveSwitches
      )
        continue;
      const returning = preview.frames.find(
        (f) => f.tickOffset > cast.tickOffset && f.events.some((e) => e.kind === 'attack' && e.actorId === id),
      );
      if (!returning) continue;
      // Clicking too early chases the ranger back around the pillar.
      options.push({
        startTick,
        waypoints: [move],
        holdUntil: returning.tickOffset + 1,
        cue: `Rotate ${pillar} after ${throws.length} throws`,
      });
    }
    yield* withDepartureLeeway(options);
  }
  const preCast = opening.waypoints.filter((w) => w.tickOffset < cast.tickOffset);
  const { corner, bait } = opening.fullL;
  const home = pillarAt(corner);
  const altBait: SolverTile | undefined = home
    ? bait[0] === corner[0]
      ? [corner[0] <= home.x ? corner[0] - 1 : corner[0] + 1, corner[1]]
      : bait[1] === corner[1]
        ? [corner[0], corner[1] <= home.y ? corner[1] - 1 : corner[1] + 1]
        : undefined
    : undefined;
  const baits: SolverTile[] = [
    bait,
    ...(altBait && (altBait[0] !== bait[0] || altBait[1] !== bait[1]) && isScenarioTileWalkable('colosseum', ...altBait)
      ? [altBait]
      : []),
  ];
  const windows: readonly {
    readonly ticks: readonly number[];
    readonly moves: (t: number, tile: SolverTile) => readonly SolverWaypoint[];
  }[] = [
    { ticks: [cast.tickOffset, cast.tickOffset + 1], moves: (t, tile) => [moveAt(t, tile)] },
    ...baits.map((step) => ({
      ticks: [cast.tickOffset + 2, cast.tickOffset + 3] as const,
      moves: (t: number, tile: SolverTile) => [moveAt(cast.tickOffset + 1, step), moveAt(t, tile)],
    })),
  ];
  for (const { tile, pillar } of rotationTiles(opening.fullL, true)) {
    for (const window of windows) {
      const options: MidFightPhase[] = [];
      for (const t of window.ticks) {
        const wps = window.moves(t, tile);
        const startTick = wps[0]!.tickOffset;
        const preview = simulateRoute(
          scenario,
          { id: opening.id, name: opening.name, waypoints: [...preCast, ...wps] },
          t + 32,
          range,
        );
        if (!predictableMovement(preview) || preview.clashCount || preview.hazardCount) continue;
        const arrive = preview.frames.find(
          (f) => f.tickOffset >= t && f.playerTile[0] === tile[0] && f.playerTile[1] === tile[1],
        );
        if (!arrive) continue;
        const postAttack = preview.frames.find(
          (f) => f.tickOffset > arrive.tickOffset && f.events.some((e) => e.kind === 'attack'),
        );
        const settled = preview.frames.find(
          (f, idx) =>
            idx >= arrive.tickOffset + 2 &&
            preview.frames[idx - 1]!.npcs.length === f.npcs.length &&
            preview.frames[idx - 1]!.npcs.every(
              (n, i) => n.id === f.npcs[i]?.id && n.x === f.npcs[i]?.x && n.y === f.npcs[i]?.y,
            ),
        );
        const holdUntil = postAttack?.tickOffset ?? settled?.tickOffset;
        if (holdUntil === undefined) continue;
        options.push({
          startTick,
          waypoints: wps,
          holdUntil,
          cue: `Rotate ${pillar} after spear`,
        });
      }
      yield* withDepartureLeeway(options);
    }
  }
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
    // Recheck the entire protected fight, including dodges, late arrivals and
    // any added post-kill routes. A clean opening alone cannot guarantee this.
    if (!predictableMovement(plan)) return null;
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
  const opener = early ? yield* searchColosseum(scenario, 28, true, range, 'opening') : undefined;
  let tested = opener?.tested ?? 0;
  const routes: SolverRoute[] = [];
  const warband = hasWarband(scenario);
  const seen = new Set<string>();
  const add = (route: SolverRoute) => {
    const key = routeKey(route);
    if (seen.has(key)) return;
    seen.add(key);
    routes.push({
      id: route.id,
      name: route.name,
      waypoints: route.waypoints,
      fullL: route.fullL,
      pull: route.pull,
      waitForTarget: route.waitForTarget,
    });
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
    // Try the centre as well as the ends of the outside face. Where the
    // start lines up with that face, an outward stride can separate the
    // first launches before the player starts kiting the warband.
    const [x, y] = scenario.playerTile;
    for (const pillar of COLOSSEUM_PILLARS) {
      const west = pillar.key === 'nw' || pillar.key === 'sw';
      const face = west ? pillar.x - 1 : pillar.x + pillar.size;
      const name = pillar.key.toUpperCase();
      const centre: SolverTile = [face, pillar.y + 1];
      add({ id: `${pillar.key}_centre`, name: `${name} (${centre.join(',')})`, waypoints: [moveAt(0, centre)] });
      if (!warband || Math.abs(face - x) > 2) continue;
      const north = pillar.y > y;
      const stride: SolverTile = [x + (west ? -2 : 2), y + (north ? 2 : -2)];
      if (!isScenarioTileWalkable('colosseum', ...stride)) continue;
      const far: SolverTile = [face, north ? pillar.y + pillar.size - 1 : pillar.y];
      add({ id: `${pillar.key}_wide`, name: `Wide approach ${name}`, waypoints: [moveAt(0, stride), moveAt(1, far)] });
    }
  }
  const fights: ColosseumSolvePlan[] = [];
  const origins = new Map<string, SolverRoute>();

  const priorities: { focus: FightPolicy['focus']; label: string }[] = [
    { focus: 'threat', label: warband ? 'Walk, Berserker first' : 'Priority' },
    { focus: 'nearest', label: warband ? 'Walk, Seer first' : 'Nearest' },
  ];
  if (
    !warband &&
    scenario.placements.some((n) => n.kind === 'shockwaveColossus') &&
    scenario.placements.some((n) => n.kind === 'javelinColossus')
  ) {
    priorities.push({ focus: 'shockwave', label: 'Focus Shockwave' });
  }
  const bestFirst = (a: ColosseumSolvePlan, b: ColosseumSolvePlan) =>
    fightRisk(a, b) || a.frames.length - b.frames.length || fightEffort(a, b);
  const easiestFirst = (a: ColosseumSolvePlan, b: ColosseumSolvePlan) =>
    fightRisk(a, b) || fightEffort(a, b) || a.frames.length - b.frames.length;
  for (const route of routes) {
    const tryFight = (suffix: string, name: string, policy: FightPolicy) => {
      const plan = runFight(scenario, { ...route, id: `${route.id}_${suffix}`, name }, loader, policy, range);
      if (plan) {
        fights.push(plan);
        origins.set(plan.id, route);
      }
    };
    // Always Ctrl-click walk/kite during Fremennik Warband waves; standing still lets
    // all three warbanders surround the player and attack on consecutive ticks.
    for (const [index, { focus, label }] of priorities.entries()) {
      const policy: FightPolicy = { walk: warband, seerFirst: focus === 'nearest', focus };
      const name = `${route.id === 'hold' ? 'Engage from start' : route.name} / ${label}`;
      tryFight(String(index), name, policy);
      yield ++tested;
    }
    if (warband || !route.fullL) continue;
    const policy: FightPolicy = { walk: false, seerFirst: false, focus: 'threat', lightSwitches: true, paced: true };
    tryFight('paced', `${route.name} / Spaced clicks`, policy);
    yield ++tested;
    tryFight('light_shock', `${route.name} / Focus Shockwave / Light switches`, {
      walk: false,
      seerFirst: false,
      focus: 'shockwave',
      lightSwitches: true,
    });
    yield ++tested;
    const opening = opener?.solutions.find((p) => p.id === route.id);
    if (!opening) continue;
    const afterSpear = new Map<string, ColosseumSolvePlan>();
    for (const phase of javelinRotations(scenario, opening, range)) {
      const cue = phase.cue ?? '';
      if (!cue.endsWith('after spear')) {
        tryFight(`rotate_${tested}`, `Full L · ${cue}`, { ...policy, phases: [phase] });
        yield ++tested;
        continue;
      }
      const plan = runFight(
        scenario,
        { ...route, id: `${route.id}_rotate_${tested}`, name: `Full L · ${cue}` },
        loader,
        { ...policy, phases: [phase] },
        range,
      );
      if (plan) {
        const prev = afterSpear.get(cue);
        if (!prev || easiestFirst(plan, prev) < 0) afterSpear.set(cue, plan);
      }
      yield ++tested;
    }
    for (const plan of afterSpear.values()) {
      fights.push(plan);
      origins.set(plan.id, route);
    }
  }
  if (!fights.length) return { ...base, solutions: [], tested };
  fights.sort(bestFirst);
  // Compare lighter gear switches AND style-safe re-peeks on the strongest
  // and easiest-stack approaches so neither speed nor stack simplicity is missed.
  const refineSeeds = new Set([...fights.slice(0, 3), ...fights.slice().sort(easiestFirst).slice(0, 2)]);
  const alternateSwitches: ColosseumSolvePlan[] = [];
  // An earlier bow shot can finish the rear Javelin before another cast.
  // Compare that option even when the full gear swap ranked outside the top few.
  const trap = !warband && fights.find((p) => p.fullL && !p.fight!.policy.paced);
  if (trap && !refineSeeds.has(trap)) alternateSwitches.push(trap);
  // Ensure every distinct non-paced Full L focus option (e.g. Shockwave-first / Nearest) gets a
  // light-switch pass when Priority fails on a reinforcement step.
  if (!warband) {
    const trapByFocus = fights.find((p) => p.fullL && !p.fight!.policy.paced && p.fight!.policy.focus === 'shockwave');
    if (trapByFocus && !refineSeeds.has(trapByFocus) && !alternateSwitches.includes(trapByFocus)) {
      alternateSwitches.push(trapByFocus);
    }
  }
  // A path that only works for one orb order may become safe with a longer
  // walk or a different kill time. Keep one such candidate for repair.
  if (warband && !protectedClear(fights[0]!)) {
    const orbConflict = fights.find(
      (p) =>
        p.fight!.outcome === 'clear' &&
        p.fight!.offPrayer === 0 &&
        p.clashCount > 0 &&
        p.possibleClashes === p.clashCount,
    );
    if (orbConflict) refineSeeds.add(orbConflict);
    // A shorter switch changes when the archer dies. Try light gear on
    // other clean openings if all full switches clash later in the wave.
    for (const plan of fights) {
      if (refineSeeds.has(plan) || plan.fight!.outcome !== 'clear') continue;
      if (!plan.frames.some((f) => f.tickOffset < 28 && f.isClash)) alternateSwitches.push(plan);
    }
  }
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
  for (const seed of [...refineSeeds, ...alternateSwitches]) {
    if (seed.fight!.policy.paced) continue;
    const origin = origins.get(seed.id)!;
    for (const variant of refineVariants) {
      if (!refineSeeds.has(seed) && variant.suffix !== 'light') continue;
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
  const openingEnd = (origin: SolverRoute) => origin.pull?.alignedAt ?? origin.waypoints.at(-1)?.tickOffset ?? 0;
  const firstMidClash = (plan: ColosseumSolvePlan, origin: SolverRoute) =>
    plan.frames.find((f) => f.isClash && f.tickOffset > openingEnd(origin) + 2);

  const bestProtected = protectedClear(fights[0]!);
  const easiestSeedBeforeRepair = fights.reduce((a, b) => (easiestFirst(a, b) <= 0 ? a : b));
  const repairCandidates: ColosseumSolvePlan[] = [];
  const seenOrigins = new Set<string | undefined>();
  if (!bestProtected) {
    repairCandidates.push(fights[0]!);
    seenOrigins.add(origins.get(fights[0]!.id)?.id);
  }
  if (!bestProtected || easiestSeedBeforeRepair.juggleAttacks >= 12) {
    // Also rescue clean-opener fights (e.g. Pull Manticore, Destack, or a clean pillar
    // rotation that ran smoothly through early kills) before a hidden cover clash, so
    // Least effort also discovers chill 1v1 cleanups when Best solve juggles styles.
    const cleanOpeners = fights
      .map((f) => {
        if (repairCandidates.includes(f)) return null;
        const orig = origins.get(f.id);
        if (!orig) return null;
        const floor = openingEnd(orig);
        const firstClash = f.frames.find((fr) => fr.isClash);
        if (!firstClash || firstClash.tickOffset <= floor + 5) return null;
        if (!f.frames.some((fr) => fr.tickOffset < firstClash.tickOffset && fr.events.some((e) => e.kind === 'kill')))
          return null;
        if (bestProtected && findHiddenStackTick(f, firstClash.tickOffset, floor) === null) return null;
        return { plan: f, origin: orig, firstClashTick: firstClash.tickOffset };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => b.firstClashTick - a.firstClashTick || bestFirst(a.plan, b.plan));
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
      if (protectedClear(current)) break;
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
          if (improved && protectedClear(improved)) break;
        }
      }

      // Stage B: Targeted sidesteps and pillar tucks right before the clash tick.
      if (!bestProtected && (!improved || !protectedClear(improved))) {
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
            if (improved && protectedClear(improved)) break;
          }
          if (improved && protectedClear(improved)) break;
        }
      }
      if (!improved) break;
      current = improved;
    }
  }
  fights.sort(bestFirst);

  // Stage C (Easy-stack polish): if the easiest clean solve (or the cleanest Full L
  // trap route) still spends many ticks juggling mixed styles after a post-kill cover
  // moment, try splicing a Stage-2 destack/isolation so Least effort finds chill 1v1 cleanups too.
  const easiestSeed = fights.reduce((a, b) => (easiestFirst(a, b) <= 0 ? a : b));
  const bestFullLSeed = !warband
    ? fights.filter((p) => p.fullL && p.fight!.outcome === 'clear' && protectedClear(p)).sort(easiestFirst)[0]
    : undefined;
  const stageCSeeds = new Set<ColosseumSolvePlan>([easiestSeed, ...(bestFullLSeed ? [bestFullLSeed] : [])]);
  let ranStageC = false;
  for (const seed of stageCSeeds) {
    const seedOrigin = origins.get(seed.id);
    if (!seedOrigin || seed.fight!.outcome !== 'clear' || seed.juggleAttacks < (seed.fullL ? 4 : 12)) continue;
    const phaseTick =
      findPostKillCoverTick(seed, openingEnd(seedOrigin)) ??
      (seed.fullL ? findFirstMultiKillTransitionTick(seed, openingEnd(seedOrigin)) : null);
    if (phaseTick === null) continue;
    const solvedPhases = searchMidFightStack(scenario, seed, phaseTick, range);
    for (const phase of solvedPhases) {
      const policy: FightPolicy = {
        ...seed.fight!.policy,
        phases: [...(seed.fight!.policy.phases ?? []), phase.phase],
      };
      const candidate = runFight(
        scenario,
        { ...seedOrigin, id: `easy_stage_${tested}`, name: `${seed.name} / ${phase.label} T+${phaseTick}` },
        loader,
        policy,
        range,
      );
      if (candidate) {
        fights.push(candidate);
        origins.set(candidate.id, seedOrigin);
        ranStageC = true;
      }
      yield ++tested;
    }
  }
  if (ranStageC) fights.sort(bestFirst);

  const easiest = fights.reduce((a, b) => (easiestFirst(a, b) <= 0 ? a : b));
  const best = fights[0]!;
  const relaxed = pickRelaxedFight(fights, best, easiest);
  const solutions = [...new Set([best, easiest, ...(relaxed ? [relaxed] : []), ...fights])];
  return { ...base, solutions, easiest, ...(relaxed ? { relaxed } : {}), tested };
}

function pillarAt([x, y]: SolverTile) {
  return COLOSSEUM_PILLARS.find((p) => x >= p.x - 2 && x <= p.x + p.size + 1 && y >= p.y - 2 && y <= p.y + p.size + 1);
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

// Frames contain the POST-turn positions. The last kill can leave exactly
// one frame behind cover before the default policy walks out again.
function hiddenStack(frame: ColosseumSolvePlan['frames'][number]) {
  if (frame.npcs.length < 2) return false;
  return !frame.npcs.some((n) =>
    hasScenarioLineOfSightToNpc('colosseum', ...frame.playerTile, n.x, n.y, scenarioNpcSize(n.kind)),
  );
}

function findHiddenStackTick(plan: ColosseumSolvePlan, clashTick: number, floorTick: number): number | null {
  let start = floorTick + 1;
  for (let t = clashTick - 1; t > floorTick; t--) {
    if (plan.frames[t]?.events.some((e) => e.kind === 'kill')) {
      start = t;
      break;
    }
  }
  for (let t = start; t < clashTick; t++) {
    const f = plan.frames[t];
    if (f && hiddenStack(f)) return t + 1;
  }
  return null;
}

function findPostKillCoverTick(plan: ColosseumSolvePlan, floorTick: number): number | null {
  for (let t = floorTick + 1; t < plan.frames.length - 10; t++) {
    if (!plan.frames[t]?.events.some((e) => e.kind === 'kill')) continue;
    for (let k = t; k <= Math.min(t + 6, plan.frames.length - 5); k++) {
      const f = plan.frames[k];
      if (!f || f.npcs.length < 2) break;
      if (hiddenStack(f)) return k + 1;
    }
  }
  return null;
}

function findFirstMultiKillTransitionTick(plan: ColosseumSolvePlan, floorTick: number): number | null {
  for (let t = floorTick + 1; t < plan.frames.length - 10; t++) {
    if (!plan.frames[t]?.events.some((e) => e.kind === 'kill')) continue;
    for (let k = t; k <= Math.min(t + 3, plan.frames.length - 5); k++) {
      const f = plan.frames[k];
      if (!f || f.npcs.length < 2) break;
      if (f.hazards.length === 0) return k + 1;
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
  const frame = plan.frames[phaseTick - 1];
  if (!frame || frame.npcs.length < 2) return [];
  const sub: CustomScenarioConfig = {
    version: 1,
    arena: 'colosseum',
    waveNumber: baseScenario.waveNumber,
    colosseumStart: 'active',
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
  const home = sub.playerTile;
  const hold = simulateRoute(sub, { id: 'hold', name: 'Hold', waypoints: [] }, horizon, range);
  const candidates: ColosseumSolvePlan[] = [];
  for (const route of fullLRoutes(home)) {
    const plan = simulateRoute(sub, route, horizon, range);
    if (predictableMovement(plan) && plan.isolated && plan.activeNpcCount === 1)
      candidates.push(describeStack(plan, hold));
  }
  const seen = new Set<string>();
  const test = (name: string, wps: SolverWaypoint[]) => {
    if (wps.some((w) => w.tickOffset >= horizon - 2 || !isScenarioTileWalkable('colosseum', ...w.tile))) return;
    const key = wps.map((w) => `${w.tickOffset}:${w.tile.join(',')}`).join('/');
    if (seen.has(key)) return;
    seen.add(key);
    const candidate = simulateRoute(sub, { id: `m_${seen.size}`, name, waypoints: wps }, horizon, range);
    if (predictableMovement(candidate))
      candidates.push(predictableMovement(hold) ? describeStack(candidate, hold) : candidate);
  };

  for (const pillar of COLOSSEUM_PILLARS) {
    const origin = [pillar.x, pillar.y] as const;
    for (const along of [0, 1] as const) {
      const across = along === 0 ? 1 : 0;
      const low = origin[along];
      const high = low + pillar.size - 1;
      const face = home[across] < origin[across] ? origin[across] - 1 : origin[across] + pillar.size;
      const outward = face < origin[across] ? -1 : 1;
      if (Math.abs(home[across] - face) > 6 || home[along] < low - 1 || home[along] > high + 1) continue;
      const tile = (row: number, offset: number): SolverTile =>
        along === 0 ? [row, face + offset * outward] : [face + offset * outward, row];
      for (const sign of [-1, 1]) {
        const edge = sign < 0 ? low : high;
        const corner = tile(edge, 0);
        // 1) Wide out-range destacks & corner tucks
        for (const width of [4, 5, 6, 7]) {
          for (const depth of [2, 3]) {
            const dest = tile(edge + sign * depth, width);
            const travel = Math.max(
              1,
              Math.ceil(Math.max(Math.abs(dest[0] - home[0]), Math.abs(dest[1] - home[1])) / 2),
            );
            for (const wait of [1, 2]) test('Destack', [moveAt(0, dest), moveAt(travel + wait, corner)]);
          }
        }
        // 2) Corner step-outs, pulls & tucks
        for (const step of [1, 2, 3]) {
          const out = tile(edge + sign * step, 0);
          const travel = Math.max(1, Math.ceil(Math.max(Math.abs(out[0] - home[0]), Math.abs(out[1] - home[1])) / 2));
          test('Step out', [moveAt(0, out)]);
          test('Pull', [moveAt(0, out), moveAt(travel + 1, corner)]);
          test('Pull', [moveAt(0, out), moveAt(travel + 1, home)]);
        }
        // 3) Diagonal Z-steps & Manticore pre-charge peeks
        for (const width of [0, 1]) {
          const peek = tile(edge + sign, width);
          for (const wait of [1, 2, 3, 4, 6, 8, 10]) {
            test('Z step', [moveAt(0, peek), moveAt(1, home), moveAt(1 + wait, tile(edge + sign, 0))]);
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
    const shifted = p.waypoints.map((w) => moveAt(phaseTick + w.tickOffset, w.tile));
    return {
      label: p.name,
      waypoints: shifted,
      phase: {
        startTick: phaseTick,
        waypoints: shifted,
        fullL: p.fullL,
        ...(p.pull ? { holdUntil: phaseTick + p.pull.alignedAt } : {}),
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
