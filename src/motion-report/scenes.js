// @ts-check

/**
 * @typedef {{
 *   id: string,
 *   startFrame: number,
 *   endFrame: number,
 *   characterLayerIds: string[],
 *   stillFile?: string,
 * }} SceneWindow
 */

/**
 * Parse scene-start JSON. `endFrame` is exclusive; filled from the next start or video length.
 * @param {unknown} raw
 * @param {number} frameCount
 * @returns {{ ok: true, scenes: SceneWindow[] } | { ok: false, code: string, message: string }}
 */
export function parseSceneStarts(raw, frameCount) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ok: false,
      code: 'scenes.invalid',
      message: 'Scene starts must be a JSON object with a scenes array.',
    };
  }
  const scenesRaw = /** @type {{ scenes?: unknown }} */ (raw).scenes;
  if (!Array.isArray(scenesRaw) || scenesRaw.length === 0) {
    return {
      ok: false,
      code: 'scenes.invalid',
      message: 'Scene starts must list at least one scene.',
    };
  }

  /** @type {Array<{ id: string, startFrame: number, characterLayerIds: string[], stillFile?: string }>} */
  const parsed = [];
  for (let i = 0; i < scenesRaw.length; i += 1) {
    const s = scenesRaw[i];
    if (typeof s !== 'object' || s === null || Array.isArray(s)) {
      return {
        ok: false,
        code: 'scenes.invalid',
        message: `Scene entry ${i} must be an object.`,
      };
    }
    const id = /** @type {{ id?: unknown }} */ (s).id;
    const startFrame = /** @type {{ startFrame?: unknown }} */ (s).startFrame;
    if (typeof id !== 'string' || id.trim() === '') {
      return {
        ok: false,
        code: 'scenes.invalid',
        message: `Scene entry ${i} needs a non-empty id.`,
      };
    }
    if (typeof startFrame !== 'number' || !Number.isInteger(startFrame) || startFrame < 0) {
      return {
        ok: false,
        code: 'scenes.invalid',
        message: `Scene "${id}" startFrame must be a non-negative integer.`,
      };
    }
    const characterLayerIds = /** @type {{ characterLayerIds?: unknown }} */ (s).characterLayerIds;
    const stillFile = /** @type {{ stillFile?: unknown }} */ (s).stillFile;
    parsed.push({
      id,
      startFrame,
      characterLayerIds: Array.isArray(characterLayerIds)
        ? characterLayerIds.filter((x) => typeof x === 'string')
        : [],
      stillFile: typeof stillFile === 'string' ? stillFile : undefined,
    });
  }

  parsed.sort((a, b) => a.startFrame - b.startFrame);
  for (let i = 1; i < parsed.length; i += 1) {
    if (parsed[i].startFrame === parsed[i - 1].startFrame) {
      return {
        ok: false,
        code: 'scenes.invalid',
        message: `Scenes "${parsed[i - 1].id}" and "${parsed[i].id}" share the same startFrame.`,
      };
    }
  }

  if (parsed[0].startFrame >= frameCount || parsed[parsed.length - 1].startFrame >= frameCount) {
    return {
      ok: false,
      code: 'scenes.out-of-range',
      message: `Scene start frames must fall inside the video (0–${frameCount - 1}).`,
    };
  }
  for (const s of parsed) {
    if (s.startFrame >= frameCount) {
      return {
        ok: false,
        code: 'scenes.out-of-range',
        message: `Scene "${s.id}" startFrame ${s.startFrame} is outside the video (${frameCount} frames).`,
      };
    }
  }

  /** @type {SceneWindow[]} */
  const scenes = parsed.map((s, i) => ({
    ...s,
    endFrame: i + 1 < parsed.length ? parsed[i + 1].startFrame : frameCount,
  }));

  return { ok: true, scenes };
}
