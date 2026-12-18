// @ts-check
// The studio's one hand (decision 0086). Read from a git-ignored `hand/` folder
// or the file named by STUDIO_HAND, checked once by decision 0034's intake, and
// reused for every preview frame and export. The reach rule and the rest point
// follow each project's frame size (decision 0101).
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DEFAULT_FRAME_SIZE } from '../scene/frame-sizes.js';
import { handReachError, handRest } from '../scene/hand-asset.js';
import { loadPenAsset } from '../scene/pen.js';
import { studioError } from './paths.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('../scene/frame-sizes.js').FrameSize} FrameSize
 * @typedef {{ id: string, path: string, files: string[], pen: import('../scene/pen.js').PenSprite }} LoadedHand
 * @typedef {LoadedHand & { shortArm: StudioError | null }} StudioHand
 *   pen rests outside the asked frame. shortArm is set when the arm does not
 *   reach that frame's edge: preview still draws the hand, export refuses it.
 * @typedef {{ ok: true, hand: StudioHand | null } | { ok: false, errors: StudioError[] }} HandResolution
 * @typedef {{ ok: true, hand: LoadedHand | null, report: import('../scene/hand-asset.js').HandReport | null }
 *   | { ok: false, errors: StudioError[] }} HandLoad
 */

const PNG_PART = /^(.*)-(arm|tip|shadow)\.png$/i;

/**
 * Describe the hand files a path or folder names, without loading them.
 * @param {string} entry a hand PSD, or any one file of a PNG trio
 * @returns {{ id: string, path: string, files: string[] }}
 */
function handFiles(entry) {
  const name = basename(entry);
  const dir = dirname(entry);
  const part = PNG_PART.exec(name);
  if (!part) return { id: name.replace(/\.psd$/i, ''), path: entry, files: [entry] };
  const id = part[1];
  const files = ['arm', 'tip', 'shadow']
    .map((role) => join(dir, `${id}-${role}.png`))
    .filter((file) => existsSync(file));
  return { id, path: join(dir, `${id}-arm.png`), files };
}

/**
 * Find the hand in a folder. More than one hand is refused.
 * @param {string} handDir
 * @returns {{ ok: true, entry: { id: string, path: string, files: string[] } | null } | { ok: false, errors: StudioError[] }}
 */
function scanHandDir(handDir) {
  if (!existsSync(handDir) || !statSync(handDir).isDirectory()) return { ok: true, entry: null };
  const found = readdirSync(handDir)
    .filter((name) => /\.psd$/i.test(name) || PNG_PART.test(name))
    .sort();
  /** @type {Map<string, string[]>} */
  const byId = new Map();
  for (const name of found) {
    const part = PNG_PART.exec(name);
    const id = part ? part[1] : name.replace(/\.psd$/i, '');
    byId.set(id, [...(byId.get(id) ?? []), name]);
  }
  if (byId.size === 0) return { ok: true, entry: null };
  if (byId.size > 1) {
    return {
      ok: false,
      errors: [studioError(
        'hand.multiple',
        '/hand',
        `The hand folder holds more than one hand. Keep one. Files found: ${found.join(', ')}.`,
      )],
    };
  }
  const names = [...byId.values()][0];
  const first = names.find((n) => /\.psd$/i.test(n)) ?? names.find((n) => /-arm\.png$/i.test(n)) ?? names[0];
  return { ok: true, entry: handFiles(join(handDir, first)) };
}

/**
 * @param {string} id
 * @param {{ code: string, path: string, message: string }} error
 */
function refusal(id, error) {
  return studioError(error.code, error.path, `The hand "${id}" was refused: ${error.message}`);
}

/** Read each hand file once and bind the cache key to those exact bytes.
 * @param {string[]} files */
function handSources(files) {
  const sources = files.map((file) => ({ file, bytes: readFileSync(file) }));
  const key = createHash('sha256');
  for (const source of sources) key.update(source.file).update('\0').update(createHash('sha256').update(source.bytes).digest());
  return { key: key.digest('hex'), sources };
}

/** Content identity of the resolved pen actually sent to the renderer.
 * @param {HandResolution | undefined} hand */
export function handContentIdentity(hand) {
  if (hand === undefined) return 'unconfigured';
  if (!hand.ok) return JSON.stringify(['refused', hand.errors]);
  if (hand.hand === null) return 'default';
  const pen = hand.hand.pen;
  return createHash('sha256').update(JSON.stringify([
    pen.sha256, pen.width, pen.height, pen.tipAnchor, pen.rest, pen.liftOffset, pen.scale,
    pen.shadow && [pen.shadow.sha256, pen.shadow.width, pen.shadow.height],
  ])).digest('hex');
}

/**
 * One store per studio server. `resolve(size)` checks the hand file content and reloads
 * only when they changed; frames between changes reuse the one loaded hand,
 * whatever their size.
 * @param {{
 *   handPath?: string | null,
 *   handDir: string,
 *   load?: typeof loadPenAsset,
 * }} options
 */
export function createHandStore(options) {
  const load = options.load ?? loadPenAsset;
  /** @type {{ key: string, result: HandLoad } | null} */
  let cached = null;

  /** @returns {HandLoad} */
  function loadHand() {
    /** @type {{ id: string, path: string, files: string[] } | null} */
    let entry;
    if (typeof options.handPath === 'string' && options.handPath.trim() !== '') {
      const named = resolve(options.handPath);
      if (!existsSync(named)) {
        return {
          ok: false,
          errors: [studioError('hand.missing', '/hand', `STUDIO_HAND names "${named}", which does not exist.`)],
        };
      }
      if (!/\.psd$/i.test(named) && !PNG_PART.test(basename(named))) {
        return {
          ok: false,
          errors: [studioError(
            'hand.unsupported',
            '/hand',
            `STUDIO_HAND "${named}" must be a PSD or a PNG named *-arm.png, *-tip.png, or *-shadow.png.`,
          )],
        };
      }
      entry = handFiles(named);
    } else {
      const scanned = scanHandDir(options.handDir);
      if (!scanned.ok) return scanned;
      entry = scanned.entry;
    }
    if (entry === null) {
      cached = null;
      return { ok: true, hand: null, report: null };
    }
    let captured;
    try {
      captured = handSources(entry.files);
    } catch {
      return { ok: false, errors: [studioError('hand.unreadable', '/hand', 'The hand files could not be read.')] };
    }
    const { key } = captured;
    if (cached !== null && cached.key === key) return cached.result;
    // Load the exact bytes used for the key. A hand can be replaced while a
    // load is in progress, so reopening its original files would race.
    const temporary = mkdtempSync(join(tmpdir(), 'animation-studio-hand-'));
    let loaded;
    try {
      for (const source of captured.sources) writeFileSync(join(temporary, basename(source.file)), source.bytes);
      loaded = load(join(temporary, basename(entry.path)), { checkReach: false });
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
    /** @type {HandLoad} */
    const result = loaded.ok
      ? {
        ok: true,
        hand: { id: entry.id, path: entry.path, files: entry.files, pen: loaded.pen },
        report: loaded.report ?? null,
      }
      : {
        ok: false,
        errors: loaded.errors.map((e) => refusal(entry.id, e)),
      };
    cached = { key, result };
    return result;
  }

  /**
   * The hand as one frame size sees it.
   * @param {FrameSize} [size] the project's frame size; 16:9 when omitted
   * @returns {HandResolution}
   */
  function resolveHand(size = DEFAULT_FRAME_SIZE) {
    const loaded = loadHand();
    if (!loaded.ok) return loaded;
    if (loaded.hand === null) return { ok: true, hand: null };
    const short = loaded.report === null ? null : handReachError(loaded.report, size);
    return {
      ok: true,
      hand: {
        ...loaded.hand,
        pen: Object.freeze({ ...loaded.hand.pen, rest: handRest(size) }),
        shortArm: short === null ? null : refusal(loaded.hand.id, short),
      },
    };
  }

  return {
    resolve: resolveHand,
    /**
     * What Deliver shows for a project of this size.
     * @param {FrameSize} [size]
     * @returns {{ status: 'none' | 'set' | 'refused', id?: string, message: string }}
     */
    describe(size) {
      const r = resolveHand(size);
      if (!r.ok) return { status: 'refused', message: r.errors.map((e) => e.message).join(' ') };
      if (r.hand === null) {
        return { status: 'none', message: 'No hand is set. The placeholder marker will be used.' };
      }
      if (r.hand.shortArm !== null) {
        return { status: 'refused', id: r.hand.id, message: r.hand.shortArm.message };
      }
      return { status: 'set', id: r.hand.id, message: `Hand in use: ${r.hand.id}.` };
    },
  };
}
