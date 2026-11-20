// @ts-check
import { createHash } from 'node:crypto';
import {
  closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, realpathSync, renameSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { importPreparedScene } from './import-prepared-scene.js';
import { PROPOSAL_FILE, PROPOSAL_VERSION, proposePaths } from './propose-paths.js';
import { validateScene } from './stroke-edit.js';
import { StrokeEditor } from './stroke-editor.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {import('./import-prepared-scene.js').Scene} Scene
 * @typedef {import('./import-prepared-scene.js').ScenePath} ScenePath
 * @typedef {{
 *   proposalVersion: 1, status: 'review-required' | 'ready-for-review', approved: false,
 *   source: { file: string, sha256: string, bytes: number, width: number, height: number },
 *   method: { name: string, version: number }, inkReading?: 'colour', stats: Record<string, number>,
 *   paths: Array<{ id: string, closed: boolean, review: 'required' | 'none', regionIds: string[] }>,
 *   regions: Array<{ id: string, kind: 'junction', reason: string, point: [number, number], radius: number, branches: number, pathIds: string[], message: string }>,
 * }} Proposal
 * @typedef {{
 *   sceneId: string, sourceSha256: string,
 *   paths: ReadonlyArray<ScenePath>, drawOrder: ReadonlyArray<string>,
 *   reviewedRegions: ReadonlyArray<{ id: string, note: string }>,
 *   revision: number,
 * }} ApprovedPlan
 */

export const REVIEW_PROGRESS_FILE = 'review-progress.json';
export const APPROVED_PLAN_FILE = 'approved-plan.json';
export const REVIEW_PROGRESS_VERSION = 1;
export const APPROVED_PLAN_VERSION = 1;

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
 *
 * Review progress and the approved plan are also written beside the proposal
 * folder so a sitting can stop and resume (decision 0025).
 */
export class ProposalSession {
  /** @type {{ scene: Scene, proposal: Proposal, directory: string } | null} */
  #current = null;
  /** @type {StrokeEditor | null} the scene as it is being corrected; starts as the proposal and holds only valid states */
  #editor = null;
  /** @type {Map<string, string>} path id -> why its replacement was refused, until it is replaced or the existing path is kept */
  #rejected = new Map();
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

    const editor = new StrokeEditor(imported.scene);
    /** @type {Map<string, string>} */
    const resolved = new Map();
    /** @type {ApprovedPlan | null} */
    let approved = null;

    const progressPath = join(root, REVIEW_PROGRESS_FILE);
    if (existsSync(progressPath)) {
      const loaded = loadReviewProgress(progressPath, imported.scene, source);
      if (!loaded.ok) return this.#fail(loaded.errors);
      const hydrated = editor.hydrate(loaded.scene, loaded.revision);
      if (!hydrated.ok) return this.#fail(hydrated.errors);
      for (const entry of loaded.resolvedRegions) resolved.set(entry.id, entry.note);
    }

    const planPath = join(root, APPROVED_PLAN_FILE);
    if (existsSync(planPath)) {
      const loadedPlan = loadApprovedPlanFile(planPath, source, imported.scene.id);
      if (!loadedPlan.ok) return this.#fail(loadedPlan.errors);
      approved = loadedPlan.plan;
    }

    this.#current = { scene: imported.scene, proposal: checked.proposal, directory: root };
    this.#editor = editor;
    this.#resolved = resolved;
    this.#rejected = new Map();
    this.#approved = approved;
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
    const saved = this.#persistProgress();
    if (!saved.ok) return saved;
    return { ok: true };
  }

  /**
   * The scene as it is being corrected, so `new ScenePlayer(session)` previews
   * every accepted edit. It is the proposal itself until something is edited,
   * and only ever a valid state: a refused edit never reaches it.
   */
  get scene() {
    return this.#editor?.scene ?? null;
  }

  /** Stays the same across edits so a player keeps its playhead; see `ScenePlayer`. */
  get lineage() {
    return this.#editor?.lineage;
  }

  /**
   * The scene as the proposal first drew it, for before-and-after comparison.
   * @returns {Scene | null}
   */
  get original() {
    return this.#current?.scene ?? null;
  }

  /**
   * Choose the object (layer) whose stroke order is being edited.
   * @param {string} layerId
   */
  selectObject(layerId) {
    return this.#edit((editor) => editor.select(layerId));
  }

  /**
   * Give the selected object's paths a new draw order. Other objects' paths keep their places.
   * @param {ReadonlyArray<string>} order every path id of the selected object
   */
  reorder(order) {
    return this.#editAndPersist((editor) => editor.reorder(order));
  }

  /**
   * Move one path of the selected object to a position among its paths (0 is drawn first).
   * @param {string} pathId @param {number} toIndex
   */
  movePath(pathId, toIndex) {
    return this.#editAndPersist((editor) => editor.movePath(pathId, toIndex));
  }

  /**
   * Start a path of the selected object from its opposite endpoint. Reopens any
   * resolved review region that path touches (decision 0025).
   * @param {string} pathId
   * @returns {{ ok: true, scene: Scene, revision: number, changed: boolean, reopenedRegions: string[] } | { ok: false, errors: HandoffError[] }}
   */
  reversePath(pathId) {
    const done = this.#edit((editor) => editor.reversePath(pathId));
    if (!done.ok) return done;
    /** @type {string[]} */
    const reopenedRegions = [];
    const current = this.#current;
    if (done.changed && current) {
      for (const r of current.proposal.regions) {
        if (r.pathIds.includes(pathId) && this.#resolved.delete(r.id)) reopenedRegions.push(r.id);
      }
    }
    const saved = this.#persistProgress();
    if (!saved.ok) return saved;
    return { ...done, reopenedRegions };
  }

  /**
   * Substitute an authored path for a path the proposal got wrong. A refused
   * replacement keeps the path that was there, says why, and blocks approval until
   * the path is replaced with something acceptable or the animator chooses to keep
   * it (`keepExistingPath`). A replacement that changes a path reopens the review
   * regions that path touches: what was reviewed was the old shape.
   * @param {string} pathId @param {unknown} candidate `{ points: [[x, y], ...] }`
   * @returns {{ ok: true, scene: Scene, revision: number, changed: boolean, reopenedRegions: string[] } | { ok: false, errors: HandoffError[] }}
   */
  replacePath(pathId, candidate) {
    const done = this.#edit((editor) => editor.replacePath(pathId, candidate));
    const current = this.#current;
    if (!done.ok) {
      if (current && current.scene.paths.some((p) => p.id === pathId)) this.#rejected.set(pathId, done.errors[0].message);
      return done;
    }
    this.#rejected.delete(pathId);
    /** @type {string[]} */
    const reopenedRegions = [];
    if (done.changed && current) {
      for (const r of current.proposal.regions) {
        if (r.pathIds.includes(pathId) && this.#resolved.delete(r.id)) reopenedRegions.push(r.id);
      }
    }
    const saved = this.#persistProgress();
    if (!saved.ok) return saved;
    return { ...done, reopenedRegions };
  }

  /**
   * Accept the proposal's own path after a replacement for it was refused.
   * @param {string} pathId
   * @returns {{ ok: true } | { ok: false, errors: HandoffError[] }}
   */
  keepExistingPath(pathId) {
    if (!this.#rejected.delete(pathId)) {
      return this.#fail([problem('edit.nothing-to-keep', '', `No replacement for "${String(pathId)}" is waiting; there is nothing to keep.`)]);
    }
    this.#lastFailure = null;
    return { ok: true };
  }

  /**
   * @template {{ ok: boolean }} T
   * @param {(editor: StrokeEditor) => T} run
   * @returns {T | { ok: false, errors: HandoffError[] }}
   */
  #edit(run) {
    if (this.#editor === null) return this.#fail([problem('edit.no-proposal', '', 'No proposal is open. Open or propose paths first, then edit their stroke order.')]);
    const result = run(this.#editor);
    const failed = /** @type {any} */ (result);
    if (!failed.ok) this.#lastFailure = { errors: failed.errors };
    else this.#lastFailure = null;
    return result;
  }

  /**
   * @template {{ ok: boolean, changed?: boolean }} T
   * @param {(editor: StrokeEditor) => T} run
   * @returns {T | { ok: false, errors: HandoffError[] }}
   */
  #editAndPersist(run) {
    const result = this.#edit(run);
    if (!result.ok) return result;
    if (/** @type {{ changed?: boolean }} */ (result).changed) {
      const saved = this.#persistProgress();
      if (!saved.ok) return saved;
    }
    return result;
  }

  /** @returns {{ ok: true } | { ok: false, errors: HandoffError[] }} */
  #persistProgress() {
    if (this.#current === null || this.#editor === null) {
      return { ok: false, errors: [problem('review.no-proposal', '', 'No proposal is open.')] };
    }
    const { proposal, directory } = this.#current;
    const scene = this.#editor.scene;
    const payload = {
      progressVersion: REVIEW_PROGRESS_VERSION,
      sourceSha256: proposal.source.sha256,
      revision: this.#editor.revision,
      resolvedRegions: proposal.regions
        .filter((r) => this.#resolved.has(r.id))
        .map((r) => ({ id: r.id, note: /** @type {string} */ (this.#resolved.get(r.id)) })),
      drawOrder: [...scene.drawOrder],
      paths: scene.paths.map((p) => ({
        id: p.id,
        layerId: p.layerId,
        type: p.type,
        pass: p.pass,
        colorRole: p.colorRole,
        points: p.points.map((pt) => [pt[0], pt[1]]),
      })),
    };
    try {
      writeJsonAtomic(join(directory, REVIEW_PROGRESS_FILE), payload);
    } catch (error) {
      return {
        ok: false,
        errors: [problem(
          'review.persist-failed',
          `/${REVIEW_PROGRESS_FILE}`,
          `Could not save review progress: ${/** @type {Error} */ (error).message}`,
        )],
      };
    }
    return { ok: true };
  }

  /**
   * Everything that currently stops the proposal being approved: review regions
   * not yet resolved, and replacements that were refused and not settled.
   * @returns {HandoffError[]}
   */
  #blockers() {
    if (this.#current === null) return [problem('approve.no-proposal', '', 'There is no proposal to approve. Unsupported or failed input never becomes a stroke plan.')];
    /** @type {HandoffError[]} */
    const blockers = this.#current.proposal.regions
      .filter((r) => !this.#resolved.has(r.id))
      .map((r) => problem('approve.unresolved-review', `/regions/${r.id}`, `Review required at (${r.point[0]}, ${r.point[1]}): ${r.message}`));
    for (const [id, reason] of this.#rejected) {
      blockers.push(problem('approve.replacement-refused', `/paths/${id}`, `The replacement for "${id}" was refused, so the proposal's path is still in place: ${reason} Send a compatible replacement, or keep the existing path, before approving.`));
    }
    return blockers;
  }

  /**
   * Turn the open proposal, with any corrections made to it, into an approved
   * plan. Refused while any region still needs review or a refused replacement is
   * unsettled. The proposal itself is not changed. The plan is also written beside
   * the proposal as `approved-plan.json`.
   * @returns {{ ok: true, plan: ApprovedPlan } | { ok: false, errors: HandoffError[] }}
   */
  approve() {
    const blockers = this.#blockers();
    if (blockers.length > 0 || this.#current === null || this.#editor === null) return { ok: false, errors: blockers };
    const scene = this.#editor.scene;
    const invalid = validateScene(scene);
    if (invalid.length > 0) {
      return { ok: false, errors: invalid.map((e) => problem('approve.invalid-scene', e.path, `The corrected scene is not valid, so it was not approved: ${e.message}`)) };
    }
    const { proposal, directory } = this.#current;
    /** @type {ApprovedPlan} */
    const plan = Object.freeze({
      sceneId: scene.id,
      sourceSha256: proposal.source.sha256,
      paths: Object.freeze(scene.paths.map((p) => Object.freeze({ ...p, points: Object.freeze(p.points.map((pt) => Object.freeze([pt[0], pt[1]]))) }))),
      drawOrder: Object.freeze([...scene.drawOrder]),
      reviewedRegions: Object.freeze(proposal.regions.map((r) => Object.freeze({ id: r.id, note: /** @type {string} */ (this.#resolved.get(r.id)) }))),
      revision: this.#editor.revision,
    });
    try {
      writeJsonAtomic(join(directory, APPROVED_PLAN_FILE), {
        planVersion: APPROVED_PLAN_VERSION,
        sceneId: plan.sceneId,
        sourceSha256: plan.sourceSha256,
        paths: plan.paths.map((p) => ({
          id: p.id,
          layerId: p.layerId,
          type: p.type,
          pass: p.pass,
          colorRole: p.colorRole,
          points: p.points.map((pt) => [pt[0], pt[1]]),
        })),
        drawOrder: [...plan.drawOrder],
        reviewedRegions: plan.reviewedRegions.map((r) => ({ id: r.id, note: r.note })),
        revision: plan.revision,
      });
    } catch (error) {
      return {
        ok: false,
        errors: [problem(
          'approve.persist-failed',
          `/${APPROVED_PLAN_FILE}`,
          `Could not write the approved plan: ${/** @type {Error} */ (error).message}`,
        )],
      };
    }
    this.#approved = plan;
    return { ok: true, plan };
  }

  /** The stroke plan the animator approved, if any. Never the proposal. */
  get approvedPlan() {
    return this.#approved;
  }

  /**
   * What the interface shows. The proposal and the approved plan are separate
   * entries; a proposal never reads as approved. Unresolved review flags, refused
   * replacements, and exactly what blocks approval are all listed.
   */
  view() {
    const notice = this.#lastFailure ? { kind: /** @type {const} */ ('error'), errors: this.#lastFailure.errors } : null;
    const approved = this.#approved ? { sceneId: this.#approved.sceneId, paths: this.#approved.paths.length } : null;
    if (this.#current === null || this.#editor === null) {
      return { state: /** @type {const} */ ('empty'), message: 'No path proposal is open. Propose paths for a line-art image to review them.', proposal: null, approved, notice };
    }
    const { proposal, directory } = this.#current;
    const scene = this.#editor.scene;
    const regions = proposal.regions.map((r) => ({
      id: r.id,
      reason: r.reason,
      point: r.point,
      radius: r.radius,
      branches: r.branches,
      pathIds: r.pathIds,
      message: r.message,
      resolved: this.#resolved.has(r.id),
      note: this.#resolved.get(r.id) ?? '',
    }));
    const unresolved = regions.filter((r) => !r.resolved).length;
    const blockers = this.#blockers();
    return {
      state: /** @type {const} */ ('open'),
      proposal: {
        sceneId: scene.id,
        name: scene.name,
        directory,
        source: { file: proposal.source.file, width: proposal.source.width, height: proposal.source.height, sha256: proposal.source.sha256 },
        status: unresolved > 0 ? /** @type {const} */ ('review-required') : /** @type {const} */ ('ready-for-review'),
        paths: scene.drawOrder.map((id) => {
          const entry = proposal.paths.find((x) => x.id === id);
          const scenePath = /** @type {ScenePath} */ (scene.paths.find((p) => p.id === id));
          return {
            id,
            layerId: scenePath.layerId,
            review: /** @type {'required' | 'none'} */ (entry?.review ?? 'none'),
            unresolvedRegionIds: (entry?.regionIds ?? []).filter((rid) => !this.#resolved.has(rid)),
            replacementRefused: this.#rejected.get(id) ?? null,
            points: scenePath.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
            closed: entry?.closed === true,
          };
        }),
        regions,
        unresolved,
        resolvedCount: regions.length - unresolved,
        regionCount: regions.length,
        edit: this.#editor.view(),
        approval: { allowed: blockers.length === 0, blockers },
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

/** @param {string} file @param {unknown} value */
function writeJsonAtomic(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(tmp, file);
}

/**
 * @param {string} file
 * @param {Scene} base
 * @param {string} sourceSha256
 * @returns {{ ok: true, scene: Scene, revision: number, resolvedRegions: Array<{ id: string, note: string }> } | { ok: false, errors: HandoffError[] }}
 */
function loadReviewProgress(file, base, sourceSha256) {
  let raw;
  try { raw = readSmall(file); } catch {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}`, `${REVIEW_PROGRESS_FILE} could not be read.`)] };
  }
  /** @type {any} */
  let json;
  try { json = JSON.parse(raw.toString('utf8')); } catch {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}`, `${REVIEW_PROGRESS_FILE} is not valid JSON.`)] };
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}`, 'Review progress must be a JSON object.')] };
  }
  if (json.progressVersion !== REVIEW_PROGRESS_VERSION) {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/progressVersion`, `Unsupported progressVersion ${JSON.stringify(json.progressVersion)}.`)] };
  }
  if (json.sourceSha256 !== sourceSha256) {
    return { ok: false, errors: [problem('proposal.source-changed', `/${REVIEW_PROGRESS_FILE}/sourceSha256`, 'The review progress was saved for a different source image.')] };
  }
  if (!Array.isArray(json.paths) || !Array.isArray(json.drawOrder) || !Array.isArray(json.resolvedRegions)) {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}`, 'Review progress needs paths, drawOrder and resolvedRegions.')] };
  }
  if (!Number.isInteger(json.revision) || json.revision < 0) {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/revision`, 'revision must be a non-negative integer.')] };
  }
  const baseById = new Map(base.paths.map((p) => [p.id, p]));
  if (json.paths.length !== base.paths.length) {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/paths`, 'Review progress path count does not match the proposal.')] };
  }
  /** @type {ScenePath[]} */
  const paths = [];
  for (let i = 0; i < json.paths.length; i += 1) {
    const entry = json.paths[i];
    const original = baseById.get(entry?.id);
    if (!original) {
      return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/paths/${i}`, `Unknown path "${String(entry?.id)}".`)] };
    }
    if (!Array.isArray(entry.points) || entry.points.length < 2) {
      return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/paths/${i}/points`, `Path "${original.id}" needs at least two points.`)] };
    }
    /** @type {[number, number][]} */
    const points = [];
    for (const pt of entry.points) {
      if (!Array.isArray(pt) || pt.length !== 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
        return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/paths/${i}/points`, `Path "${original.id}" has a non-finite point.`)] };
      }
      points.push([pt[0], pt[1]]);
    }
    paths.push({
      id: original.id,
      layerId: original.layerId,
      type: original.type,
      pass: original.pass,
      colorRole: original.colorRole,
      points,
    });
  }
  const pathIds = new Set(paths.map((p) => p.id));
  if (json.drawOrder.length !== paths.length || json.drawOrder.some((/** @type {unknown} */ id) => typeof id !== 'string' || !pathIds.has(id))) {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/drawOrder`, 'drawOrder must name every path once.')] };
  }
  if (new Set(json.drawOrder).size !== json.drawOrder.length) {
    return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/drawOrder`, 'drawOrder lists a path more than once.')] };
  }
  /** @type {Array<{ id: string, note: string }>} */
  const resolvedRegions = [];
  for (const entry of json.resolvedRegions) {
    if (typeof entry?.id !== 'string') {
      return { ok: false, errors: [problem('review.progress-invalid', `/${REVIEW_PROGRESS_FILE}/resolvedRegions`, 'Each resolved region needs an id.')] };
    }
    resolvedRegions.push({ id: entry.id, note: String(entry.note ?? '').slice(0, 500) });
  }
  /** @type {Scene} */
  const scene = {
    ...base,
    paths,
    drawOrder: /** @type {string[]} */ (json.drawOrder),
  };
  const invalid = validateScene(scene);
  if (invalid.length > 0) {
    return { ok: false, errors: invalid.map((e) => problem('review.progress-invalid', e.path, e.message)) };
  }
  return { ok: true, scene, revision: json.revision, resolvedRegions };
}

/**
 * Read an `approved-plan.json` written by `approve()`. Does not check the source
 * hash or scene id — callers that reopen a proposal pass those; assemble checks
 * the hash against the handoff layer PNG instead.
 * @param {string} file
 * @returns {{ ok: true, plan: ApprovedPlan } | { ok: false, errors: HandoffError[] }}
 */
export function readApprovedPlanFile(file) {
  let raw;
  try { raw = readSmall(file); } catch {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}`, `${APPROVED_PLAN_FILE} could not be read.`)] };
  }
  /** @type {any} */
  let json;
  try { json = JSON.parse(raw.toString('utf8')); } catch {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}`, `${APPROVED_PLAN_FILE} is not valid JSON.`)] };
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}`, 'Approved plan must be a JSON object.')] };
  }
  if (json.planVersion !== APPROVED_PLAN_VERSION) {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}/planVersion`, `Unsupported planVersion ${JSON.stringify(json.planVersion)}.`)] };
  }
  if (typeof json.sourceSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(json.sourceSha256)) {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}/sourceSha256`, 'sourceSha256 must be a lowercase SHA-256 hex digest.')] };
  }
  if (typeof json.sceneId !== 'string') {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}/sceneId`, 'sceneId is required.')] };
  }
  if (!Array.isArray(json.paths) || !Array.isArray(json.drawOrder) || !Array.isArray(json.reviewedRegions)) {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}`, 'Approved plan needs paths, drawOrder and reviewedRegions.')] };
  }
  if (!Number.isInteger(json.revision) || json.revision < 0) {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}/revision`, 'revision must be a non-negative integer.')] };
  }
  const plan = Object.freeze({
    sceneId: /** @type {string} */ (json.sceneId),
    sourceSha256: /** @type {string} */ (json.sourceSha256),
    paths: Object.freeze(json.paths.map((/** @type {any} */ p) => Object.freeze({
      id: p.id,
      layerId: p.layerId,
      type: p.type,
      pass: p.pass,
      colorRole: p.colorRole,
      points: Object.freeze((p.points ?? []).map((/** @type {any} */ pt) => Object.freeze([pt[0], pt[1]]))),
    }))),
    drawOrder: Object.freeze([...json.drawOrder]),
    reviewedRegions: Object.freeze(json.reviewedRegions.map((/** @type {any} */ r) => Object.freeze({ id: r.id, note: String(r.note ?? '') }))),
    revision: /** @type {number} */ (json.revision),
  });
  return { ok: true, plan: /** @type {ApprovedPlan} */ (plan) };
}

/**
 * @param {string} file
 * @param {string} sourceSha256
 * @param {string} sceneId
 * @returns {{ ok: true, plan: ApprovedPlan } | { ok: false, errors: HandoffError[] }}
 */
function loadApprovedPlanFile(file, sourceSha256, sceneId) {
  const loaded = readApprovedPlanFile(file);
  if (!loaded.ok) return loaded;
  if (loaded.plan.sourceSha256 !== sourceSha256) {
    return { ok: false, errors: [problem('proposal.source-changed', `/${APPROVED_PLAN_FILE}/sourceSha256`, 'The approved plan was written for a different source image.')] };
  }
  if (loaded.plan.sceneId !== sceneId) {
    return { ok: false, errors: [problem('approve.plan-invalid', `/${APPROVED_PLAN_FILE}/sceneId`, 'The approved plan scene id does not match this proposal.')] };
  }
  return loaded;
}
