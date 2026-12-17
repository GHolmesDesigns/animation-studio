// @ts-check
// Word anchors on object cues (decision 0024, C053).
//
// An anchor is a word index, or null. Importing words, or replacing the
// narration those words described, clears every anchor and reports which
// objects lost one. Stroke ticks are not changed here.

/**
 * @typedef {import('./io.js').Project} Project
 * @typedef {{ sceneId: string, layerId: string, wordIndex: number }} ClearedAnchor
 */

/**
 * Drop every object anchor. The returned project shares scene data with the
 * input when nothing was anchored.
 * @param {Project} project
 * @returns {{ project: Project, clearedAnchors: ClearedAnchor[] }}
 */
export function withoutObjectAnchors(project) {
  /** @type {ClearedAnchor[]} */
  const clearedAnchors = [];
  let changed = false;
  const scenes = project.scenes.map((entry) => {
    let touched = false;
    const objectCues = entry.objectCues.map((cue) => {
      if (!cue.anchor) return cue;
      touched = true;
      changed = true;
      clearedAnchors.push({
        sceneId: entry.scene.id,
        layerId: cue.layerId,
        wordIndex: cue.anchor.wordIndex,
      });
      const { anchorPicked: _picked, anchorMoved: _moved, anchorMatchedTicks: _matched, ...rest } = cue;
      return { ...rest, anchor: /** @type {null} */ (null) };
    });
    return touched ? { ...entry, objectCues } : entry;
  });
  return {
    project: changed ? { ...project, scenes } : project,
    clearedAnchors,
  };
}
