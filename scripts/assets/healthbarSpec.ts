/**
 * Pinned RuneLite HD healthbar constants and recolor rules (BSD-2-Clause; see THIRD_PARTY_NOTICES.md).
 * Kept free of `sharp` / native image libraries so both build-time setup and the cache-free desktop
 * runtime setup worker can share the exact same pins and color transforms.
 */
import { HEAD_BAR_SPRITE_WIDTHS } from '../../src/render/overlay/headBar';

/** The last commit to touch the healthbar resources (2025-01-04). */
export const RUNELITE_HEALTHBAR_COMMIT = 'ae11244136b396dcbf976b38974a3877bbe62cd6';
export const HEALTHBAR_SOURCE_BASE = `https://raw.githubusercontent.com/runelite/runelite/${RUNELITE_HEALTHBAR_COMMIT}/runelite-client/src/main/resources/net/runelite/client/plugins/interfacestyles/2010/healthbar`;

/** Every width a head bar is drawn at (src/render/overlay/headBar.ts). */
export const HEALTHBAR_WIDTHS = HEAD_BAR_SPRITE_WIDTHS;

/** SHA-256 of each original at `RUNELITE_HEALTHBAR_COMMIT`. */
export const HEALTHBAR_PINS: Readonly<Record<string, string>> = {
  'default_front_40px.png': 'a3fc2aaddd13e39e4089dbab913169c397f2f750954d9020246b9695c0be3e17',
  'default_front_100px.png': 'f5cf6b6fe853fb15aec2ef05164495de04536f191065e213a1c603b06153c401',
  'default_front_120px.png': 'd6e0c55aa952084f00f0e9983abcd97d909f6fad44858de9ac177710f96db063',
  'default_front_140px.png': '71886ff0ea5bde5b04645b6f6c8167ac94d4a656de3e09555d5ad21a5ed83b17',
  'default_front_160px.png': '8e2c83c4350d0450af3159ed530546d1f6a7c0b37f394acd2b66c6b4c3277b47',
  'default_back_40px.png': '1151351c2653294905b0ad9c864ccf698be8aa004a9f166165ade70abc83785c',
  'default_back_100px.png': 'd65e024924bda80f65038ec7fd35dcb222d7361f4821e18f90309230932c391f',
  'default_back_120px.png': 'e666051706f554653a16398ee907a71997e7b1eda5ad24b4d4b1f91d7a6356cb',
  'default_back_140px.png': 'c8f943a88e4d6a852909e435e6fd4eeb85c4ea81d6fa066bad1d64d65ff3041a',
  'default_back_160px.png': '524f90c96ad544880b073706e8b408c5301778c625ee9df954f40b7a81ed6dc5',
};

export type HealthbarRgb = readonly [number, number, number];

/**
 * The NPC bars: a dark back and a yellow front, plus Doom's teal shield bar,
 * recolored from RuneLite's red back and green front. Alpha is kept; only opaque pixels change.
 */
export const HEALTHBAR_RECOLOURS = [
  {
    prefix: 'dark_back',
    from: 'default_back',
    // Grayscale at 40% of BT.601 luma.
    colour: ([r, g, b]: HealthbarRgb): HealthbarRgb => {
      const grey = Math.floor((0.299 * r + 0.587 * g + 0.114 * b) * 0.4);
      return [grey, grey, grey];
    },
  },
  {
    prefix: 'yellow_front',
    from: 'default_front',
    // The green channel becomes red, and 78% of it green: green ramps to the same yellow ramp.
    colour: ([, g, b]: HealthbarRgb): HealthbarRgb => [g, Math.floor(g * 0.78), b],
  },
  {
    prefix: 'teal_front',
    from: 'default_front',
    // Green ramps to teal: 15% of it red, all of it green, 75% of it blue.
    colour: ([, g]: HealthbarRgb): HealthbarRgb => [Math.floor(g * 0.15), g, Math.floor(g * 0.75)],
  },
  {
    prefix: 'teal_back',
    from: 'default_back',
    // Red ramps to a dark teal: a fifth of it green, a sixth of it blue.
    colour: ([r]: HealthbarRgb): HealthbarRgb => [0, Math.floor(r * 0.2), Math.floor(r * 0.16)],
  },
] as const;

export function healthbarFiles(): string[] {
  return [
    ...Object.keys(HEALTHBAR_PINS),
    ...HEALTHBAR_RECOLOURS.flatMap(({ prefix }) => HEALTHBAR_WIDTHS.map((width) => `${prefix}_${width}px.png`)),
  ];
}
