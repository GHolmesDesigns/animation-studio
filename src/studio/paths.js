// @ts-check
import { existsSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';

/**
 * @typedef {{ code: string, path: string, message: string }} StudioError
 */

/** Folder names that may appear as project ids in the URL. */
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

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
 * Resolve a project id to a folder directly inside the projects root.
 * Traversal, absolute paths, and encoded `..` segments return not found.
 * @param {string} projectsDir
 * @param {string} projectId
 * @returns {{ ok: true, id: string, directory: string } | { ok: false, errors: StudioError[] }}
 */
export function resolveProjectPath(projectsDir, projectId) {
  if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  if (projectId.includes('/') || projectId.includes('\\') || projectId.includes('\0')) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  if (isAbsolute(projectId)) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }

  let rootReal;
  try {
    if (!existsSync(projectsDir)) {
      return {
        ok: false,
        errors: [studioError(
          'projects.missing',
          '/projects',
          `The projects folder "${projectsDir}" does not exist yet. Create it and save a pilot project there.`,
        )],
      };
    }
    rootReal = realpathSync(projectsDir);
  } catch {
    return {
      ok: false,
      errors: [studioError(
        'projects.unreadable',
        '/projects',
        `The projects folder "${projectsDir}" could not be opened.`,
      )],
    };
  }

  const candidate = resolve(rootReal, projectId);
  const prefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
  if (candidate !== rootReal && !candidate.startsWith(prefix)) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  if (candidate === rootReal) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }

  let directory;
  try {
    if (!existsSync(candidate) || !statSync(candidate).isDirectory()) {
      return {
        ok: false,
        errors: [studioError('project.not-found', '/project', 'Project not found.')],
      };
    }
    directory = realpathSync(candidate);
  } catch {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }

  const dirPrefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
  if (directory !== rootReal && !directory.startsWith(dirPrefix)) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  // Must be a direct child: one path segment under the projects root.
  const relative = directory.slice(dirPrefix.length);
  if (relative.includes(sep) || relative !== projectId) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }

  return { ok: true, id: projectId, directory };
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
