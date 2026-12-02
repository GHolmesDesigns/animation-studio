// @ts-check
// Builds a small 8-bit RGB PSD with raw (or deliberately refused) channel data
// so studio import tests can exercise the pixel reader without a real file.

const u16 = (/** @type {number} */ n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const i16 = (/** @type {number} */ n) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
const u32 = (/** @type {number} */ n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const i32 = (/** @type {number} */ n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const block = (/** @type {string} */ key, /** @type {Buffer} */ data) => Buffer.concat([
  Buffer.from('8BIM'), Buffer.from(key), u32(data.length), data,
]);

/**
 * @param {{ name: string, rect: { top: number, left: number, bottom: number, right: number }, section?: number, hidden?: boolean, channels: { id: number, length: number }[] }} spec
 */
function record(spec) {
  const unicode = Buffer.from(spec.name, 'utf16le').swap16();
  /** @type {Buffer[]} */
  const blocks = [block('luni', Buffer.concat([u32(spec.name.length), unicode]))];
  if (spec.section) blocks.push(block('lsct', u32(spec.section)));
  const pascal = Buffer.from([
    Math.min(spec.name.length, 255),
    ...Buffer.from(spec.name, 'latin1').subarray(0, 255),
  ]);
  const padded = Buffer.concat([pascal, Buffer.alloc((4 - (pascal.length % 4)) % 4)]);
  const extra = Buffer.concat([u32(0), u32(0), padded, ...blocks]);
  const channelInfo = Buffer.concat(spec.channels.map((channel) => Buffer.concat([
    i16(channel.id), u32(channel.length),
  ])));
  return Buffer.concat([
    i32(spec.rect.top), i32(spec.rect.left), i32(spec.rect.bottom), i32(spec.rect.right),
    u16(spec.channels.length),
    channelInfo,
    Buffer.from('8BIMnorm'),
    Buffer.from([255, 0, spec.hidden ? 0x02 : 0, 0]),
    u32(extra.length),
    extra,
  ]);
}

/**
 * @param {Uint8Array} rgba width * height * 4
 * @param {number} width
 * @param {number} height
 * @param {number} compression
 */
function channelBytes(rgba, width, height, compression) {
  const n = width * height;
  if (n === 0) {
    return {
      channels: [{ id: -1, length: 2 }],
      data: u16(0),
    };
  }
  if (compression !== 0) {
    const payload = Buffer.concat([u16(compression), Buffer.from([0, 1, 2, 3])]);
    return {
      channels: [0, 1, 2, -1].map((id) => ({ id, length: payload.length })),
      data: Buffer.concat([payload, payload, payload, payload]),
    };
  }
  /** @type {Buffer[]} */
  const planes = [];
  for (const offset of [0, 1, 2, 3]) {
    const plane = Buffer.alloc(n);
    for (let i = 0; i < n; i += 1) plane[i] = rgba[i * 4 + offset];
    planes.push(Buffer.concat([u16(0), plane]));
  }
  const length = 2 + n;
  return {
    channels: [
      { id: 0, length },
      { id: 1, length },
      { id: 2, length },
      { id: -1, length },
    ],
    data: Buffer.concat(planes),
  };
}

/**
 * @param {{
 *   name: string,
 *   rect?: { top: number, left: number, bottom: number, right: number },
 *   rgba?: Uint8Array,
 *   hidden?: boolean,
 *   compression?: number,
 *   children?: LayerSpec[],
 * }} spec
 */
function flatten(spec, /** @type {{ rec: any, data: Buffer }[]} */ out) {
  if (spec.children) {
    const rect = spec.rect ?? { top: 0, left: 0, bottom: 0, right: 0 };
    const empty = channelBytes(new Uint8Array(0), 0, 0, 0);
    out.push({
      rec: {
        name: '</Layer group>',
        rect: { top: 0, left: 0, bottom: 0, right: 0 },
        section: 3,
        channels: empty.channels,
      },
      data: empty.data,
    });
    for (const child of spec.children) flatten(child, out);
    const closer = channelBytes(new Uint8Array(0), 0, 0, 0);
    out.push({
      rec: {
        name: spec.name,
        rect,
        section: 1,
        hidden: spec.hidden === true,
        channels: closer.channels,
      },
      data: closer.data,
    });
    return;
  }
  const rect = spec.rect ?? { top: 0, left: 0, bottom: 0, right: 0 };
  const width = rect.right - rect.left;
  const height = rect.bottom - rect.top;
  const rgba = spec.rgba ?? new Uint8Array(Math.max(0, width) * Math.max(0, height) * 4);
  const packed = channelBytes(rgba, Math.max(0, width), Math.max(0, height), spec.compression ?? 0);
  out.push({
    rec: {
      name: spec.name,
      rect,
      hidden: spec.hidden === true,
      channels: packed.channels,
    },
    data: packed.data,
  });
}

/**
 * @typedef {{
 *   name: string,
 *   rect?: { top: number, left: number, bottom: number, right: number },
 *   rgba?: Uint8Array,
 *   hidden?: boolean,
 *   compression?: number,
 *   children?: LayerSpec[],
 * }} LayerSpec
 */

/**
 * `nodes` is bottom of the stack first. A node with `children` is a group.
 * `compression` other than 0 writes a channel the pixel reader refuses.
 * @param {{
 *   width?: number,
 *   height?: number,
 *   depth?: number,
 *   colorMode?: number,
 *   version?: number,
 *   nodes: LayerSpec[],
 * }} spec
 */
export function buildRgbaPsd(spec) {
  /** @type {{ rec: any, data: Buffer }[]} */
  const flat = [];
  for (const node of spec.nodes) flatten(node, flat);
  const records = Buffer.concat(flat.map((item) => record(item.rec)));
  const pixels = Buffer.concat(flat.map((item) => item.data));
  const layerInfo = Buffer.concat([i16(flat.length), records, pixels]);
  const layerAndMask = Buffer.concat([u32(layerInfo.length), layerInfo]);
  const width = spec.width ?? 1920;
  const height = spec.height ?? 1080;
  return Buffer.concat([
    Buffer.from('8BPS'),
    u16(spec.version ?? 1),
    Buffer.alloc(6),
    u16(3),
    u32(height),
    u32(width),
    u16(spec.depth ?? 8),
    u16(spec.colorMode ?? 3),
    u32(0),
    u32(0),
    u32(layerAndMask.length),
    layerAndMask,
  ]);
}

/** Opaque RGBA block. */
export function solidRgba(width, height, r, g, b, a = 255) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return data;
}

/**
 * Committed studio fixture: two top-level groups, numbered and unnumbered
 * layers, and one hidden layer. Canvas is the studio's 1920×1080.
 */
export function studioTwoGroupPsd() {
  const dot = (x, y, rgba) => ({
    rect: { top: y, left: x, bottom: y + 4, right: x + 4 },
    rgba,
  });
  return buildRgbaPsd({
    nodes: [
      {
        name: 'Closing',
        children: [
          { name: '03-end', ...dot(40, 20, solidRgba(4, 4, 0, 0, 0)) },
        ],
      },
      {
        name: 'Opening',
        children: [
          { name: '02-title', ...dot(10, 12, solidRgba(4, 4, 200, 16, 16)) },
          { name: 'note', ...dot(20, 12, solidRgba(4, 4, 16, 16, 200)) },
          { name: '01-mark', hidden: true, ...dot(30, 12, solidRgba(4, 4, 16, 180, 16)) },
        ],
      },
    ],
  });
}
