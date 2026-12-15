// @ts-check
// Translate timing diagnostics at the studio boundary. The engine and CLI keep
// their original diagnostics and the API keeps its stored tick values.
import { formatDifference, formatMoment, TICKS_PER_FRAME } from '../../studio/time.js';

/**
 * @typedef {{ id: string, name: string, layers: ReadonlyArray<{ id: string, name: string }> }} SceneNames
 * @typedef {{ code: string, path?: string, message: string, minimumTicks?: number,
 *   availableTicks?: number, missingTicks?: number, candidates?: unknown[] }} TimingDiagnostic
 */

/** @param {TimingDiagnostic} error @param {ReadonlyArray<SceneNames>} scenes @param {string | null} [sceneId] */
export function studioTimeMessage(error, scenes, sceneId = null) {
  const pathIndex = /^\/scenes\/(\d+)(?:\/|$)/.exec(error.path ?? '');
  const scene = scenes.find((item) => item.id === sceneId)
    ?? (pathIndex ? scenes[Number(pathIndex[1])] : undefined);
  let message = error.message;
  /** @param {string} id @param {string} name */
  const replaceId = (id, name) => {
    if (!id || id === name) return;
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    message = message.replace(new RegExp(`(?<![\\w])${escaped}(?![\\w])`, 'g'), () => name);
  };
  for (const item of scenes) {
    replaceId(item.id, item.name);
    for (const layer of item.layers) replaceId(layer.id, layer.name);
  }
  message = message.replace(/\bScene Scene\b/g, 'Scene');
  // The engine includes raw counts for command-line diagnosis. Remove the
  // redundant parenthetical before converting the remaining times.
  message = message.replace(/\(\d+ ticks required, \d+ ticks available\)/g, '');
  message = message.replace(/\b(\d+(?:\.\d+)?)\s+ticks?\b/g, (_, n) => formatDifference(Number(n)));
  message = message.replace(/\b(\d+(?:\.\d+)?)[ -]frames?\b/g, (_, n) => formatDifference(Number(n) * TICKS_PER_FRAME));
  message = message.replace(/\bframe\s+(\d+(?:\.\d+)?)/g, (_, n) => formatMoment(Number(n) * TICKS_PER_FRAME));
  message = message.replace(/\btick\s+(\d+)\b/g, (_, n) => formatMoment(Number(n)));
  message = message.replace(/\bone frame\b/g, formatDifference(TICKS_PER_FRAME));
  message = message.replace(/\bone tick\b/g, formatDifference(1));
  message = message.replace(/\s+([.,])/g, '$1').replace(/ {2,}/g, ' ');
  const missing = error.missingTicks ?? (typeof error.minimumTicks === 'number' && typeof error.availableTicks === 'number'
    ? Math.max(0, error.minimumTicks - error.availableTicks) : 0);
  if (missing > 0) message += ` ${formatDifference(missing)} more is needed.`;
  if (scene && !message.startsWith(`Scene ${scene.name}`) && !message.startsWith(scene.name)) {
    message = `${scene.name}: ${message}`;
  }
  return message;
}
