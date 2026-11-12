// @ts-check
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  APPROVED_PLAN_FILE,
  ProposalSession,
  PROPOSAL_FILE,
  REVIEW_PROGRESS_FILE,
} from '../scene/index.js';
import { objectPathIds } from '../scene/stroke-edit.js';
import { resolveProposalPath, studioError } from './paths.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('../scene/handoff-schema.js').HandoffError} HandoffError
 */

/** @type {Map<string, { proposalsDir: string, id: string, session: ProposalSession, directory: string }>} */
const openCache = new Map();

/** Clear the open-proposal cache (tests). */
export function clearStudioProposalCache() {
  openCache.clear();
}

/**
 * @param {HandoffError[]} errors
 * @returns {StudioError[]}
 */
function asStudioErrors(errors) {
  return errors.map((e) => studioError(e.code, e.path || '/', e.message));
}

/**
 * @param {string} proposalsDir
 * @param {string} proposalId
 */
function cacheKey(proposalsDir, proposalId) {
  return `${proposalsDir}\0${proposalId}`;
}

/**
 * Summarise a proposal folder without mutating the open session.
 * @param {string} directory
 * @param {string} folderId
 */
function summariseProposalFolder(directory, folderId) {
  const proposalPath = join(directory, PROPOSAL_FILE);
  if (!existsSync(proposalPath)) {
    return {
      folderId,
      name: null,
      error: studioError('proposal.missing', `/${PROPOSAL_FILE}`, `The folder has no ${PROPOSAL_FILE}.`),
    };
  }
  let proposal;
  try {
    proposal = JSON.parse(readFileSync(proposalPath, 'utf8'));
  } catch {
    return {
      folderId,
      name: null,
      error: studioError('proposal.invalid', `/${PROPOSAL_FILE}`, `${PROPOSAL_FILE} is not valid JSON.`),
    };
  }
  const regionCount = Array.isArray(proposal?.regions) ? proposal.regions.length : 0;
  /** @type {Set<string>} */
  let resolved = new Set();
  const progressPath = join(directory, REVIEW_PROGRESS_FILE);
  if (existsSync(progressPath)) {
    try {
      const progress = JSON.parse(readFileSync(progressPath, 'utf8'));
      if (Array.isArray(progress?.resolvedRegions)) {
        for (const entry of progress.resolvedRegions) {
          if (typeof entry?.id === 'string') resolved.add(entry.id);
        }
      }
    } catch {
      // Listing still shows the folder; open will refuse bad progress.
      resolved = new Set();
    }
  }
  const unresolved = Math.max(0, regionCount - resolved.size);
  const approved = existsSync(join(directory, APPROVED_PLAN_FILE));
  return {
    folderId,
    name: typeof proposal?.source?.file === 'string' ? folderId : folderId,
    regionCount,
    unresolved,
    resolvedCount: resolved.size,
    approved,
    status: approved
      ? /** @type {const} */ ('approved')
      : unresolved > 0
        ? /** @type {const} */ ('review-required')
        : regionCount === 0
          ? /** @type {const} */ ('ready-for-review')
          : /** @type {const} */ ('ready-for-review'),
    error: null,
  };
}

/**
 * @param {string} proposalsDir
 */
export function listStudioProposals(proposalsDir) {
  if (!existsSync(proposalsDir)) {
    return {
      ok: true,
      proposalsDir,
      exists: false,
      proposals: [],
      message: `The proposals folder "${proposalsDir}" does not exist yet. Create it and run propose-paths into a child folder.`,
    };
  }
  let entries;
  try {
    const st = statSync(proposalsDir);
    if (!st.isDirectory()) {
      return {
        ok: false,
        errors: [studioError(
          'proposals.invalid',
          '/proposals',
          `STUDIO_PROPOSALS_DIR "${proposalsDir}" is not a folder.`,
        )],
      };
    }
    entries = readdirSync(proposalsDir, { withFileTypes: true });
  } catch {
    return {
      ok: false,
      errors: [studioError(
        'proposals.unreadable',
        '/proposals',
        `The proposals folder "${proposalsDir}" could not be opened.`,
      )],
    };
  }

  const proposals = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => summariseProposalFolder(join(proposalsDir, entry.name), entry.name))
    .sort((a, b) => a.folderId.localeCompare(b.folderId));

  return {
    ok: true,
    proposalsDir,
    exists: true,
    proposals,
  };
}

/**
 * Open a proposal for review. A refusal leaves any previously open proposal in place.
 * @param {string} proposalsDir
 * @param {string} proposalId
 * @param {{ session?: ProposalSession }} [options]
 */
export function openStudioProposal(proposalsDir, proposalId, options = {}) {
  const resolved = resolveProposalPath(proposalsDir, proposalId);
  if (!resolved.ok) return resolved;

  const key = cacheKey(proposalsDir, proposalId);
  const cached = openCache.get(key);
  if (cached) {
    return {
      ok: true,
      id: proposalId,
      directory: cached.directory,
      session: cached.session,
      view: cached.session.view(),
      reused: true,
    };
  }

  const session = options.session ?? new ProposalSession();
  const previous = [...openCache.values()].find((entry) => entry.session === session) ?? null;
  const opened = session.open(resolved.directory);
  if (!opened.ok) {
    return { ok: false, errors: asStudioErrors(opened.errors), previousOpen: previous?.id ?? null };
  }

  // One open proposal per studio process: drop any other cached id for this session.
  for (const [k, entry] of openCache) {
    if (entry.session === session) openCache.delete(k);
  }
  openCache.set(key, {
    proposalsDir,
    id: proposalId,
    session,
    directory: resolved.directory,
  });

  return {
    ok: true,
    id: proposalId,
    directory: resolved.directory,
    session,
    view: session.view(),
    reused: false,
  };
}

/**
 * @param {string} proposalsDir
 * @param {string} proposalId
 * @param {{ session?: ProposalSession }} [options]
 */
export function getOpenStudioProposal(proposalsDir, proposalId, options = {}) {
  const key = cacheKey(proposalsDir, proposalId);
  const cached = openCache.get(key);
  if (cached) {
    return {
      ok: true,
      id: proposalId,
      directory: cached.directory,
      session: cached.session,
      view: cached.session.view(),
    };
  }
  return openStudioProposal(proposalsDir, proposalId, options);
}

/**
 * @param {ProposalSession} session
 * @param {string} pathId
 * @param {'earlier' | 'later'} direction
 */
export function moveFlaggedPath(session, pathId, direction) {
  const scene = session.scene;
  if (!scene) {
    return { ok: false, errors: [studioError('edit.no-proposal', '/', 'No proposal is open.')] };
  }
  const path = scene.paths.find((p) => p.id === pathId);
  if (!path) {
    return {
      ok: false,
      errors: [studioError('edit.unknown-path', `/${pathId}`, `Unknown path "${pathId}".`)],
    };
  }
  const selected = session.selectObject(path.layerId);
  if (!selected.ok) return { ok: false, errors: asStudioErrors(selected.errors) };
  const own = objectPathIds(scene, path.layerId);
  const index = own.indexOf(pathId);
  const toIndex = direction === 'earlier' ? index - 1 : index + 1;
  if (toIndex < 0 || toIndex >= own.length) {
    return {
      ok: false,
      errors: [studioError(
        'edit.position-out-of-range',
        `/${pathId}`,
        direction === 'earlier'
          ? `"${pathId}" is already first among its object's paths.`
          : `"${pathId}" is already last among its object's paths.`,
      )],
    };
  }
  const moved = session.movePath(pathId, toIndex);
  if (!moved.ok) return { ok: false, errors: asStudioErrors(moved.errors) };
  return { ok: true, view: session.view() };
}

/**
 * @param {ProposalSession} session
 * @param {string} pathId
 */
export function reverseFlaggedPath(session, pathId) {
  const scene = session.scene;
  if (!scene) {
    return { ok: false, errors: [studioError('edit.no-proposal', '/', 'No proposal is open.')] };
  }
  const path = scene.paths.find((p) => p.id === pathId);
  if (!path) {
    return {
      ok: false,
      errors: [studioError('edit.unknown-path', `/${pathId}`, `Unknown path "${pathId}".`)],
    };
  }
  const selected = session.selectObject(path.layerId);
  if (!selected.ok) return { ok: false, errors: asStudioErrors(selected.errors) };
  const reversed = session.reversePath(pathId);
  if (!reversed.ok) return { ok: false, errors: asStudioErrors(reversed.errors) };
  return {
    ok: true,
    reopenedRegions: reversed.reopenedRegions,
    view: session.view(),
  };
}

/**
 * @param {ProposalSession} session
 * @param {string} regionId
 * @param {string} [note]
 */
export function resolveStudioRegion(session, regionId, note = '') {
  const resolved = session.resolveRegion(regionId, note);
  if (!resolved.ok) return { ok: false, errors: asStudioErrors(resolved.errors) };
  return { ok: true, view: session.view() };
}

/**
 * @param {ProposalSession} session
 */
export function approveStudioProposal(session) {
  const approved = session.approve();
  if (!approved.ok) return { ok: false, errors: asStudioErrors(approved.errors) };
  return {
    ok: true,
    plan: {
      sceneId: approved.plan.sceneId,
      sourceSha256: approved.plan.sourceSha256,
      pathCount: approved.plan.paths.length,
      revision: approved.plan.revision,
      reviewedRegions: approved.plan.reviewedRegions.map((r) => ({ id: r.id, note: r.note })),
    },
    view: session.view(),
  };
}
