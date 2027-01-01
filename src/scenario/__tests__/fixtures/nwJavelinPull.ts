import { type CustomScenarioConfig, createDefaultScenario } from '../../customScenario';

// User's "Pull Javelin" screenshot, runelite-combat-sim-2026-12-30 (5).png.
// Coordinates are the southwest tiles of the three footprints beside the NW pillar.
export const nwJavelinPull: CustomScenarioConfig = {
  ...createDefaultScenario('colosseum'),
  playerTile: [23, 42],
  placements: [
    { id: 'm1', kind: 'manticore', x: 27, y: 43 },
    { id: 'm2', kind: 'manticore', x: 30, y: 42 },
    { id: 'j', kind: 'javelinColossus', x: 27, y: 40 },
  ],
};

// Same screenshot with the rear Manticore replaced by a Shockwave.
export const nwRearShockwave: CustomScenarioConfig = {
  ...nwJavelinPull,
  placements: nwJavelinPull.placements.map((n) => (n.id === 'm2' ? { ...n, kind: 'shockwaveColossus' } : n)),
};
