// Run with npx tsx scripts/check-colosseum-solver.mts [preset-id ...] after setup.
// Slow sweep kept separate from Vitest. A clear with missed prayers is still reported.
import assert from 'node:assert/strict';
import { COLOSSEUM_SPAWN_PRESETS } from '../src/scenario/colosseumPresets';
import { recordSolve } from '../src/scenario/colosseumSimulation';
import { hasWarband, searchColosseumRoom } from '../src/scenario/colosseumSolver';
import { loadCacheLoaders } from '../src/test/helpers/real-cache';

const ids = new Set(process.argv.slice(2));
for (const id of ids)
  assert(
    COLOSSEUM_SPAWN_PRESETS.some((p) => p.id === id),
    `Unknown preset ${id}`,
  );
const { objTypeLoader } = await loadCacheLoaders('pinned');
for (const { id, scenario } of COLOSSEUM_SPAWN_PRESETS) {
  if (ids.size && !ids.has(id)) continue;
  const search = searchColosseumRoom(scenario, objTypeLoader);
  let step = search.next();
  while (!step.done) step = search.next();
  const report = step.value;
  const best = report.solutions[0];
  assert(best && report.easiest, `Missing recommendations for ${id}`);
  for (const plan of report.solutions) {
    assert.equal(plan.randomMovementTick, undefined, `${id} / ${plan.name} depends on a random NPC step`);
  }
  for (const plan of new Set([best, report.easiest, ...(report.relaxed ? [report.relaxed] : [])])) {
    const replay = recordSolve(scenario, plan, undefined, undefined, objTypeLoader);
    const final = replay.frames.at(-1)!.state;
    const deaths = replay.damageHistory.filter((h) => h.source === 'PlayerAttack' && h.hpBefore > 0 && h.hpAfter === 0);
    assert.equal(plan.fight?.outcome, 'clear', id);
    assert.equal(new Set(deaths.map((h) => h.targetId)).size, plan.fight.kills, id);
    assert(plan.fight.kills >= scenario.placements.length, id);
    assert(
      final.isAlive && final.encounter.kind === 'sol_heredit' && final.encounter.state.run?.stage === 'intermission',
      id,
    );
    if (hasWarband(scenario)) assert.equal(plan.fight.policy.walk, true, `${id} must walk for warband`);
    else
      assert(
        replay.frames[0]!.state.npcs.every((npc) => npc.spawnTick !== undefined && npc.spawnTick < 0),
        `${id} started a pillar stack with fresh spawns`,
      );
    assert.equal(
      plan.fight.offPrayer,
      replay.damageHistory.filter((h) => h.targetId === 'player' && h.prayedCorrectly === false).length,
      id,
    );
  }
  console.log(
    JSON.stringify({
      id,
      fights: report.solutions.length,
      kills: best.fight!.kills,
      end: best.frames.length - 1,
      offPrayer: best.fight!.offPrayer,
      damage: best.fight!.damage,
      switches: best.switchCount,
      backToBack: best.consecutiveSwitches,
      possibleClashes: best.possibleClashes,
      inputs: best.inputs,
      easySwitches: report.easiest.switchCount,
      easyBackToBack: report.easiest.consecutiveSwitches,
      easyRoute: report.easiest.name,
      easyInputs: report.easiest.inputs,
      ...(report.relaxed
        ? {
            relaxedOff: report.relaxed.fight!.offPrayer,
            relaxedDmg: report.relaxed.fight!.damage,
            relaxedSwitches: report.relaxed.switchCount,
            relaxedInputs: report.relaxed.inputs,
            relaxedRoute: report.relaxed.name,
          }
        : {}),
      route: best.name,
    }),
  );
}
