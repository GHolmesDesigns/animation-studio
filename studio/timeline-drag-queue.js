// @ts-check
// Apply consecutive timeline gestures in order against the latest saved target.
/** @typedef {import('../src/project/timeline-drag.js').DragTarget} DragTarget */
/** @typedef {{ projectId: string, generation: number, targets: DragTarget[] }} DragState */
/** @typedef {{ projectId: string, generation: number, target: DragTarget, delta: number }} Edit */

/** @param {{ current: () => DragState | null, busy: () => boolean, blocked: () => boolean,
 * status: (message: string) => void, save: (target: DragTarget, ticks: number) => Promise<boolean> }} options */
export function createTimelineDragQueue(options) {
  /** @type {Edit[]} */
  const queue = [];
  let running = false;
  let work = Promise.resolve();

  async function drain() {
    while (queue.length) {
      const edit = queue.shift();
      if (!edit) break;
      const state = options.current();
      if (!state || state.projectId !== edit.projectId || state.generation !== edit.generation) continue;
      const target = state.targets.find((t) => t.kind === edit.target.kind
        && t.sceneId === edit.target.sceneId && t.layerId === edit.target.layerId);
      if (!target) continue;
      const ticks = Math.max(target.min, Math.min(target.max ?? Number.MAX_SAFE_INTEGER - 20, target.value + edit.delta));
      if (ticks === target.value) continue;
      if (!await options.save(target, ticks)) {
        // A refused save makes later gestures on that same view ambiguous.
        for (let i = queue.length - 1; i >= 0; i -= 1) {
          if (queue[i].projectId === edit.projectId && queue[i].generation === edit.generation) queue.splice(i, 1);
        }
      }
    }
  }

  /** @param {DragTarget} target @param {number} ticks */
  function enqueue(target, ticks) {
    const state = options.current();
    if (!state) return;
    if (options.blocked() || (!running && options.busy())) {
      options.status('Another edit is being saved. Try again when it finishes.');
      return;
    }
    queue.push({ projectId: state.projectId, generation: state.generation, target, delta: ticks - target.value });
    if (running) return;
    running = true;
    work = drain().finally(() => { running = false; });
  }
  return { enqueue, settled: () => work, pending: () => running };
}
