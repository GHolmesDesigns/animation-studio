#!/usr/bin/env node
// Regenerates fixtures/prepared-scene/ — an original, synthetic prepared scene
// (a desk, a laptop outline and loose cards). It contains no studio or client artwork.
// Usage: node scripts/build-prepared-scene-fixture.mjs [output-folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const W = 320;
const H = 180;

/** CRC-32 for PNG chunks. */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
};

/** Encode RGBA pixels (Uint8Array W*H*4) as a PNG. */
export function encodePng(pixels, width = W, height = H) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    Buffer.from(pixels.buffer, pixels.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const canvas = () => new Uint8Array(W * H * 4);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function rect(px, x0, y0, x1, y1, color, fill) {
  const [r, g, b] = hex(color);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const edge = x === x0 || x === x1 || y === y0 || y === y1;
      if (fill || edge) px.set([r, g, b, 255], (y * W + x) * 4);
    }
  }
}

const INK = '#1F2933';
const PAPER = '#F5F0E6';
const CARD = '#D9A441';

const desk = canvas();
rect(desk, 0, 140, W - 1, H - 1, PAPER, true);
rect(desk, 0, 140, W - 1, 140, INK, false);

const laptop = canvas();
rect(laptop, 90, 60, 230, 130, INK, false);
rect(laptop, 70, 130, 250, 139, INK, false);

const cards = canvas();
rect(cards, 200, 112, 260, 138, CARD, true);
rect(cards, 200, 112, 260, 138, INK, false);
rect(cards, 215, 118, 275, 140, CARD, true);
rect(cards, 215, 118, 275, 140, INK, false);

const reference = canvas();
for (const layer of [desk, laptop, cards]) {
  for (let i = 0; i < reference.length; i += 4) if (layer[i + 3] > 0) reference.set(layer.subarray(i, i + 4), i);
}

const manifest = {
  schemaVersion: 1,
  sceneId: 'fixture-desk-and-cards',
  name: 'Desk, laptop and cards (original fixture)',
  canvas: { width: W, height: H },
  colorRoles: { 'ink.primary': INK, 'fill.paper': PAPER, 'fill.card': CARD },
  reference: { file: 'reference.png' },
  layers: [
    { id: 'lyr_desk', name: 'Desk', file: 'layers/desk.png' },
    { id: 'lyr_laptop', name: 'Laptop', file: 'layers/laptop.png' },
    { id: 'lyr_cards', name: 'Loose cards', file: 'layers/cards.png' },
  ],
  paths: [
    { id: 'pth_desk_edge', layerId: 'lyr_desk', type: 'polyline', pass: 'ink', colorRole: 'ink.primary', points: [[0, 140], [319, 140]] },
    { id: 'pth_laptop_screen', layerId: 'lyr_laptop', type: 'polyline', pass: 'ink', colorRole: 'ink.primary', points: [[90, 60], [230, 60], [230, 130], [90, 130], [90, 60]] },
    { id: 'pth_laptop_base', layerId: 'lyr_laptop', type: 'polyline', pass: 'ink', colorRole: 'ink.primary', points: [[70, 130], [250, 130], [250, 139], [70, 139], [70, 130]] },
    { id: 'pth_card_a_outline', layerId: 'lyr_cards', type: 'polyline', pass: 'ink', colorRole: 'ink.primary', points: [[200, 112], [260, 112], [260, 138], [200, 138], [200, 112]] },
    { id: 'pth_card_b_outline', layerId: 'lyr_cards', type: 'polyline', pass: 'ink', colorRole: 'ink.primary', points: [[215, 118], [275, 118], [275, 140], [215, 140], [215, 118]] },
    { id: 'pth_card_a_fill', layerId: 'lyr_cards', type: 'polyline', pass: 'fill', colorRole: 'fill.card', points: [[202, 114], [258, 114], [258, 136], [202, 136]] },
  ],
  // Draw order is independent of stacking: the laptop is drawn before the cards
  // that sit above it in the stack.
  drawOrder: [
    'pth_desk_edge',
    'pth_laptop_screen',
    'pth_laptop_base',
    'pth_card_a_outline',
    'pth_card_b_outline',
    'pth_card_a_fill',
  ],
};

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'prepared-scene'));
mkdirSync(join(out, 'layers'), { recursive: true });
writeFileSync(join(out, 'reference.png'), encodePng(reference));
writeFileSync(join(out, 'layers', 'desk.png'), encodePng(desk));
writeFileSync(join(out, 'layers', 'laptop.png'), encodePng(laptop));
writeFileSync(join(out, 'layers', 'cards.png'), encodePng(cards));
writeFileSync(join(out, 'handoff.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote prepared scene fixture to ${out}`);
