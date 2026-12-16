// @ts-check
// A narration match must see completed timing edits and keep new ones out.
/** @param {{ panel: () => Promise<unknown>, drag: () => Promise<unknown> }} writes */
export function createTimingWriteBarrier(writes) {
  /** @type {Map<number, Promise<boolean>>} */
  const active = new Map();
  /** @param {number} generation */
  function isActive(generation) { return active.has(generation); }
  /** @param {number} generation */
  function settled(generation) {
    return (active.get(generation) ?? Promise.resolve()).then(() => {}, () => {});
  }
  /** @param {number} generation @param {() => Promise<void>} operation */
  function run(generation, operation) {
    if (active.has(generation)) return Promise.resolve(false);
    const result = Promise.resolve().then(async () => {
      await Promise.all([writes.panel(), writes.drag()]);
      await operation();
      return true;
    }).finally(() => { active.delete(generation); });
    active.set(generation, result);
    return result;
  }
  return { isActive, settled, run };
}
