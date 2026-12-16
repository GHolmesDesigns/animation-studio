// @ts-check
// Keep panel writes ordered with timeline drags and with each other.
/** @param {() => Promise<unknown>} beforeSave */
export function createPanelSaveQueue(beforeSave) {
  let pending = 0;
  let work = Promise.resolve();

  /** @template T @param {() => Promise<T>} save @returns {Promise<T>} */
  function enqueue(save) {
    pending += 1;
    const result = work.then(async () => {
      await beforeSave();
      return save();
    });
    work = result.then(() => { pending -= 1; }, () => { pending -= 1; });
    return result;
  }

  return { enqueue, pending: () => pending > 0, settled: () => work };
}
