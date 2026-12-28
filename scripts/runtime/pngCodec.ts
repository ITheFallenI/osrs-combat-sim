/**
 * Minimal pure-Node PNG / APNG encoder and 8-bit PNG decoder using only `node:zlib`.
 *
 * Used by the cache-free desktop release's first-launch asset setup so it can write
 * all interface sprites, animated click crosses, Inferno arena map, and recolored
 * RuneLite healthbars without bundling `sharp` or any native/LGPL image libraries.
 */
import { deflateSync, inflateSync } from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Standard IEEE 802.3 CRC-32 table (polynomial 0xedb88320) for PNG chunks.
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, 'ascii');
  const out = Buffer.allocUnsafe(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  typeBytes.copy(out, 4);
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(out, 8);
  const crcInput = out.subarray(4, 8 + data.length);
  out.writeUInt32BE(crc32(crcInput), 8 + data.length);
  return out;
}

function makeIhdr(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth: 8
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter: adaptive
  ihdr[12] = 0; // interlace: none
  return makeChunk('IHDR', ihdr);
}

function compressRgbaScanlines(width: number, height: number, rgba: Uint8Array): Buffer {
  const rowBytes = width * 4;
  if (rgba.length !== rowBytes * height) {
    throw new Error(`Expected ${rowBytes * height} RGBA bytes for ${width}x${height}, got ${rgba.length}`);
  }
  const raw = Buffer.allocUnsafe((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const dstOffset = y * (rowBytes + 1);
    raw[dstOffset] = 0; // filter type 0 (None)
    raw.set(rgba.subarray(y * rowBytes, (y + 1) * rowBytes), dstOffset + 1);
  }
  return deflateSync(raw, { level: 6 });
}

/** Encode a single-frame lossless RGBA PNG. */
export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const idat = makeChunk('IDAT', compressRgbaScanlines(width, height, rgba));
  const iend = makeChunk('IEND', Buffer.alloc(0));
  return Buffer.concat([PNG_SIGNATURE, makeIhdr(width, height), idat, iend]);
}

export interface ApngFrame {
  readonly rgba: Uint8Array;
  readonly delayMs: number;
}

/**
 * Encode a lossless multi-frame Animated PNG (APNG).
 * Chromium/Electron natively plays APNG frames when served as `image/png`.
 */
export function encodeApng(width: number, height: number, frames: readonly ApngFrame[], numPlays = 0): Buffer {
  if (frames.length === 0) throw new Error('APNG requires at least one frame');
  if (frames.length === 1) return encodePng(width, height, frames[0]!.rgba);

  const chunks: Buffer[] = [PNG_SIGNATURE, makeIhdr(width, height)];

  // acTL: num_frames (u32), num_plays (u32, 0 = loop infinitely)
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(frames.length, 0);
  actl.writeUInt32BE(numPlays, 4);
  chunks.push(makeChunk('acTL', actl));

  let seq = 0;
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i]!;
    // fcTL: seq(4), width(4), height(4), x_offset(4), y_offset(4),
    //       delay_num(2), delay_den(2), dispose_op(1), blend_op(1)
    const fctl = Buffer.alloc(26);
    fctl.writeUInt32BE(seq++, 0);
    fctl.writeUInt32BE(width, 4);
    fctl.writeUInt32BE(height, 8);
    fctl.writeUInt32BE(0, 12);
    fctl.writeUInt32BE(0, 16);
    fctl.writeUInt16BE(Math.max(1, Math.min(65535, Math.round(frame.delayMs))), 20);
    fctl.writeUInt16BE(1000, 22);
    fctl[24] = 1; // APNG_DISPOSE_OP_BACKGROUND (clear frame before next)
    fctl[25] = 0; // APNG_BLEND_OP_SOURCE (overwrite pixels directly)
    chunks.push(makeChunk('fcTL', fctl));

    const compressed = compressRgbaScanlines(width, height, frame.rgba);
    if (i === 0) {
      chunks.push(makeChunk('IDAT', compressed));
    } else {
      const fdat = Buffer.allocUnsafe(4 + compressed.length);
      fdat.writeUInt32BE(seq++, 0);
      compressed.copy(fdat, 4);
      chunks.push(makeChunk('fdAT', fdat));
    }
  }

  chunks.push(makeChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decode a non-interlaced 8-bit PNG (color types 2=RGB, 6=RGBA, or 3=Palette) into RGBA bytes.
 * Used for RuneLite's pinned HD healthbar PNGs without needing native image libraries.
 */
export function decodeRgbaPng(png: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  const buf = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG signature');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | null = null;
  let trns: Buffer | null = null;
  const idatParts: Buffer[] = [];

  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) throw new Error(`Truncated PNG chunk: ${type}`);
    const data = buf.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8]!;
      colorType = data[9]!;
      interlace = data[12]!;
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0) throw new Error('PNG missing valid IHDR');
  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error(`Unsupported PNG format (bitDepth=${bitDepth}, interlace=${interlace})`);
  }

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 3 ? 1 : 0;
  if (bpp === 0) throw new Error(`Unsupported PNG colorType=${colorType}`);

  const inflated = inflateSync(Buffer.concat(idatParts));
  const stride = width * bpp;
  if (inflated.length < height * (stride + 1)) {
    throw new Error('PNG IDAT buffer shorter than expected');
  }

  const unfiltered = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)]!;
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x++) {
      const raw = inflated[srcRow + x]!;
      const left = x >= bpp ? unfiltered[dstRow + x - bpp]! : 0;
      const up = y > 0 ? unfiltered[dstRow - stride + x]! : 0;
      const upLeft = y > 0 && x >= bpp ? unfiltered[dstRow - stride + x - bpp]! : 0;
      let val = raw;
      if (filter === 1) val = (raw + left) & 0xff;
      else if (filter === 2) val = (raw + up) & 0xff;
      else if (filter === 3) val = (raw + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (raw + paethPredictor(left, up, upLeft)) & 0xff;
      else if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter}`);
      unfiltered[dstRow + x] = val;
    }
  }

  if (colorType === 6) {
    return { width, height, rgba: unfiltered };
  }

  const rgba = new Uint8Array(width * height * 4);
  if (colorType === 2) {
    for (let i = 0, j = 0; i < unfiltered.length; i += 3, j += 4) {
      rgba[j] = unfiltered[i]!;
      rgba[j + 1] = unfiltered[i + 1]!;
      rgba[j + 2] = unfiltered[i + 2]!;
      rgba[j + 3] = 255;
    }
  } else if (colorType === 3) {
    if (!palette) throw new Error('Indexed PNG missing PLTE chunk');
    for (let i = 0, j = 0; i < unfiltered.length; i++, j += 4) {
      const idx = unfiltered[i]!;
      rgba[j] = palette[idx * 3] ?? 0;
      rgba[j + 1] = palette[idx * 3 + 1] ?? 0;
      rgba[j + 2] = palette[idx * 3 + 2] ?? 0;
      rgba[j + 3] = trns && idx < trns.length ? trns[idx]! : 255;
    }
  }

  return { width, height, rgba };
}

/** Detect PNG magic bytes so `.webp` paths backed by PNG/APNG bytes get the right Content-Type. */
export function isPngBuffer(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && Buffer.from(bytes.buffer, bytes.byteOffset, 8).equals(PNG_SIGNATURE);
}
