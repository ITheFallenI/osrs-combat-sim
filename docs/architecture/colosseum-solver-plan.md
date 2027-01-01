# Colosseum full-room solver and handoff

## Goal and current state

The user wants **Best solve** and **Least effort** to cover the entire current Colosseum room. Show the clicks, switches, walks, attacks and kills in the builder and step through the same fight in 3D. Include the pillar approach and Ctrl-click walking while handling the Fremenniks. Continue through every other enemy, late placement and reinforcement. A safe opening alone does not solve a room.

Baseline is v1.4.0, commit 7982e8e. At the start of this pass the working tree was clean. The earlier 75-layout comparison measured only 28-tick openings. Do not reuse its scores as evidence of full clears. The prior public release is already live. This task is local development and verification. Do not publish, tag or overwrite a public release without a new request.

## Implementation order

1. **Keep the existing route generator as a shortlist.** In `src/scenario/colosseumSolver.ts`, keep the 28-tick geometry search for fast screening and optional movement drills. Reuse step-outs, Z steps, returns, rotations and true-tile pulls. Include several different pillar faces and warband approaches even if the original movement-only planner considered waiting behind cover safer. Include late-only rooms. Expand only a bounded shortlist into fights. Yield between candidates and restore the arena on cancellation. No simulated world or mutable player state may be shared between candidates.
2. **Equip a real character.** Reuse the existing `sol_heredit.waves_max` preset from `src/data/playerPresets.ts` and the app's item loader, stats, ammo and prepot support. Label this as a sample setup. Use the same setup from frame zero in the planner and replay. Do not change the user's saved loadout. Unavailable item stats must never produce a claimed clear. The harness skips the cache, so keep an explicit movement-only fallback there. Avoid changing the encounter, damage formulas or replay format.
3. **Plan playable inputs.** Use `src/core/playerInput.ts` and `SimulationEngine.advanceTick`. Each player tick has a retained destination and ordered input list. Movement cancels combat, NPC clicks clear the walk target, Ctrl-click inverts run, equipment swaps use the actual inventory slot, and cooldowns and projectiles keep advancing. Preserve inputs in the plan for replay. Do not set HP, erase actors, reset timers mid-solve, spawn enemies by hand or assume a click lands a hit.
4. **Solve the warband as part of the fight.** Try routes to a pillar, then Ctrl-click walks along cover between launches while the trio chases. Compare different timings and target orders. Derive the correct attack styles from `WARBANDER_PROFILES` in `src/npcs/colosseum/warband.ts`. The berserker takes magic, the seer ranged and the archer melee. Test gear swaps, overheads, offensive prayers and repeated attacks when a hit is insufficient. Honor every member including duplicates. For stack-only custom starts preserve the selected pull or peek before firing.
5. **Continue after every kill in the same engine.** Re-evaluate living targets using engine reach, line of sight, position, HP and attack cooldown. Finish exposed threats, try alternate target priorities, and step around cover to expose a hidden target when needed. Seek useful shots with fewer simultaneous attackers. Compare follow-up moves and hazard avoidance, including artillery. Release a dead target and reacquire when needed. Respect projectile delay, queued deaths, removal, healing, modifiers and changed paths. Do not use the old `afterTarget` reset in a full solve.
6. **Validate and score the whole fight.** A speculative pass can derive prayer timing from attack launches. Re-run candidates with those inputs and ordinary finite HP, using a fixed seed and retaining the exact verified actions. Trust the engine's custom wave transition to intermission for completion (`ColosseumWaveRun.completeWave`), including the gate tie at T+66 and pending delayed placements. An empty gap, hiding, a player death, a stalled attacker or hitting the planning cap is not success. Report partial results honestly. Compare completion first, then missed protections, clashes and hazards. Best favors a safer and faster clear. Least effort minimizes movement, switches, attack clicks and closely spaced inputs at comparable safety. Show sample limitations and make no guarantee of global optimality or identical random rolls.
7. **Unify plan and replay.** Extend `src/scenario/colosseumSimulation.ts` and isolate the player policy in a separate scenario module. Store the actual walk destination and actions, observed launches, impacts, lethal hits, player HP and remaining NPCs. Record them using `ReplayRecorder` and verify the recorded positions, identities and HP, including missing enemies. In `src/App.tsx` pass the item loader through `ScenarioBuilderModal` to the hook and recording. Keep the original preview available. No change to old input semantics is planned. If an engine rule changes, follow the compatibility policy in AGENTS.md.
8. **Present the full solve by default.** Update `useColosseumSolver.ts`, `ColosseumSolverPanel.tsx` and `ScenarioBuilderModal.tsx`. Scrub to the actual last frame. Show clear, death or partial status, kill count, tick, movement including Ctrl-click, weapon and target, hits, prayer switches and kill order. Keep Watch in 3D and Back to solver at the selected tick. Keep any manual removal clearly confined to movement drills. Preserve both recommendations, Compare routes and existing Minotaur examples. Update README.
9. **Verify and hand off.** Run focused Vitest first, then broader scenario, replay compatibility, shell and harness tests, typecheck and diagnostics. Use a local `tsx` driver or pinned-cache Vitest suite to test all 15 presets including both recommendations, mixed warband waves, the photographed Minotaur stack, an initial empty gap, a gate, a single target and an incomplete run. Check recorded attack inputs, real HP loss, kill count, gate handling, walk speed and final wave stage. Record actual outcomes below. Check harness layout and LCD AA. Rebuild the local taskbar portable after verification if possible. Do not close a user's running client. No browser automation of fights, cache downloads, NPC arrangement or camera.

## Commands and constraints

- Read the repository AGENTS.md, CONTRIBUTING.md and docs/agent-reference.md. Work in the existing project using PowerShell. Preserve shared changes. The solver is a player strategy over the existing encounter, not a new source of game mechanics.
- `npx vitest run src/scenario/__tests__/colosseumSolver.test.ts` then the new combat tests, `src/scenario/__tests__/customScenario.test.tsx`, `src/components/RuneLiteShell/__tests__/RuneLiteAppIntegration.test.tsx`, `src/encounters/__tests__/replayCompatibility.test.ts` and `src/harness`. Keep at most eight workers. `npm run typecheck`, targeted Biome diagnostics and `git diff --check`. Run `npm test` before merging. The previous Windows suite reported unrelated path-separator assertions. Verify any current failures independently.
- `src/test/helpers/real-cache.ts` exposes `loadCacheLoaders('pinned')` using the existing local setup cache. Do not add cache files to git. `npm run dev` and `/ui-harness.html?open=colosseum-solver:ds_w10_jav_mant&chrome=0` for UI-only checks. Use the project's `scripts/verify-subpixel.mts` with the harness URL. The harness has no WebGL. Distinguish automated replay evidence from an in-world visual check.
- `npm run dist:win` builds the self-contained local portable at `release/RuneLite-Combat-Sim-Portable.exe`. Keep public cache-free packaging separate. Compare the embedded app archive against the tested output.

## Handoff and verification

The implementation is in the working tree on top of 7982e8e. All edits for this change are local. Keep the full-room and optional movement drill results separate. The earlier 75-layout CSV is still opening-only.

- The main entry point is `searchColosseumRoom` in `src/scenario/colosseumSolver.ts`. It screens opening geometry, runs whole-room candidates and compares full and lighter equipment switches. It can also try a timed step before an actual conflict. `searchColosseum` and `solveColosseumScenario` are the original movement-drill functions. Do not use those alone for whole-room verification.
- `src/scenario/colosseumCombat.ts` drives ordinary inputs via `applyPlayerInput`. It limits equipment and targeting to two clicks on a tick, with protection prayers separate. It deals with delayed arrivals, re-engagement after walking, the Minotaur heal and artillery shadows. The pull is held through the alignment tick. Do not replace actual launches or damage events with estimated kill ticks.
- `src/scenario/colosseumSimulation.ts` creates separate engines for the speculative attack schedule, finite-HP verification and recording. It uses the existing player gear, mechanics, combat seed 42, real game item stats, free prayer and run, and 600 ticks maximum. The returned timeline stores the inputs and actual HP. Replay uses the verified inputs and checks for divergent actors and HP. Existing encounter rules and recording semantics are unchanged.
- `src/App.tsx` supplies the loader to the builder and replay. The builder defaults to Full room and locks in all placements. Opening drills retain range controls, the optional warband switch, movement edits and the manual removal exercise. The harness normally has no item loader, so it opens a movement drill. A temporary dev-only item stat fixture was used to inspect the actual full-room UI at 1280x800, 940x670 and 420x820, then removed. The jump-to-kill row now scrolls into view on narrow screens. Chromium LCD differential passed on 28/28 measured text elements. The harness favicon request returned 404.
- Typecheck passed. 410 targeted tests passed in 15 files, including real item data, the movement tests, custom scenarios, replay compatibility, the UI harness and shell interaction. The shell test steps from a kill back one tick and seeks to all nine kills in replay. The Grid is mocked there. Live WebGL visuals have not been manually confirmed.
- Run `npx tsx scripts/check-colosseum-solver.mts` to repeat the slow all-preset sweep. Pass one or more preset ids to narrow it. This reads the local pinned cache and verifies both recommendations against lethal player damage and actual wave completion. The output is one JSON object per preset.

## Full sweep on 30 December 2026

After adding pillar destack-and-tuck routes (`width 4..7`, `depth 2..3` returning to the matching pillar corner), Manticore pre-charge peek-and-tucks, 5-tile/6-tile back-of-pillar gap steps, stack-ease ranking (`maxStyles` + `juggleAttacks` + `styleSafe` re-peeks), multi-stage post-kill re-solving + 3-round iterative clash repair, continuous Ctrl-click Fremennik Warband kiting (removing `Hold face`, pacing along cover whenever a warbander's next-tick attack phase is imminent, switching weapons/gear in motion without canceling walks, and tracking in-flight fatal weakness hits), and starting mid-wave pillar-stack moves at `T+3` (`PILLAR_STACK_AWAKE_TICK = 3`) so stack solves cannot abuse the 3-tick wave-spawn lockout (`COLOSSUS_FIRST_ATTACK_TICKS`, `MANTICORE_FIRST_SPOT_TICKS`, `spawnTick + 1` forced melee step) to jump sideways before mobs wake up:

- **15 hard-spawn presets (`scripts/check-colosseum-solver.mts`):** **15 / 15 clear with 0 damage taken** and **14 / 15 with 0 off-prayer hits** (only `ds_w11_mant_shock` takes 1 off-prayer hit for 0 damage). Zero `Hold face` routes remain; every warband preset actively Ctrl-click kites the Fremennik Warband (`0` Fremennik attacks across all 22 recommended warband routes), and every pillar-stack preset starts moves at `>= T+3`. Highlights:
  - `w11_duo_double_south`: **0 off-prayer / 0 damage** (down from 1 off-prayer; previously 52 dmg at SE).
  - `w11_max_pressure`: **40 switches / 92 inputs / 0 off-prayer / 0 damage** (down from 95 switches / 144 inputs / 7 Fremennik hits).
  - `ts_w6_sham_jav_mant`: **43 switches / 112 inputs / 0 off-prayer / 0 damage** via `NW to (25,44) · +10 / Walk, Seer first / Step T+156 (26,46)`.
  - `ds_w10_mant_jav`: **48 switches / 111 inputs / 0 off-prayer / 0 damage** (down from 86 switches / 150 inputs).
  - `ds_w8_jav_shock`: Best/Least effort **44 switches / 83 inputs / 0 dmg**, plus Lowest effort (tank 1 hit) `SW to (23,27) · +8 / Walk, Berserker first` at **12 switches / 58 inputs**.
- **75-stack library (`release/Colosseum-solver-comparison.csv`, 142 full-room runs across Range/Magic orders, all starting at `T+3` awake):** **142 / 142 clear**, **139 / 142 with 0 off-prayer hits** (**112 / 114** of Sol Survivor's "No hit" subset, plus **27 / 28** of Sol Survivor's "Hit" subset), and **138 / 142 with 0 damage taken**.
- **User-supplied 3-mob stack (`Jav 27,41 + Jav 30,41 + Shock 33,41`):** clears via `Destack Shockwave` (`T+3: (17,41) -> T+6: (17,38) -> T+9: (23,41)`, walking behind cover first after spawn lockout ends, holding B-tile until `T+19`) in 20 inputs and 2 prayer switches with 0 damage (verified +10 tick time-shift invariant).
- **User-supplied 4-mob stack (`Mant 27,43 + Jav 27,40 + Jav 30,41 + Shock 33,41`):** clears at NW pillar with 0 off-prayer hits and 0 damage via `5-tile Z step` (`T+3: (17,41) -> T+6: (17,40) -> T+7: (17,41) -> T+9: (17,40)`) + `Step T+77 (23,41)`.

## Release v1.5.0 verification

With long straight Ctrl-click walks behind pillar cover (`Long Ctrl-walk`) added alongside all multi-stage pillar destacks, Manticore pre-charge peeks, 5-tile/6-tile gap steps, continuous Fremennik kiting, `T+3` awake pillar-stack starts, and the three-tier recommendation cards (**Best solve**, **Least effort**, and **Lowest effort (tank 1–2 hits)**):

- `npm run typecheck`, `npm run check:licenses`, and Biome checks on all touched files passed with 0 errors.
- 1,038 / 1,038 Vitest tests passed across 15 suites (`colosseumSolver`, `colosseumCombat.realCache`, `customScenario`, `RuneLiteAppIntegration`, `contextMenuBuilders`, `SimulationEngine`, `Grid`, `useSimulationWiring`, `replayCompatibility`, `copyStyle`, and `src/harness`).
- All 15 curated hard-spawn presets (`scripts/check-colosseum-solver.mts`) cleared with 0 damage taken (14 / 15 with 0 off-prayer hits), verified end-to-end via `recordSolve` across `best`, `easiest`, and `relaxed` tiers.

## Active stacks and manual practice

The earlier T+3 workaround is retired. **Start** is the untouched setup in both the grid and 3D. **T+0** is the first turn, including the first click. The builder's **NPCs** control sets the starting condition for the initial group.

- **Auto** uses a fresh wave at (23, 36) and active NPCs elsewhere. This is a builder convention. Older scenario codes without an explicit choice also use Auto.
- **Already active** starts after the initial approach and attack gates. The engine ages the initial actors' clocks without advancing the player, rolling attacks or moving any NPC before the first input. Uncharged Manticores still need to spot and charge. Copied positions and follow-up stack drills use this mode.
- **Fresh wave** keeps the normal arrival, first step and attack timing at any player tile. Positive placement delays and T+66 gate adds always use fresh spawns. The countdown only controls when play begins.

**Watch in 3D** repeats the sampled fight. **Play Scenario** rolls fresh hits, orb orders and gate spawns. A Shift-click sends a ground click through an NPC, and Ctrl toggles walking. Previously recorded practice runs with an explicit seed keep their original behavior.

## Reliable stack routes

The original northwest Javelin pull to (32, 44) requires an NPC escape roll at T+3. The solver observes draws during NPC movement, including attempts that hit a blocker. It excludes those routes at both the opening and full-room stages. A manual edit can still show the affected tick. If every route needs a roll, the panel reports that the search found no verified route.

Both recommendations count potential prayer clashes from an unknown Manticore orb order. At equal risk, **Least effort** penalizes back-to-back prayer switches, fighting several styles at once and extra timed detours. The search keeps options on other pillars and tests focusing a reachable Shockwave from one side. After a kill, it can use the last tick in cover to set up the next peek.

The [two northwest fixtures](../../src/scenario/__tests__/fixtures/nwJavelinPull.ts) start at (23, 42) with active NPCs. These timings apply to the simulated openings for these layouts.

- **Two Manticores and Javelin.** Run to (39, 25) at T+0, then (39, 24) at T+14. The southeast pillar isolates the Javelin for the first kill.
- **Rear Manticore replaced by Shockwave.** Run to (22, 40), back to (23, 42) and out to (22, 40) on T+0, T+1 and T+2. Protect Range at T+1 and Magic at T+4, then repeat every five ticks while both attackers are alive. Kill Shockwave, Javelin, then Manticore.

The 31 December check of all 15 presets reached intermission with zero damage and zero off-prayer hits on each sampled Best solve. The checker also reconstructs the replay for Least effort and any optional tank route. These checks cover the simulator's tested setups.

## Full L around a pillar

The [two full L fixtures](../../src/scenario/__tests__/fixtures/nwFullL.ts) use a front NPC at (27, 41) and a rear NPC at (30, 41). The player starts on B (23, 42). Move to A (23, 43) at T+0, wait one tick, then run to (26, 40) at T+2 in one click. The player passes through (23, 41) and (24, 40). Starting the run from B instead lets both enemies attack. The search tests both turns at nearby pillars and checks which NPC can attack in the simulated opening. It can use the same move to separate a stack after a kill.

- **Javelin in front.** Protect Magic and range the rear Shockwave from the corner. Once it dies, protect Range before stepping out to attack the Javelin.
- **Shockwave in front, Least effort.** Protect Range and shoot the rear Javelin. After its fourth normal throw, switch to Magic and run to (24, 25) on the far side of the southwest pillar. Let the ranger come to you. The first artillery lands behind you and the pillar holds the mage. Protect Range again before the ranger reaches you. Dodge later markers under Range, finish the ranger, then change to Magic and step out for the mage.
- **Shockwave in front, stay at NW.** Protect Range and shoot the rear Javelin. One tick after its artillery animation, step out to (26, 39). Protect Magic for the exposed Shockwave attack. Return to (26, 40) once the artillery target locks, then switch back to Range before the next throw. In the sample from B, the first cast is T+24, the step is T+25, the mage attacks at T+26, the return is T+27 and the next ranged attack is T+29.

The full-room fighter reacts to the cast and ground marker. The movement drill schedules the two clicks from the observed cast, then checks the resulting path again. Kill timing and the number of casts can change in practice.

### Least effort timing

Full-room search also tests a slower full L with one free tick between gear, prayer and target clicks. It can move a known prayer change into a gap before the attack. The protected fight and replay both use that earlier input. Required dodges still take priority. At equal risk, the score penalizes clicks on the same or adjacent ticks across all input types.

For an isolated rear Javelin, the search uses the observed throws before the first artillery cast to test runs to both ends of the next pillar's far face. It looks for adjacent departure times that isolate the ranger without a clash, hazard, consecutive prayer switches or a random movement decision. Each candidate then has to play out the fight. Reattacking too early can pull the player out of cover.

From B in the reversed fixture the fourth throw is T+19. The sample switches to Magic at T+20, runs at T+22, switches back to Range at T+40 and targets the approaching ranger at T+46. Departures at T+20 and T+21 also clear in the test, with less time between inputs. Starting on A shifts these timings. Use the fourth throw as the cue.

## Remaining limits

- The bounded search ranks the routes tried. It does not prove optimality or cover every possible combination of spawn delays, modifiers, player loadouts, orb orders and damage rolls. It uses the supplied starting geometry with fresh HP and timers. Do not infer survival on another seed from a successful sample.
- Additional testing should vary both orb orders, combat rolls and gate timing, especially when an early kill changes which NPCs are visible. Preserve all actual kill and replay checks. User-configured kit planning, food and prayer resource management would need explicit inventory and resource constraints.
