// @ts-check
// Sandboxed worker for fill-sweep analysis on untrusted layer PNGs. The parent
// (propose-fill-sweeps.js) starts this process with read-only permissions, a
// time/heap/output cap, and no inherited environment. Stdin is one JSON
// document; stdout is one JSON document. No files are opened.
import { decodePng } from './png-decode.js';
import { analyzeFillSweeps } from './fill-sweep.js';

/** @type {Buffer[]} */
const chunks = [];
process.stdin.on('data', (c) => chunks.push(c));
process.stdin.on('end', () => {
  /** @type {unknown} */
  let result;
  try {
    const raw = Buffer.concat(chunks).toString('utf8');
    /** @type {any} */
    const msg = JSON.parse(raw);
    if (typeof msg !== 'object' || msg === null || typeof msg.pngBase64 !== 'string') {
      result = { ok: false, code: 'processing.invalid-output', message: 'The fill-sweep worker expected a JSON body with pngBase64.' };
    } else {
      const png = Buffer.from(msg.pngBase64, 'base64');
      const bitmap = decodePng(png);
      const data = bitmap.channels === 4
        ? bitmap.data
        : (() => {
          const rgba = new Uint8Array(bitmap.width * bitmap.height * 4);
          for (let i = 0, j = 0; i < bitmap.width * bitmap.height; i += 1, j += 3) {
            rgba[i * 4] = bitmap.data[j];
            rgba[i * 4 + 1] = bitmap.data[j + 1];
            rgba[i * 4 + 2] = bitmap.data[j + 2];
            rgba[i * 4 + 3] = 255;
          }
          return rgba;
        })();
      result = analyzeFillSweeps({
        width: bitmap.width,
        height: bitmap.height,
        data,
        channels: 4,
        inkPaths: Array.isArray(msg.inkPaths) ? msg.inkPaths : [],
        inkBrushDiameterPx: msg.inkBrushDiameterPx,
        minAreaPx: msg.minAreaPx,
        fillBrushDiameterPx: msg.fillBrushDiameterPx,
        spacingPx: msg.spacingPx,
      });
    }
  } catch (e) {
    result = {
      ok: false,
      code: 'input.corrupt',
      message: `The layer PNG could not be analysed: ${/** @type {Error} */ (e).message}.`,
    };
  }
  process.stdout.write(JSON.stringify(result));
});
