// @ts-check
// Sandboxed worker for an untrusted PSD. The parent grants read permission only
// for this file, the PSD readers, and the uploaded PSD. Stdout is one JSON
// document: the requested top-level group's layers, cropped to visible pixels.
import { readFileSync } from 'node:fs';
import { PsdError, groupPsdCanvasLayers, readPsdLayerCanvases } from './psd-rgba.js';

const file = process.argv[2];
const groupName = process.argv[3];

/**
 * @param {Uint8Array} data
 * @param {number} width
 * @param {number} height
 */
function cropVisible(data, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const rgba = Buffer.alloc(cropW * cropH * 4);
  for (let y = 0; y < cropH; y += 1) {
    const src = ((minY + y) * width + minX) * 4;
    rgba.set(data.subarray(src, src + cropW * 4), y * cropW * 4);
  }
  return { x: minX, y: minY, width: cropW, height: cropH, rgba: rgba.toString('base64') };
}

/**
 * A layer's own visibility flag is kept. Group markers in these files set the
 * same bit for every folder, so a group's flag does not hide its layers.
 * @param {import('./psd-rgba.js').PsdCanvasNode[]} nodes
 * @param {any[]} out
 */
function collectLayers(nodes, out) {
  for (const node of nodes) {
    if (node.kind === 'group') {
      collectLayers(node.children, out);
      continue;
    }
    out.push({ node, hidden: node.hidden === true });
  }
}

try {
  const decoded = readPsdLayerCanvases(readFileSync(file));
  const nodes = groupPsdCanvasLayers(decoded);
  /** @type {import('./psd-rgba.js').PsdCanvasGroup | null} */
  let group = null;
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i];
    if (node.kind === 'group' && node.name === groupName) {
      group = node;
      break;
    }
  }
  if (!group) {
    process.stdout.write(JSON.stringify({
      ok: false,
      code: 'psd.group-unknown',
      message: `The PSD has no top-level group ${JSON.stringify(groupName)}.`,
    }));
  } else {
    /** @type {{ node: import('./psd-rgba.js').PsdCanvasLeaf, hidden: boolean }[]} */
    const leaves = [];
    collectLayers(group.children, leaves);
    const layers = leaves.map(({ node, hidden }) => {
      const crop = cropVisible(node.data, decoded.width, decoded.height);
      return {
        name: node.name,
        hidden,
        pixels: crop,
      };
    });
    process.stdout.write(JSON.stringify({
      ok: true,
      width: decoded.width,
      height: decoded.height,
      layers,
    }));
  }
} catch (error) {
  const message = error instanceof Error ? error.message : 'The PSD could not be decoded.';
  const code = error instanceof PsdError && /compression/i.test(message)
    ? 'psd.compression'
    : 'psd.unreadable';
  process.stdout.write(JSON.stringify({
    ok: false,
    code,
    message: message.slice(0, 500),
  }));
}
