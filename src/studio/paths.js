// @ts-check
import { existsSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';

/**
 * @typedef {{ code: string, path: string, message: string, suggestedTicks?: number }} StudioError
 */

/** Folder names that may appear as project or proposal ids in the URL. */
const FOLDER_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

/**
 * @param {string} code
 * @param {string} path
 * @param {string} message
 * @returns {StudioError}
 */
export function studioError(code, path, message) {
  return { code, path, message };
}

/**
 * Resolve a direct child folder id under a configured root.
 * Traversal, absolute paths, and encoded `..` segments return not found.
 * @param {string} rootDir
 * @param {string} folderId
 * @param {{
 *   missingCode: string,
 *   missingPath: string,
 *   missingMessage: string,
 *   unreadableCode: string,
 *   unreadableMessage: string,
 *   notFoundCode: string,
 *   notFoundPath: string,
 *   notFoundMessage: string,
 * }} labels
 * @returns {{ ok: true, id: string, directory: string } | { ok: false, errors: StudioError[] }}
 */
function resolveFolderPath(rootDir, folderId, labels) {
  if (typeof folderId !== 'string' || !FOLDER_ID.test(folderId)) {
    return {
      ok: false,
      errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
    };
  }
  if (folderId.includes('/') || folderId.includes('\\') || folderId.includes('\0')) {
    return {
      ok: false,
      errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
    };
  }
  if (isAbsolute(folderId)) {
    return {
      ok: false,
      errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
    };
  }

  let rootReal;
  try {
    if (!existsSync(rootDir)) {
      return {
        ok: false,
        errors: [studioError(labels.missingCode, labels.missingPath, labels.missingMessage)],
      };
    }
    rootReal = realpathSync(rootDir);
  } catch {
    return {
      ok: false,
      errors: [studioError(labels.unreadableCode, labels.missingPath, labels.unreadableMessage)],
    };
  }

  const candidate = resolve(rootReal, folderId);
  const prefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
  if (candidate !== rootReal && !candidate.startsWith(prefix)) {
    return {
      ok: false,
      errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
    };
  }
  if (candidate === rootReal) {
    return {
      ok: false,
      errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
    };
  }

  let directory;
  try {
    if (!existsSync(candidate) || !statSync(candidate).isDirectory()) {
      return {
        ok: false,
        errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
      };
    }
    directory = realpathSync(candidate);
  } catch {
    return {
      ok: false,
      errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
    };
  }

  const dirPrefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
  if (directory !== rootReal && !directory.startsWith(dirPrefix)) {
    return {
      ok: false,
      errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
    };
  }
  // Must be a direct child: one path segment under the root.
  const relative = directory.slice(dirPrefix.length);
  if (relative.includes(sep) || relative !== folderId) {
    return {
      ok: false,
      errors: [studioError(labels.notFoundCode, labels.notFoundPath, labels.notFoundMessage)],
    };
  }

  return { ok: true, id: folderId, directory };
}

/**
 * Resolve a project id to a folder directly inside the projects root.
 * @param {string} projectsDir
 * @param {string} projectId
 * @returns {{ ok: true, id: string, directory: string } | { ok: false, errors: StudioError[] }}
 */
export function resolveProjectPath(projectsDir, projectId) {
  return resolveFolderPath(projectsDir, projectId, {
    missingCode: 'projects.missing',
    missingPath: '/projects',
    missingMessage: `The projects folder "${projectsDir}" does not exist yet. Create it and save a pilot project there.`,
    unreadableCode: 'projects.unreadable',
    unreadableMessage: `The projects folder "${projectsDir}" could not be opened.`,
    notFoundCode: 'project.not-found',
    notFoundPath: '/project',
    notFoundMessage: 'Project not found.',
  });
}

/**
 * Resolve a proposal id to a folder directly inside the proposals root.
 * @param {string} proposalsDir
 * @param {string} proposalId
 * @returns {{ ok: true, id: string, directory: string } | { ok: false, errors: StudioError[] }}
 */
export function resolveProposalPath(proposalsDir, proposalId) {
  return resolveFolderPath(proposalsDir, proposalId, {
    missingCode: 'proposals.missing',
    missingPath: '/proposals',
    missingMessage: `The proposals folder "${proposalsDir}" does not exist yet. Create it and run propose-paths into it.`,
    unreadableCode: 'proposals.unreadable',
    unreadableMessage: `The proposals folder "${proposalsDir}" could not be opened.`,
    notFoundCode: 'proposal.not-found',
    notFoundPath: '/proposal',
    notFoundMessage: 'Proposal not found.',
  });
}

/**
 * Ensure a path stays under an allowed root (for reveal / open-folder).
 * @param {string} rootDir
 * @param {string} targetPath
 */
export function resolvePathUnderRoot(rootDir, targetPath) {
  if (typeof targetPath !== 'string' || targetPath.trim() === '') {
    return {
      ok: false,
      errors: [studioError('path.invalid', '/path', 'A path is required.')],
    };
  }
  let rootReal;
  try {
    rootReal = realpathSync(rootDir);
  } catch {
    return {
      ok: false,
      errors: [studioError('path.invalid', '/path', 'The allowed root could not be opened.')],
    };
  }
  let targetReal;
  try {
    targetReal = realpathSync(targetPath);
  } catch {
    return {
      ok: false,
      errors: [studioError('path.not-found', '/path', 'Path not found.')],
    };
  }
  const prefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
  if (targetReal !== rootReal && !targetReal.startsWith(prefix)) {
    return {
      ok: false,
      errors: [studioError('path.not-found', '/path', 'Path not found.')],
    };
  }
  return { ok: true, path: targetReal };
}

/**
 * Join under the projects root without resolving a project id (listing only).
 * @param {string} projectsDir
 */
export function projectsRootPath(projectsDir) {
  return join(projectsDir);
}
