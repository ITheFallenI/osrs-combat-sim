import { type CustomScenarioConfig, createDefaultScenario } from '../../customScenario';

// User's runelite-combat-sim-2027-01-01.png and (2).png. The builder lists
// B (23,42), but the player has moved onto A (23,43) before turning the corner.
// The screenshots establish the layout. Timings below are tested in the simulator.
export const nwFullL: CustomScenarioConfig = {
  ...createDefaultScenario('colosseum'),
  playerTile: [23, 42],
  placements: [
    { id: 'back', kind: 'shockwaveColossus', x: 30, y: 41 },
    { id: 'front', kind: 'javelinColossus', x: 27, y: 41 },
  ],
};

export const nwReversedL: CustomScenarioConfig = {
  ...nwFullL,
  placements: nwFullL.placements.map((npc) => ({
    ...npc,
    kind: npc.kind === 'shockwaveColossus' ? 'javelinColossus' : 'shockwaveColossus',
  })),
};
