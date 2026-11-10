// @ts-check
// Process sandbox for untrusted media (AGENTS.md "Security"). Uses Node's
// permission model: the child may read only the listed files and has no write,
// child-process, worker, native-addon or WASI permission. The parent also limits
// time, memory and output size, and treats the child's output as untrusted.
import { realpathSync } from 'node:fs';

/**
 * Node flags that start a restricted process allowed to read only `readFiles`.
 * @param {string[]} readFiles absolute paths
 * @returns {string[]}
 */
export function sandboxFlags(readFiles) {
  // Node 22 spells the flag --experimental-permission; Node 23.5+ spells it --permission.
  const flag = process.allowedNodeEnvironmentFlags.has('--permission') ? '--permission' : '--experimental-permission';
  return [flag, ...readFiles.map((f) => `--allow-fs-read=${realpathSync(f)}`), '--no-warnings', '--max-old-space-size=768'];
}
