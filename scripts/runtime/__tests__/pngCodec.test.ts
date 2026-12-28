import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeRgbaPng, encodeApng, encodePng, isPngBuffer } from '../pngCodec';

describe('pngCodec', () => {
  it('round-trips arbitrary RGBA pixels losslessly through encodePng and decodeRgbaPng', () => {
    const width = 7;
    const height = 5;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = (i * 17) & 0xff;
      rgba[i + 1] = (i * 31) & 0xff;
      rgba[i + 2] = (i * 53) & 0xff;
      rgba[i + 3] = i % 8 === 0 ? 0 : 255;
    }

    const png = encodePng(width, height, rgba);
    expect(isPngBuffer(png)).toBe(true);

    const decoded = decodeRgbaPng(png);
    expect(decoded.width).toBe(width);
    expect(decoded.height).toBe(height);
    expect(Array.from(decoded.rgba)).toEqual(Array.from(rgba));
  });

  it('encodes multi-frame APNG with acTL, fcTL, IDAT, and fdAT chunks', () => {
    const frame0 = new Uint8Array(4 * 4 * 4).fill(255);
    const frame1 = new Uint8Array(4 * 4 * 4).fill(0);
    const frame2 = new Uint8Array(4 * 4 * 4).fill(128);

    const apng = encodeApng(
      4,
      4,
      [
        { rgba: frame0, delayMs: 100 },
        { rgba: frame1, delayMs: 100 },
        { rgba: frame2, delayMs: 800 },
      ],
      0,
    );

    expect(isPngBuffer(apng)).toBe(true);
    expect(apng.includes(Buffer.from('acTL', 'ascii'))).toBe(true);
    expect(apng.includes(Buffer.from('fcTL', 'ascii'))).toBe(true);
    expect(apng.includes(Buffer.from('fdAT', 'ascii'))).toBe(true);
    // Default image (IDAT) decodes cleanly as the first frame.
    const first = decodeRgbaPng(apng);
    expect(first.width).toBe(4);
    expect(first.height).toBe(4);
    expect(Array.from(first.rgba)).toEqual(Array.from(frame0));
  });

  it('decodes real RuneLite HD healthbar PNGs when setup assets are present', () => {
    const hbPath = path.resolve(import.meta.dirname, '../../../public/assets/ui/healthbar/default_front_40px.png');
    if (!existsSync(hbPath)) return;
    const raw = readFileSync(hbPath);
    const decoded = decodeRgbaPng(raw);
    expect(decoded.width).toBe(40);
    expect(decoded.height).toBe(7);
    expect(decoded.rgba.length).toBe(40 * 7 * 4);
    // Healthbar has opaque green pixels.
    let opaqueCount = 0;
    for (let i = 3; i < decoded.rgba.length; i += 4) {
      if (decoded.rgba[i]! > 0) opaqueCount++;
    }
    expect(opaqueCount).toBeGreaterThan(200);
  });
});
