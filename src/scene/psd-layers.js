// @ts-check
// Read-only reader for the layer tree of a Photoshop PSD. It parses the header
// and the layer records only (names, rectangles, group markers); pixel data is
// never decoded. The file is external input: every read is bounds-checked and a
// malformed file raises PsdError instead of returning a guess.

export class PsdError extends Error {}

export const PSD_LIMITS = Object.freeze({ fileBytes: 512 * 1024 * 1024, layers: 5000 });

/**
 * @typedef {{ left: number, top: number, right: number, bottom: number }} PsdRect
 * @typedef {{ kind: 'layer', name: string, rect: PsdRect }} PsdLayer
 * @typedef {{ kind: 'group', name: string, rect: PsdRect, children: PsdNode[] }} PsdGroup
 * @typedef {PsdLayer | PsdGroup} PsdNode
 * @typedef {{ width: number, height: number, nodes: PsdNode[] }} PsdTree
 */

class Reader {
  /** @param {Buffer} buf @param {number} [pos] */
  constructor(buf, pos = 0) {
    this.buf = buf;
    this.pos = pos;
  }

  /** @param {number} n */
  need(n) {
    if (n < 0 || this.pos + n > this.buf.length) throw new PsdError('The PSD ends unexpectedly; the file is truncated or corrupt.');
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
 * @param {Buffer} buffer contents of a .psd file
 * @returns {PsdTree} top-level nodes, bottom of the stack first
 */
export function readPsdLayerTree(buffer) {
  if (buffer.length > PSD_LIMITS.fileBytes) throw new PsdError('The PSD is larger than the supported size limit.');
  const r = new Reader(buffer);
  if (r.ascii(4) !== '8BPS') throw new PsdError('The file is not a Photoshop PSD (missing 8BPS signature).');
  const version = r.u16();
  if (version !== 1) throw new PsdError(`Unsupported PSD version ${version}; only standard PSD files (not PSB) are read.`);
  r.skip(6 + 2); // reserved, channel count
  const height = r.u32();
  const width = r.u32();
  r.skip(2 + 2); // depth, color mode
  r.skip(r.u32()); // color mode data
  r.skip(r.u32()); // image resources

  const layerAndMaskLength = r.u32();
  const sectionEnd = r.pos + layerAndMaskLength;
  if (layerAndMaskLength === 0 || sectionEnd > buffer.length) throw new PsdError('The PSD has no readable layer section.');
  const layerInfoLength = r.u32();
  if (layerInfoLength === 0) throw new PsdError('The PSD has no layers.');
  const count = Math.abs(r.i16());
  if (count > PSD_LIMITS.layers) throw new PsdError(`The PSD has more than ${PSD_LIMITS.layers} layers.`);

  /** @type {{ name: string, rect: PsdRect, section: number }[]} */
  const records = [];
  for (let i = 0; i < count; i += 1) {
    const top = r.i32();
    const left = r.i32();
    const bottom = r.i32();
    const right = r.i32();
    const channels = r.u16();
    r.skip(channels * 6);
    if (r.ascii(4) !== '8BIM') throw new PsdError(`Layer record ${i} has a bad blend-mode signature.`);
    r.skip(4 + 4); // blend key, opacity/clipping/flags/filler
    const extraLength = r.u32();
    const extraEnd = r.pos + extraLength;
    if (extraEnd > sectionEnd) throw new PsdError(`Layer record ${i} extends past the layer section.`);
    r.skip(r.u32()); // layer mask data
    r.skip(r.u32()); // blending ranges
    const pascalLength = r.u8();
    r.skip(Math.ceil((pascalLength + 1) / 4) * 4 - 1); // padded to a multiple of 4 including the length byte
    let name = '';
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
        name = Buffer.from(r.bytes(chars * 2)).swap16().toString('utf16le');
      } else if (key === 'lsct') {
        section = r.u32();
      }
      r.pos = end;
    }
    r.pos = extraEnd;
    records.push({ name, rect: { left, top, right, bottom }, section });
  }

  // Records run bottom-to-top. A section divider (3) opens a group going up the
  // stack; the group's own record (1 or 2) closes it.
  /** @type {PsdNode[]} */
  const top = [];
  /** @type {PsdNode[][]} */
  const open = [];
  for (const rec of records) {
    const current = open.length > 0 ? /** @type {PsdNode[]} */ (open[open.length - 1]) : top;
    if (rec.section === 3) {
      open.push([]);
    } else if (rec.section === 1 || rec.section === 2) {
      const children = open.pop();
      if (!children) throw new PsdError(`Group "${rec.name}" closes without a matching start.`);
      const parent = open.length > 0 ? /** @type {PsdNode[]} */ (open[open.length - 1]) : top;
      parent.push({ kind: 'group', name: rec.name, rect: rec.rect, children });
    } else {
      current.push({ kind: 'layer', name: rec.name, rect: rec.rect });
    }
  }
  if (open.length > 0) throw new PsdError('The PSD has a layer group that is never closed.');
  return { width, height, nodes: top };
}
