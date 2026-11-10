// Test support: builds a minimal PSD containing only a header and layer records
// (no pixel data), which is all the layer-tree reader looks at.

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const i16 = (n) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const block = (key, data) => Buffer.concat([Buffer.from('8BIM'), Buffer.from(key), u32(data.length), data]);

function record({ name, rect, section = 0 }) {
  const unicode = Buffer.from(name, 'utf16le').swap16();
  const blocks = [block('luni', Buffer.concat([u32(name.length), unicode]))];
  if (section) blocks.push(block('lsct', u32(section)));
  const pascal = Buffer.from([Math.min(name.length, 255), ...Buffer.from(name, 'latin1').subarray(0, 255)]);
  const padded = Buffer.concat([pascal, Buffer.alloc((4 - (pascal.length % 4)) % 4)]);
  const extra = Buffer.concat([u32(0), u32(0), padded, ...blocks]);
  return Buffer.concat([
    i32(rect.top), i32(rect.left), i32(rect.bottom), i32(rect.right),
    u16(0), Buffer.from('8BIMnorm'), Buffer.from([255, 0, 0, 0]), u32(extra.length), extra,
  ]);
}

/**
 * `nodes` is bottom-of-stack first; a group is { name, rect, children } with children bottom first.
 * @param {{ width: number, height: number, nodes: any[] }} spec
 */
export function buildPsd({ width, height, nodes }) {
  const records = [];
  const walk = (list) => {
    for (const n of list) {
      if (n.children) {
        records.push({ name: '</Layer group>', rect: { top: 0, left: 0, bottom: 0, right: 0 }, section: 3 });
        walk(n.children);
        records.push({ name: n.name, rect: n.rect, section: 1 });
      } else records.push({ name: n.name, rect: n.rect });
    }
  };
  walk(nodes);
  const layerInfo = Buffer.concat([i16(records.length), ...records.map(record)]);
  const layerAndMask = Buffer.concat([u32(layerInfo.length), layerInfo]);
  return Buffer.concat([
    Buffer.from('8BPS'), u16(1), Buffer.alloc(6), u16(3), u32(height), u32(width), u16(8), u16(3),
    u32(0), u32(0), u32(layerAndMask.length), layerAndMask,
  ]);
}
