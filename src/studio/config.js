// @ts-check
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repository root (two levels above this file: src/studio → repo). */
export const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

/** Default listen port. Override with PORT. */
export const DEFAULT_PORT = 3847;

/** Default projects folder (git-ignored). Override with STUDIO_PROJECTS_DIR. */
export const DEFAULT_PROJECTS_DIR = join(REPO_ROOT, 'projects');

/** Default path-proposal folder (git-ignored). Override with STUDIO_PROPOSALS_DIR. */
export const DEFAULT_PROPOSALS_DIR = join(REPO_ROOT, 'proposals');

/** Default hand folder (git-ignored). Override with STUDIO_HAND (a hand PSD or one file of a PNG trio). */
export const DEFAULT_HAND_DIR = join(REPO_ROOT, 'hand');

/** Static studio page assets. */
export const STUDIO_PUBLIC_DIR = join(REPO_ROOT, 'studio');

/**
 * Resolve runtime config from the environment.
 * @param {{
 *   port?: number,
 *   host?: string,
 *   projectsDir?: string,
 *   proposalsDir?: string,
 *   handDir?: string,
 *   handPath?: string | null,
 *   publicDir?: string,
 *   env?: NodeJS.ProcessEnv,
 * }} [overrides]
 */
export function resolveStudioConfig(overrides = {}) {
  const env = overrides.env ?? process.env;
  const portRaw = overrides.port ?? (env.PORT !== undefined && env.PORT !== '' ? Number(env.PORT) : DEFAULT_PORT);
  // Port 0 is allowed for tests (ephemeral bind); operators use 1–65535 (default 3847).
  if (!Number.isInteger(portRaw) || portRaw < 0 || portRaw > 65535) {
    throw new RangeError(`PORT must be an integer from 0 to 65535, got ${String(overrides.port ?? env.PORT)}.`);
  }
  return {
    host: overrides.host ?? '127.0.0.1',
    port: portRaw,
    projectsDir: overrides.projectsDir
      ?? (typeof env.STUDIO_PROJECTS_DIR === 'string' && env.STUDIO_PROJECTS_DIR.trim() !== ''
        ? env.STUDIO_PROJECTS_DIR
        : DEFAULT_PROJECTS_DIR),
    proposalsDir: overrides.proposalsDir
      ?? (typeof env.STUDIO_PROPOSALS_DIR === 'string' && env.STUDIO_PROPOSALS_DIR.trim() !== ''
        ? env.STUDIO_PROPOSALS_DIR
        : DEFAULT_PROPOSALS_DIR),
    handDir: overrides.handDir ?? DEFAULT_HAND_DIR,
    handPath: overrides.handPath !== undefined
      ? overrides.handPath
      : (typeof env.STUDIO_HAND === 'string' && env.STUDIO_HAND.trim() !== '' ? env.STUDIO_HAND : null),
    publicDir: overrides.publicDir ?? STUDIO_PUBLIC_DIR,
  };
}
