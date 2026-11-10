// @ts-check
import { inflateSync } from 'node:zlib';

// Decoder for the PNGs the preparation workflow exports: 8-bit RGB or RGBA,
// not interlaced. Anything else is refused. Input is untrusted, so dimensions
// and decompressed size are bounded before any allocation.

export const PNG_DECODE_LIMITS = Object.freeze({ pixels: 40_000_000 });

/** @typedef {{ width: number, height: number, channels: 3 | 4, data: Uint8Array }} Bitmap */

/** @param {Buffer} buf @returns {Bitmap} */
export function decodePng(buf) {
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) {
    throw new Error('not a PNG');
  }
  /** @type {Buffer[]} */
  const idat = [];
  let width = 0;
  let height = 0;
  let channels = /** @type {3 | 4} */ (4);
  let pos = 8;
  while (pos + 12 <= buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const start = pos + 8;
    if (start + length + 4 > buf.length) throw new Error('truncated PNG chunk');
    if (type === 'IHDR') {
      width = buf.readUInt32BE(start);
      height = buf.readUInt32BE(start + 4);
      const depth = buf[start + 8];
      const color = buf[start + 9];
      if (depth !== 8 || (color !== 2 && color !== 6)) throw new Error('only 8-bit RGB and RGBA PNGs are supported');
      if (buf[start + 12] !== 0) throw new Error('interlaced PNGs are not supported');
      channels = color === 2 ? 3 : 4;
    } else if (type === 'IDAT') {
      idat.push(buf.subarray(start, start + length));
    } else if (type === 'IEND') {
      break;
    }
    pos = start + length + 4;
  }
  if (width === 0 || height === 0 || width * height > PNG_DECODE_LIMITS.pixels) throw new Error('PNG dimensions are missing or too large');
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat), { maxOutputLength: (stride + 1) * height });
  if (raw.length !== (stride + 1) * height) throw new Error('PNG pixel data has the wrong length');

  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let i = 0; i < stride; i += 1) {
      const left = i >= channels ? out[row + i - channels] : 0;
      const up = y > 0 ? out[row - stride + i] : 0;
      const upLeft = y > 0 && i >= channels ? out[row - stride + i - channels] : 0;
      let add;
      switch (filter) {
        case 0: add = 0; break;
        case 1: add = left; break;
        case 2: add = up; break;
        case 3: add = (left + up) >> 1; break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          add = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          break;
        }
        default: throw new Error(`unknown PNG filter ${filter}`);
      }
      out[row + i] = (raw[src + i] + add) & 0xff;
    }
  }
  return { width, height, channels, data: out };
}
