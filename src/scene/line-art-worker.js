// @ts-check
// Sandboxed worker for untrusted line-art images. Run by propose-paths.js in a
// child process that has no file-system write, no child-process and no worker
// permission (see sandbox.js). It reads PNG bytes on stdin and writes one JSON
// document to stdout; it opens no files and makes no network calls.
import { analyzeLineArt } from './line-art.js';
import { decodePng } from './png-decode.js';

/** @type {Buffer[]} */
const chunks = [];
process.stdin.on('data', (c) => chunks.push(c));
process.stdin.on('end', () => {
  /** @type {unknown} */
  let result;
  try {
    result = analyzeLineArt(decodePng(Buffer.concat(chunks)));
  } catch (e) {
    result = { ok: false, code: 'input.corrupt', message: `The PNG could not be decoded: ${/** @type {Error} */ (e).message}.` };
  }
  process.stdout.write(JSON.stringify(result));
});
