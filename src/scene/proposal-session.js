// @ts-check
import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readFileSync, readSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { importPreparedScene } from './import-prepared-scene.js';
import { PROPOSAL_FILE, PROPOSAL_VERSION, proposePaths } from './propose-paths.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {import('./import-prepared-scene.js').Scene} Scene
 * @typedef {{
 *   proposalVersion: 1, status: 'review-required' | 'ready-for-review', approved: false,
 *   source: { file: string, sha256: string, bytes: number, width: number, height: number },
 *   method: { name: string, version: number }, stats: Record<string, number>,
 *   paths: Array<{ id: string, closed: boolean, review: 'required' | 'none', regionIds: string[] }>,
 *   regions: Array<{ id: string, kind: 'junction', reason: string, point: [number, number], radius: number, branches: number, pathIds: string[], message: string }>,
 * }} Proposal
 * @typedef {{
 *   sceneId: string, sourceSha256: string,
 *   paths: ReadonlyArray<import('./import-prepared-scene.js').ScenePath>, drawOrder: ReadonlyArray<string>,
 *   reviewedRegions: ReadonlyArray<{ id: string, note: string }>,
 * }} ApprovedPlan
 */

const MAX_PROPOSAL_BYTES = 4 * 1024 * 1024;

/** @param {string} code @param {string} path @param {string} message @returns {HandoffError} */
const problem = (code, path, message) => ({ code, path, message });

/**
 * Check a proposal's review state against the scene it was written with. Pure.
 * A proposal that claims to be approved is refused: approval is never stored
 * in a proposal, only granted by `ProposalSession.approve()`.
 * @param {unknown} value @param {Scene} scene @param {string} sourceSha256
 * @returns {{ ok: true, proposal: Proposal } | { ok: false, errors: HandoffError[] }}
 */
export function validateProposal(value, scene, sourceSha256) {
  /** @type {HandoffError[]} */
  const errors = [];
  const bad = (/** @type {string} */ code, /** @type {string} */ path, /** @type {string} */ message) => errors.push(problem(code, `/${PROPOSAL_FILE}${path}`, message));
  const p = /** @type {any} */ (value);
  if (typeof p !== 'object' || p === null || Array.isArray(p)) return { ok: false, errors: [problem('proposal.invalid', `/${PROPOSAL_FILE}`, 'The proposal must be a JSON object.')] };
  if (p.proposalVersion !== PROPOSAL_VERSION) bad('proposal.unsupported-version', '/proposalVersion', `Unsupported proposalVersion ${JSON.stringify(p.proposalVersion)}.`);
  if (p.approved !== false) bad('proposal.invalid', '/approved', 'A proposal cannot be approved. Review it and approve it in the studio.');
  if (p.status !== 'review-required' && p.status !== 'ready-for-review') bad('proposal.invalid', '/status', 'status must be "review-required" or "ready-for-review".');
  if (typeof p.source !== 'object' || p.source === null || p.source.sha256 !== sourceSha256) {
    bad('proposal.source-changed', '/source/sha256', 'The source image beside this proposal is not the one the proposal was made from.');
  }
  if (!Array.isArray(p.paths) || !Array.isArray(p.regions)) {
    bad('proposal.invalid', '', 'paths and regions are required.');
    return { ok: false, errors };
  }
  const scenePaths = new Set(scene.paths.map((x) => x.id));
  const listed = new Set(p.paths.map((/** @type {any} */ x) => x?.id));
  if (listed.size !== scenePaths.size || ![...scenePaths].every((id) => listed.has(id))) {
    bad('proposal.paths-mismatch', '/paths', 'The proposal does not list exactly the paths in the scene.');
  }
  const regionIds = new Set(p.regions.map((/** @type {any} */ r) => r?.id));
  for (const r of p.regions) {
    if (typeof r?.id !== 'string' || !Array.isArray(r.pathIds) || r.pathIds.some((/** @type {string} */ id) => !scenePaths.has(id))) bad('proposal.invalid', '/regions', 'A review region names a path that is not in the scene.');
  }
  // A path with a review region must say so: a stroke cannot hide its open question.
  for (const x of p.paths) {
    const ids = Array.isArray(x?.regionIds) ? x.regionIds : [];
    if (ids.some((/** @type {string} */ id) => !regionIds.has(id))) bad('proposal.invalid', '/paths', `Path "${x?.id}" names an unknown review region.`);
    if ((x?.review === 'required') !== (ids.length > 0)) bad('proposal.invalid', '/paths', `Path "${x?.id}" review state does not match its review regions.`);
  }
  for (const r of p.regions) {
    for (const id of r.pathIds ?? []) {
      const entry = p.paths.find((/** @type {any} */ x) => x.id === id);
      if (!entry || !entry.regionIds.includes(r.id)) bad('proposal.invalid', '/regions', `Region "${r.id}" and path "${id}" disagree.`);
    }
  }
  if ((p.status === 'ready-for-review') !== (p.regions.length === 0)) bad('proposal.invalid', '/status', 'status does not match the review regions.');
  return errors.length > 0 ? { ok: false, errors } : { ok: true, proposal: /** @type {Proposal} */ (p) };
}

/**
 * Holds the path proposal an animator is reviewing and, separately, the stroke
 * plan they have approved. A proposal becomes an approved plan only through
 * `approve()`, and only after every region that needs review has been resolved
 * one by one. Unsupported input never produces a proposal at all.
 */
export class ProposalSession {
  /** @type {{ scene: Scene, proposal: Proposal, directory: string } | null} */
  #current = null;
  /** @type {Map<string, string>} resolved region id -> note */
  #resolved = new Map();
  /** @type {ApprovedPlan | null} */
  #approved = null;
  /** @type {{ errors: HandoffError[] } | null} */
  #lastFailure = null;

  /**
   * Open a proposal folder written by `proposePaths`. A folder that fails any
   * check leaves the open proposal, its review progress and the approved plan untouched.
   * @param {string} directory
   * @returns {{ ok: true } | { ok: false, errors: HandoffError[] }}
   */
  open(directory) {
    const imported = importPreparedScene(directory);
    if (!imported.ok) return this.#fail(imported.errors);
    const root = imported.scene.source.directory;
    let raw;
    try { raw = readSmall(join(root, PROPOSAL_FILE)); } catch {
      return this.#fail([problem('proposal.missing', `/${PROPOSAL_FILE}`, `The folder has no readable ${PROPOSAL_FILE}; it is a prepared scene, not a path proposal.`)]);
    }
    /** @type {unknown} */
    let json;
    try { json = JSON.parse(raw.toString('utf8')); } catch {
      return this.#fail([problem('proposal.invalid', `/${PROPOSAL_FILE}`, `${PROPOSAL_FILE} is not valid JSON.`)]);
    }
    let source;
    try { source = createHash('sha256').update(readFileSync(join(root, imported.scene.reference.file))).digest('hex'); } catch {
      return this.#fail([problem('proposal.source-changed', '/source', 'The source image could not be read.')]);
    }
    const checked = validateProposal(json, imported.scene, source);
    if (!checked.ok) return this.#fail(checked.errors);
    this.#current = { scene: imported.scene, proposal: checked.proposal, directory: root };
    this.#resolved = new Map();
    this.#lastFailure = null;
    return { ok: true };
  }

  /**
   * Propose paths for a line-art image and open the result. Unsupported or
   * failing input leaves everything the session holds as it was.
   * @param {{ sourcePath: string, outDir: string, name?: string }} options
   */
  propose(options) {
    const made = proposePaths(options);
    if (!made.ok) return this.#fail(made.errors);
    return this.open(made.outDir);
  }

  /** @param {HandoffError[]} errors @returns {{ ok: false, errors: HandoffError[] }} */
  #fail(errors) {
    this.#lastFailure = { errors };
    return { ok: false, errors };
  }

  /**
   * Record that the animator has reviewed one region.
   * @param {string} regionId @param {string} [note]
   * @returns {{ ok: true } | { ok: false, errors: HandoffError[] }}
   */
  resolveRegion(regionId, note = '') {
    if (this.#current === null) return { ok: false, errors: [problem('review.no-proposal', '', 'No proposal is open.')] };
    if (!this.#current.proposal.regions.some((r) => r.id === regionId)) {
      return { ok: false, errors: [problem('review.unknown-region', '', `The proposal has no review region "${regionId}".`)] };
    }
    this.#resolved.set(regionId, String(note).slice(0, 500));
    return { ok: true };
  }

  /**
   * Turn the open proposal into an approved plan. Refused while any region still
   * needs review. The proposal itself is not changed.
   * @returns {{ ok: true, plan: ApprovedPlan } | { ok: false, errors: HandoffError[] }}
   */
  approve() {
    if (this.#current === null) return { ok: false, errors: [problem('approve.no-proposal', '', 'There is no proposal to approve. Unsupported or failed input never becomes a stroke plan.')] };
    const open = this.#current.proposal.regions.filter((r) => !this.#resolved.has(r.id));
    if (open.length > 0) {
      return { ok: false, errors: open.map((r) => problem('approve.unresolved-review', `/regions/${r.id}`, `Review required at (${r.point[0]}, ${r.point[1]}): ${r.message}`)) };
    }
    const { scene, proposal } = this.#current;
    /** @type {ApprovedPlan} */
    const plan = Object.freeze({
      sceneId: scene.id,
      sourceSha256: proposal.source.sha256,
      paths: Object.freeze(scene.paths.map((p) => Object.freeze({ ...p, points: Object.freeze(p.points.map((pt) => Object.freeze([pt[0], pt[1]]))) }))),
      drawOrder: Object.freeze([...scene.drawOrder]),
      reviewedRegions: Object.freeze(proposal.regions.map((r) => Object.freeze({ id: r.id, note: /** @type {string} */ (this.#resolved.get(r.id)) }))),
    });
    this.#approved = plan;
    return { ok: true, plan };
  }

  /** The stroke plan the animator approved, if any. Never the proposal. */
  get approvedPlan() {
    return this.#approved;
  }

  /**
   * What the interface shows. The proposal and the approved plan are separate
   * entries; a proposal never reads as approved.
   */
  view() {
    const notice = this.#lastFailure ? { kind: /** @type {const} */ ('error'), errors: this.#lastFailure.errors } : null;
    const approved = this.#approved ? { sceneId: this.#approved.sceneId, paths: this.#approved.paths.length } : null;
    if (this.#current === null) {
      return { state: /** @type {const} */ ('empty'), message: 'No path proposal is open. Propose paths for a line-art image to review them.', proposal: null, approved, notice };
    }
    const { scene, proposal, directory } = this.#current;
    const regions = proposal.regions.map((r) => ({ id: r.id, reason: r.reason, point: r.point, branches: r.branches, pathIds: r.pathIds, message: r.message, resolved: this.#resolved.has(r.id) }));
    const unresolved = regions.filter((r) => !r.resolved).length;
    return {
      state: /** @type {const} */ ('open'),
      proposal: {
        sceneId: scene.id,
        name: scene.name,
        directory,
        source: { file: proposal.source.file, width: proposal.source.width, height: proposal.source.height },
        status: unresolved > 0 ? /** @type {const} */ ('review-required') : /** @type {const} */ ('ready-for-review'),
        paths: scene.drawOrder.map((id) => ({ id, review: /** @type {'required' | 'none'} */ (proposal.paths.find((x) => x.id === id)?.review ?? 'none') })),
        regions,
        unresolved,
      },
      approved,
      notice,
    };
  }
}

/** @param {string} file @returns {Buffer} */
function readSmall(file) {
  const real = realpathSync(file);
  const fd = openSync(real, 'r');
  try {
    const size = fstatSync(fd).size;
    if (size > MAX_PROPOSAL_BYTES) throw new Error('too large');
    const data = Buffer.alloc(size);
    readSync(fd, data, 0, size, 0);
    return data;
  } finally {
    closeSync(fd);
  }
}
