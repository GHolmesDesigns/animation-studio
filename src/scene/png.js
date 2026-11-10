// @ts-check
// Minimal PNG structure check. The importer only needs to know that a prepared
// component is a complete PNG and how large it is; it never decodes pixels.

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IEND = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);

/**
 * @param {Buffer} buffer
 * @returns {{ ok: true, width: number, height: number } | { ok: false, reason: string }}
 */
export function readPngHeader(buffer) {
  if (buffer.length < 8 + 25 + IEND.length) return { ok: false, reason: 'file is too short to be a PNG' };
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) return { ok: false, reason: 'file does not start with the PNG signature' };
  if (buffer.readUInt32BE(8) !== 13 || buffer.toString('latin1', 12, 16) !== 'IHDR') {
    return { ok: false, reason: 'first PNG chunk is not a valid IHDR' };
  }
  if (!buffer.subarray(buffer.length - IEND.length).equals(IEND)) {
    return { ok: false, reason: 'PNG is truncated (no IEND chunk)' };
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width === 0 || height === 0) return { ok: false, reason: 'PNG has a zero dimension' };
  return { ok: true, width, height };
}
