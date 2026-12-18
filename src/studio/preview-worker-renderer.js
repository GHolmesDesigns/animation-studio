// @ts-check
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

/** @typedef {import('../project/io.js').Project} Project */

/**
 * One interruptible renderer for background preparation. A user save or scrub
 * can terminate its in-flight frame without making the server event loop wait.
 * @param {{ resolve: (size?: import('../scene/frame-sizes.js').FrameSize) => import('./hand.js').HandResolution }} handStore
 * @param {{ omitPen?: boolean }} [options]
 */
export function createPreviewWorkerRenderer(handStore, options = {}) {
  /** @type {Worker | null} */
  let worker = null;
  let nextId = 0;
  /** @type {Map<number, (result: any) => void>} */
  const pending = new Map();

  function startWorker() {
    if (worker !== null) return worker;
    const current = new Worker(fileURLToPath(new URL('./preview-frame-worker.js', import.meta.url)));
    worker = current;
    current.on('message', (message) => {
      if (worker !== current) return;
      const resolve = pending.get(message.id);
      if (!resolve) return;
      pending.delete(message.id);
      resolve(message.ok
        ? { ok: true, contentType: 'image/png', body: Buffer.from(message.body) }
        : { ok: false, errors: message.errors });
    });
    current.on('error', (error) => {
      if (worker !== current) return;
      for (const resolve of pending.values()) resolve({ ok: false, errors: [{ message: error.message }] });
      pending.clear();
      worker = null;
    });
    current.on('exit', () => {
      if (worker !== current) return;
      for (const resolve of pending.values()) resolve({ ok: false, errors: [{ message: 'Preview rendering worker stopped.' }] });
      pending.clear();
      worker = null;
    });
    return worker;
  }

  return {
    /** @param {Project} project @param {number} frame @param {string} [sceneId] @param {string} [layerId] @param {import('./hand.js').HandResolution} [handOverride] */
    render(project, frame, sceneId = undefined, layerId = undefined, handOverride = undefined) {
      const id = ++nextId;
      const active = startWorker();
      const hand = options.omitPen ? { ok: true, hand: null } : handOverride ?? handStore.resolve(project.size);
      return new Promise((resolve) => {
        pending.set(id, resolve);
        active.postMessage({ id, project, frame, sceneId, layerId, hand, omitPen: options.omitPen === true });
      });
    },
    cancel() {
      const active = worker;
      worker = null;
      for (const resolve of pending.values()) resolve({ ok: false, errors: [] });
      pending.clear();
      if (active !== null) void active.terminate();
    },
    close() {
      this.cancel();
    },
  };
}
