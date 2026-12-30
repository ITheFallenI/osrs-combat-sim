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
  isScenarioTileWalkable,
  parseCustomScenario,
  scenarioNpcSize,
  serializeCustomScenario,
} from './customScenario';

export type { ColosseumSolvePlan } from './colosseumSimulation';

export interface ColosseumSolveReport {
  readonly scenario: CustomScenarioConfig;
  readonly horizonTicks: number;
  readonly range: number;
  readonly tested: number;
  readonly easiest?: ColosseumSolvePlan;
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
        // Try flush and wide step-outs, an immediate tuck, and a delayed tuck. Include
        // both the opening tick and later starts so the stack has time to settle.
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
          }
        }
        // Stagger first sight with a corner step, a lateral drag along the face or
        // a Z (show, hide, re-peek). Also try carrying the peek into a pillar rotation.
        const corner = tile(edge, 0);
        for (const width of [0, 1, 2]) {
          const peek = tile(edge + sign, width);
          const deep = tile(edge + sign * 3, 0);
          yield* attempt('Corner step', moveAt(0, corner), moveAt(1, peek), moveAt(2, deep));
          for (const delay of [1, 2, 3, 4, 5]) {
            yield* attempt('Z step', moveAt(2, peek), moveAt(3, corner), moveAt(3 + delay, deep));
            yield* attempt('Z step', moveAt(2, deep), moveAt(4, home), moveAt(4 + delay, peek));
          }
          for (const other of COLOSSEUM_PILLARS) {
            if (other === pillar) continue;
            const dest: SolverTile = [other.x - 1, other.y + other.size - 1];
            yield* attempt(
              `Peek and rotate ${other.key.toUpperCase()}`,
              moveAt(2, peek),
              moveAt(3, corner),
              moveAt(4, dest),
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
                moveAt(2, out),
                moveAt(3, home),
                moveAt(3 + wait, tile(edge + sign, offset)),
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
    // and a stable true-tile alignment. Walking up to a stationary target is an isolation.
    if (
      original &&
      plan.waypoints.length >= 2 &&
      (npc.x === x || npc.y === y) &&
      Math.max(Math.abs(npc.x - x), Math.abs(npc.y - y)) <= scenarioNpcSize(npc.kind) + 1 &&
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
      return { ...plan, name: `Pull ${label}`, pull: { actorId: npc.id, label, alignedAt } };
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
    for (const p of pool) {
      if (p.isolated && !options.some((o) => o.isolated?.kind === p.isolated!.kind)) add(p);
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
  let batch = directRoutes(scenario.playerTile);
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
  const threatened = plans.filter((p) => p.hazardCount || p.clashCount).sort(comparePlans);
  const clean = plans.some((p) => !p.clashCount && !p.hazardCount && p.reachable.length);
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
