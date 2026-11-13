// @ts-check
// Minimal 8-bit RGB PSD writer for hand-intake tests. Raw channel data only.

/**
 * @param {{ width: number, height: number, layers: ReadonlyArray<{ name: string, data: Uint8Array }> }} doc
 * @returns {Buffer}
 */
export function writeHandPsd(doc) {
  const { width, height, layers } = doc;
  /** @type {Buffer[]} */
  const records = [];
  /** @type {Buffer[]} */
  const planes = [];
  for (const layer of layers) {
    const written = writeLayer(layer.name, layer.data, width, height);
    records.push(written.record);
    planes.push(written.planes);
  }
  const info = Buffer.concat([i16(layers.length), ...records, ...planes]);
  const section = Buffer.concat([u32(info.length), info]);
  return Buffer.concat([
    Buffer.from('8BPS', 'latin1'),
    u16(1),
    Buffer.alloc(6),
    u16(4),
    u32(height),
    u32(width),
    u16(8),
    u16(3),
    u32(0),
    u32(0),
    u32(section.length),
    section,
  ]);
}

/**
 * @param {string} name
 * @param {Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 */
function writeLayer(name, rgba, width, height) {
  const n = width * height;
  /** @type {Buffer[]} */
  const channelInfos = [];
  /** @type {Buffer[]} */
  const channelData = [];
  for (const id of [-1, 0, 1, 2]) {
    const raw = Buffer.alloc(2 + n);
    raw.writeUInt16BE(0, 0);
    for (let i = 0; i < n; i += 1) {
      const px = i * 4;
      raw[2 + i] = id === -1 ? rgba[px + 3] : rgba[px + id];
    }
    channelInfos.push(Buffer.concat([i16(id), u32(raw.length)]));
    channelData.push(raw);
  }
  const extra = Buffer.concat([u32(0), u32(0), nameBlock(name)]);
  const record = Buffer.concat([
    i32(0), i32(0), i32(height), i32(width),
    u16(4),
    ...channelInfos,
    Buffer.from('8BIMnorm', 'latin1'),
    Buffer.from([255, 0, 0, 0]),
    u32(extra.length),
    extra,
  ]);
  return { record, planes: Buffer.concat(channelData) };
}

/** @param {string} name */
function nameBlock(name) {
  const ascii = Buffer.from(name, 'ascii');
  const pascalLen = 1 + ascii.length;
  const padded = Math.ceil(pascalLen / 4) * 4;
  const pascal = Buffer.alloc(padded);
  pascal[0] = ascii.length;
  ascii.copy(pascal, 1);
  const utf = Buffer.from(name, 'utf16le').swap16();
  const luniBody = Buffer.concat([u32(name.length), utf]);
  return Buffer.concat([
    pascal,
    Buffer.from('8BIMluni', 'latin1'),
    u32(luniBody.length),
    luniBody,
  ]);
}

/** @param {number} n */
function u16(n) { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; }
/** @param {number} n */
function i16(n) { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; }
/** @param {number} n */
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }
/** @param {number} n */
function i32(n) { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; }
