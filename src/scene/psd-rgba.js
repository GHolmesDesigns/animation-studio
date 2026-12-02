// @ts-check
// Decode Photoshop layer pixels into full-canvas RGBA.
//
// The layer-tree reader (psd-layers.js) stops before pixels. Hand intake needs
// the hand, tip, and shadow rasters, so this reader continues through channel
// image data. Only 8-bit RGB PSD (not PSB) is accepted. Compression is raw or
// PackBits RLE, which is what the owner's hand file uses. ZIP is refused.
// Malformed input throws PsdError instead of returning a guess.

import { PsdError, PSD_LIMITS } from './psd-layers.js';

export { PsdError };

/** @typedef {{ name: string, data: Uint8Array, hidden: boolean, section: number }} PsdCanvasLayer */
/** @typedef {{ width: number, height: number, layers: PsdCanvasLayer[] }} PsdCanvases */
/**
 * @typedef {{ kind: 'layer', name: string, hidden: boolean, data: Uint8Array }} PsdCanvasLeaf
 * @typedef {{ kind: 'group', name: string, hidden: boolean, children: PsdCanvasNode[] }} PsdCanvasGroup
 * @typedef {PsdCanvasLeaf | PsdCanvasGroup} PsdCanvasNode
 */

/**
 * Cheap header check before any layer or pixel is read.
 * @param {Buffer} buffer
 * @returns {{ ok: true, width: number, height: number } | { ok: false, code: string, message: string }}
 */
export function inspectPsdHeader(buffer) {
  if (buffer.length < 4 || buffer.toString('latin1', 0, 4) !== '8BPS') {
    return {
      ok: false,
      code: 'psd.signature',
      message: 'The file is not a Photoshop PSD (missing 8BPS signature).',
    };
  }
  if (buffer.length < 6) {
    return { ok: false, code: 'psd.unreadable', message: 'The PSD header is truncated.' };
  }
  const version = buffer.readUInt16BE(4);
  if (version !== 1) {
    return {
      ok: false,
      code: 'psd.psb',
      message: 'PSB (large document) files are not supported. Export a standard PSD.',
    };
  }
  if (buffer.length < 26) {
    return { ok: false, code: 'psd.unreadable', message: 'The PSD header is truncated.' };
  }
  const depth = buffer.readUInt16BE(22);
  const colorMode = buffer.readUInt16BE(24);
  if (depth !== 8 || colorMode !== 3) {
    return { ok: false, code: 'psd.not-rgb', message: 'Only 8-bit RGB PSD files are supported.' };
  }
  return { ok: true, width: buffer.readUInt32BE(18), height: buffer.readUInt32BE(14) };
}

const MAX_PIXELS = 40_000_000;

class Reader {
  /** @param {Buffer} buf @param {number} [pos] */
  constructor(buf, pos = 0) {
    this.buf = buf;
    this.pos = pos;
  }

  /** @param {number} n */
  need(n) {
    if (n < 0 || this.pos + n > this.buf.length) {
      throw new PsdError('The PSD ends unexpectedly; the file is truncated or corrupt.');
    }
  }

  u8() { this.need(1); return this.buf[this.pos++]; }
  u16() { this.need(2); const v = this.buf.readUInt16BE(this.pos); this.pos += 2; return v; }
  i16() { this.need(2); const v = this.buf.readInt16BE(this.pos); this.pos += 2; return v; }
  u32() { this.need(4); const v = this.buf.readUInt32BE(this.pos); this.pos += 4; return v; }
  i32() { this.need(4); const v = this.buf.readInt32BE(this.pos); this.pos += 4; return v; }
  /** @param {number} n */
  skip(n) { this.need(n); this.pos += n; }
  /** @param {number} n */
  ascii(n) { this.need(n); const s = this.buf.toString('latin1', this.pos, this.pos + n); this.pos += n; return s; }
  /** @param {number} n */
  bytes(n) { this.need(n); const b = this.buf.subarray(this.pos, this.pos + n); this.pos += n; return b; }
}

/**
 * @param {Buffer} buffer
 * @returns {PsdCanvases}
 */
export function readPsdLayerCanvases(buffer) {
  if (buffer.length > PSD_LIMITS.fileBytes) throw new PsdError('The PSD is larger than the supported size limit.');
  const r = new Reader(buffer);
  if (r.ascii(4) !== '8BPS') throw new PsdError('The file is not a Photoshop PSD (missing 8BPS signature).');
  const version = r.u16();
  if (version !== 1) throw new PsdError(`Unsupported PSD version ${version}; only standard PSD files (not PSB) are read.`);
  r.skip(6);
  const canvasChannels = r.u16();
  if (canvasChannels < 3 || canvasChannels > 56) throw new PsdError('The PSD has an unsupported channel count.');
  const height = r.u32();
  const width = r.u32();
  const depth = r.u16();
  const colorMode = r.u16();
  if (depth !== 8 || colorMode !== 3) {
    throw new PsdError('Only 8-bit RGB PSD files are supported.');
  }
  if (width < 1 || height < 1 || width * height > MAX_PIXELS) {
    throw new PsdError('The PSD canvas is missing or too large.');
  }
  r.skip(r.u32());
  r.skip(r.u32());

  const layerAndMaskLength = r.u32();
  const sectionEnd = r.pos + layerAndMaskLength;
  if (layerAndMaskLength === 0 || sectionEnd > buffer.length) throw new PsdError('The PSD has no readable layer section.');
  const layerInfoLength = r.u32();
  if (layerInfoLength === 0) throw new PsdError('The PSD has no layers.');
  const count = Math.abs(r.i16());
  if (count < 1 || count > PSD_LIMITS.layers) throw new PsdError(`The PSD has more than ${PSD_LIMITS.layers} layers.`);

  /** @type {{ name: string, hidden: boolean, section: number, top: number, left: number, bottom: number, right: number, channels: { id: number, length: number }[] }[]} */
  const records = [];
  for (let i = 0; i < count; i += 1) {
    const top = r.i32();
    const left = r.i32();
    const bottom = r.i32();
    const right = r.i32();
    const nCh = r.u16();
    if (nCh < 1 || nCh > 56) throw new PsdError(`Layer record ${i} has an unsupported channel count.`);
    /** @type {{ id: number, length: number }[]} */
    const channels = [];
    for (let c = 0; c < nCh; c += 1) {
      const id = r.i16();
      const length = r.u32();
      if (length < 2) throw new PsdError(`Layer record ${i} has a channel that is too short to hold its compression.`);
      channels.push({ id, length });
    }
    if (r.ascii(4) !== '8BIM') throw new PsdError(`Layer record ${i} has a bad blend-mode signature.`);
    r.skip(4); // blend key
    r.skip(1); // opacity
    r.skip(1); // clipping
    const flags = r.u8();
    r.skip(1); // filler
    const hidden = (flags & 0x02) !== 0;
    const extraLength = r.u32();
    const extraEnd = r.pos + extraLength;
    if (extraEnd > sectionEnd) throw new PsdError(`Layer record ${i} extends past the layer section.`);
    r.skip(r.u32());
    r.skip(r.u32());
    const pascalLength = r.u8();
    const padded = Math.ceil((pascalLength + 1) / 4) * 4;
    const pascal = r.bytes(padded - 1);
    let name = pascalLength > 0 ? pascal.subarray(0, pascalLength).toString('latin1') : '';
    let section = 0;
    while (r.pos + 12 <= extraEnd) {
      const signature = r.ascii(4);
      if (signature !== '8BIM' && signature !== '8B64') throw new PsdError(`Layer record ${i} has a bad tagged-block signature.`);
      const key = r.ascii(4);
      const length = r.u32();
      const end = r.pos + length;
      if (end > extraEnd) throw new PsdError(`Layer record ${i} has a tagged block that overruns the record.`);
      if (key === 'luni') {
        const chars = r.u32();
        if (chars < 0 || chars > 1024) throw new PsdError(`Layer record ${i} has a name that is too long.`);
        name = Buffer.from(r.bytes(chars * 2)).swap16().toString('utf16le');
        r.pos = end;
      } else if (key === 'lsct') {
        section = r.u32();
        r.pos = end;
      } else {
        r.pos = end;
      }
    }
    r.pos = extraEnd;
    const lw = right - left;
    const lh = bottom - top;
    if (lw < 0 || lh < 0 || lw * lh > MAX_PIXELS) throw new PsdError(`Layer "${name}" has a rectangle that is too large.`);
    records.push({ name, hidden, section, top, left, bottom, right, channels });
  }

  /** @type {PsdCanvasLayer[]} */
  const layers = [];
  for (const rec of records) {
    const lw = rec.right - rec.left;
    const lh = rec.bottom - rec.top;
    /** @type {Map<number, Uint8Array>} */
    const planes = new Map();
    for (const channel of rec.channels) {
      const start = r.pos;
      const compression = r.u16();
      const plane = lw === 0 || lh === 0
        ? new Uint8Array(0)
        : decodePlane(r, compression, lw, lh);
      const consumed = r.pos - start;
      if (consumed > channel.length) {
        throw new PsdError(`Layer "${rec.name}" channel overran its declared length.`);
      }
      r.pos = start + channel.length;
      planes.set(channel.id, plane);
    }
    layers.push({
      name: rec.name,
      hidden: rec.hidden,
      section: rec.section,
      data: placeOnCanvas(width, height, rec, planes),
    });
  }
  return { width, height, layers };
}

/**
 * Rebuild groups from canvas records. Records are bottom of the stack first,
 * matching `readPsdLayerTree`. Section 3 opens a group; 1 or 2 closes it.
 * @param {PsdCanvases} decoded
 * @returns {PsdCanvasNode[]}
 */
export function groupPsdCanvasLayers(decoded) {
  /** @type {PsdCanvasNode[]} */
  const top = [];
  /** @type {PsdCanvasNode[][]} */
  const open = [];
  for (const layer of decoded.layers) {
    const current = open.length > 0 ? /** @type {PsdCanvasNode[]} */ (open[open.length - 1]) : top;
    if (layer.section === 3) {
      open.push([]);
    } else if (layer.section === 1 || layer.section === 2) {
      const children = open.pop();
      if (!children) throw new PsdError(`Group "${layer.name}" closes without a matching start.`);
      const parent = open.length > 0 ? /** @type {PsdCanvasNode[]} */ (open[open.length - 1]) : top;
      parent.push({ kind: 'group', name: layer.name, hidden: layer.hidden, children });
    } else {
      current.push({ kind: 'layer', name: layer.name, hidden: layer.hidden, data: layer.data });
    }
  }
  if (open.length > 0) throw new PsdError('The PSD has a layer group that is never closed.');
  return top;
}

/**
 * @param {Reader} r
 * @param {number} compression
 * @param {number} width
 * @param {number} height
 */
function decodePlane(r, compression, width, height) {
  const n = width * height;
  if (compression === 0) {
    return new Uint8Array(r.bytes(n));
  }
  if (compression !== 1) {
    throw new PsdError(`Unsupported PSD channel compression ${compression}; only raw and RLE are read.`);
  }
  /** @type {number[]} */
  const rows = [];
  for (let y = 0; y < height; y += 1) rows.push(r.u16());
  const out = new Uint8Array(n);
  let o = 0;
  for (let y = 0; y < height; y += 1) {
    const end = r.pos + rows[y];
    r.need(rows[y]);
    let x = 0;
    while (r.pos < end) {
      const flag = r.buf.readInt8(r.pos);
      r.pos += 1;
      if (flag >= 0) {
        const count = flag + 1;
        if (x + count > width || r.pos + count > end) throw new PsdError('PSD RLE row overruns the layer.');
        out.set(r.buf.subarray(r.pos, r.pos + count), o);
        r.pos += count;
        o += count;
        x += count;
      } else if (flag > -128) {
        const count = 1 - flag;
        if (x + count > width || r.pos >= end) throw new PsdError('PSD RLE row overruns the layer.');
        const value = r.buf[r.pos];
        r.pos += 1;
        out.fill(value, o, o + count);
        o += count;
        x += count;
      }
    }
    if (x !== width) throw new PsdError('PSD RLE row does not fill the layer width.');
    r.pos = end;
  }
  return out;
}

/**
 * @param {number} canvasW
 * @param {number} canvasH
 * @param {{ top: number, left: number, right: number, bottom: number }} rect
 * @param {Map<number, Uint8Array>} planes
 */
function placeOnCanvas(canvasW, canvasH, rect, planes) {
  const out = new Uint8Array(canvasW * canvasH * 4);
  const lw = rect.right - rect.left;
  const lh = rect.bottom - rect.top;
  if (lw === 0 || lh === 0) return out;
  const red = planes.get(0);
  const green = planes.get(1);
  const blue = planes.get(2);
  const alpha = planes.get(-1);
  if (!red || !green || !blue) throw new PsdError('A layer is missing red, green, or blue.');
  for (let y = 0; y < lh; y += 1) {
    const cy = rect.top + y;
    if (cy < 0 || cy >= canvasH) continue;
    for (let x = 0; x < lw; x += 1) {
      const cx = rect.left + x;
      if (cx < 0 || cx >= canvasW) continue;
      const s = y * lw + x;
      const d = (cy * canvasW + cx) * 4;
      out[d] = red[s];
      out[d + 1] = green[s];
      out[d + 2] = blue[s];
      out[d + 3] = alpha ? alpha[s] : 255;
    }
  }
  return out;
}
