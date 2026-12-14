// @ts-check
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { decodePng } from '../scene/png-decode.js';
import { loadProject } from '../project/io.js';
import { decodeMp4FrameRgb } from '../project/export-mp4.js';
import { buildContactSheet, rgbToPng } from './contact-sheet.js';
import { probeVideo, resolveTools, streamRgbFrames } from './decode-video.js';
import { finalInkDiff } from './final-ink.js';
import { formatMarkdown, stableStringify } from './format.js';
import { scoreSceneGates } from './gates.js';
import { handHeightGradingForScene } from './hand-height-grading.js';
import { parseSceneStarts } from './scenes.js';
import { frameStillSsim, scaleRgbNearest } from './ssim.js';
import { analyzeProjectScene, analyzeSceneTimeline } from './timeline-metrics.js';
import { FPS, HAND_MASK_MARGIN_PX } from './targets.js';
import { analyzeFrame, handHeightByObject, summarizeSceneVideo } from './video-metrics.js';
import { incomingWipeFramesForScene } from './scene-wipe.js';
import { SceneSession } from '../scene/session.js';
import { loadSceneObjectAssets } from './load-object-assets.js';
import {
  blanksFromSamples, measureObjectStartsFromVideo, pushBlankSample,
} from './measure-object-video.js';
import { latestObjectStartFrame, scoreObjectStarts } from './object-starts.js';
import { SYNC_POLICY, WHOLE_VIDEO_SYNC_POLICY, syncTargetsForScene } from './sync-targets.js';
import { wordAnchorsFromCues } from './word-anchors.js';
import { analyzePenBusy, anchoredGrading, penWaitsFromRows } from './pen-waits.js';
import { createReferenceTracker, summarizeReference } from './reference.js';
import { wholeVideoChecks } from './whole-video.js';

/** Analysis width for ink/hand metrics. Full resolution kept for SSIM and sheets. */
const ANALYSIS_WIDTH = 640;

/**
 * @typedef {{ code: string, message: string }} MotionError
 * @typedef {{
 *   videoPath: string,
 *   scenesPath: string,
 *   outDir: string,
 *   projectPath?: string,
 *   stillsDir?: string,
 *   ffmpegPath?: string,
 *   ffprobePath?: string,
 *   wholeVideo?: boolean,
 *   referencePath?: string,
 * }} MotionReportInput
 * @typedef {{ frames: number, referenceFrames: number | null, wallClockMs: number, peakRssBytes: number, msPerFrame: number }} MotionReportStats
 */

/**
 * Validate inputs without writing anything. Returns named refusals.
 * @param {MotionReportInput} input
 * @returns {MotionError[]}
 */
export function validateMotionReportInput(input) {
  /** @type {MotionError[]} */
  const errors = [];
  if (!input.videoPath || !existsSync(input.videoPath)) {
    errors.push({ code: 'video.missing', message: 'The MP4 path is missing or does not exist.' });
  } else {
    try {
      if (!statSync(input.videoPath).isFile()) {
        errors.push({ code: 'video.unreadable', message: 'The MP4 path is not a file.' });
      }
    } catch {
      errors.push({ code: 'video.unreadable', message: 'The MP4 path could not be read.' });
    }
  }
  if (!input.scenesPath || !existsSync(input.scenesPath)) {
    errors.push({ code: 'scenes.missing', message: 'The scene-starts JSON path is missing or does not exist.' });
  }
  if (!input.outDir || typeof input.outDir !== 'string' || input.outDir.trim() === '') {
    errors.push({ code: 'out.invalid', message: 'An output folder is required.' });
  }
  if (input.projectPath) {
    if (!existsSync(input.projectPath)) {
      errors.push({ code: 'project.missing', message: 'The project folder does not exist.' });
    }
  }
  if (input.stillsDir) {
    if (!existsSync(input.stillsDir) || !statSync(input.stillsDir).isDirectory()) {
      errors.push({ code: 'stills.missing', message: 'The approved-stills folder is missing or not a directory.' });
    }
  }
  if (input.wholeVideo) {
    if (!input.projectPath) {
      errors.push({ code: 'whole-video.needs-project', message: 'A whole-video run needs --project, for the scenes and the narration.' });
    }
    if (!input.stillsDir) {
      errors.push({ code: 'whole-video.needs-stills', message: "A whole-video run needs --stills, for each scene's final frame." });
    }
  }
  if (input.referencePath !== undefined) {
    if (!input.referencePath || !existsSync(input.referencePath) || !statSync(input.referencePath).isFile()) {
      errors.push({ code: 'reference.missing', message: 'The reference MP4 path is missing or does not exist.' });
    }
    if (!input.stillsDir) {
      errors.push({ code: 'reference.needs-stills', message: 'A reference run needs --stills, to match the reference\'s scenes to the stills.' });
    }
  }
  return errors;
}

/**
 * Resolve a still PNG for a scene id from an optional stills folder.
 * An explicit still file wins. Otherwise `NNN.png` wins. Otherwise the one
 * PNG whose name ends in `-NNN.png` or `_NNN.png`. Two or more of those is
 * `still.ambiguous`; none keeps `still.missing`.
 * @param {string | undefined} stillsDir
 * @param {string} sceneId
 * @param {string | undefined} stillFile
 * @returns {{ ok: true, path: string } | { ok: false, errors: MotionError[] } | { ok: true, path: null }}
 */
export function resolveStill(stillsDir, sceneId, stillFile) {
  if (!stillsDir) return { ok: true, path: null };
  if (stillFile) {
    const explicit = join(stillsDir, stillFile);
    if (existsSync(explicit)) return { ok: true, path: explicit };
    return missingStill(stillsDir, sceneId);
  }
  const exact = join(stillsDir, `${sceneId}.png`);
  if (existsSync(exact)) return { ok: true, path: exact };

  const dashSuffix = `-${sceneId}.png`;
  const underscoreSuffix = `_${sceneId}.png`;
  /** @type {string[]} */
  const matches = [];
  for (const entry of readdirSync(stillsDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (entry.name.endsWith(dashSuffix) || entry.name.endsWith(underscoreSuffix)) {
      matches.push(entry.name);
    }
  }
  matches.sort();
  if (matches.length === 1) return { ok: true, path: join(stillsDir, matches[0]) };
  if (matches.length > 1) {
    return {
      ok: false,
      errors: [{
        code: 'still.ambiguous',
        message: `More than one approved still matches scene "${sceneId}" in ${stillsDir}: ${matches.join(', ')}.`,
      }],
    };
  }
  return missingStill(stillsDir, sceneId);
}

/**
 * @param {string} stillsDir
 * @param {string} sceneId
 * @returns {{ ok: false, errors: MotionError[] }}
 */
function missingStill(stillsDir, sceneId) {
  return {
    ok: false,
    errors: [{
      code: 'still.missing',
      message: `No approved still found for scene "${sceneId}" in ${stillsDir}.`,
    }],
  };
}

/**
 * Run the motion report. On refusal, writes nothing under outDir.
 * @param {MotionReportInput} input
 * @returns {Promise<
 *   | { ok: true, reportPath: string, json: object, stats: MotionReportStats }
 *   | { ok: false, errors: MotionError[] }
 * >}
 */
export async function runMotionReport(input) {
  const startedAt = performance.now();
  const early = validateMotionReportInput(input);
  if (early.length > 0) return { ok: false, errors: early };

  const tools = resolveTools(input.ffmpegPath, input.ffprobePath);
  if (!tools.ok) return tools;

  const videoPath = resolve(input.videoPath);
  const scenesPath = resolve(input.scenesPath);
  const outDir = resolve(input.outDir);

  // Refuse if outDir already has report artifacts (avoid partial overwrite confusion).
  // Creating the folder is fine; writing starts only after full analysis succeeds in memory
  // for JSON, then assets. We stage into a temp sibling and rename — simpler: analyze first,
  // then write atomically by writing all files only at the end.

  const probed = await probeVideo(tools.ffprobe, videoPath);
  if (!probed.ok) return probed;

  let scenesJson;
  try {
    scenesJson = JSON.parse(readFileSync(scenesPath, 'utf8'));
  } catch {
    return {
      ok: false,
      errors: [{ code: 'scenes.invalid', message: 'Scene starts JSON could not be parsed.' }],
    };
  }
  const windows = parseSceneStarts(scenesJson, probed.frameCount);
  if (!windows.ok) {
    return { ok: false, errors: [{ code: windows.code, message: windows.message }] };
  }

  // Pre-check stills so we refuse before decode when a still is missing.
  /** @type {Map<string, { width: number, height: number, rgb: Uint8Array } | null>} */
  const stills = new Map();
  /** Scenes a whole-video run found no still for; it lists them instead of refusing. @type {string[]} */
  const missingStills = [];
  /** 5:4 approved stills that do not match the video's exact size. @type {Array<{ id: string, width: number, height: number }>} */
  const wrongSizeStills = [];
  for (const scene of windows.scenes) {
    const still = resolveStill(input.stillsDir, scene.id, scene.stillFile);
    if (!still.ok && input.wholeVideo && still.errors[0]?.code === 'still.missing') {
      missingStills.push(scene.id);
      stills.set(scene.id, null);
      continue;
    }
    if (!still.ok) return still;
    if (still.path === null) {
      stills.set(scene.id, null);
      continue;
    }
    try {
      const png = decodePng(readFileSync(still.path));
      const rgb = png.channels === 3
        ? png.data
        : rgbFromRgba(png.data, png.width, png.height);
      stills.set(scene.id, { width: png.width, height: png.height, rgb });
      if (probed.width * 4 === probed.height * 5
        && (png.width !== probed.width || png.height !== probed.height)) {
        wrongSizeStills.push({ id: scene.id, width: png.width, height: png.height });
      }
    } catch (e) {
      return {
        ok: false,
        errors: [{
          code: 'still.unreadable',
          message: `Approved still for scene "${scene.id}" could not be decoded: ${/** @type {Error} */ (e).message}`,
        }],
      };
    }
  }
  if (!input.wholeVideo && wrongSizeStills.length > 0) {
    const wrong = wrongSizeStills[0];
    return {
      ok: false,
      errors: [{
        code: 'still.size-mismatch',
        message: `Approved still for scene "${wrong.id}" is ${wrong.width}×${wrong.height}; the video is ${probed.width}×${probed.height}. The still was not resized.`,
      }],
    };
  }

  /** Optional project timeline metrics keyed by scene id. */
  /** @type {Map<string, ReturnType<typeof analyzeProjectScene>>} */
  const timelineByScene = new Map();
  /** @type {Map<string, Exclude<ReturnType<typeof loadSceneObjectAssets>, { ok: false }>>} */
  const objectAssetsByScene = new Map();
  /**
   * Selected-word anchors per scene, read from the project's object cues
   * (decision 0041). A scene with no entry here has no project to read them from.
   * @type {Map<string, import('./word-anchors.js').WordAnchor[]>}
   */
  const wordAnchorsByScene = new Map();
  /**
   * The pen-busy test per scene that has a word-anchored object (decision 0045).
   * A scene with no anchors has no entry here and is graded exactly as before.
   * @type {Map<string, ReturnType<typeof analyzePenBusy>>}
   */
  const penBusyByScene = new Map();
  let wordAnchorsUnavailable = 'no project document was read, so there are no word anchors';
  /** @type {string | null} */
  let projectRoot = null;
  /** For a whole-video run: the project's scene ids and narration length. @type {string[]} */
  let projectSceneIds = [];
  /** @type {number | null} */
  let narrationDurationTicks = null;
  if (input.projectPath) {
    const projectPath = resolve(input.projectPath);
    const loaded = loadProject(projectPath);
    if (!loaded.ok) {
      // A folder with project.json is a project; surface its errors (including
      // missing layer PNGs) instead of re-trying it as a prepared scene.
      if (existsSync(join(projectPath, 'project.json'))) {
        const first = loaded.errors?.[0];
        return {
          ok: false,
          errors: first ? [{
            code: first.code === 'layer.file-missing' ? 'layer.png-missing' : (first.code ?? 'project.unreadable'),
            message: first.message
              ?? 'The project folder could not be opened.',
          }] : [{
            code: 'project.unreadable',
            message: 'The project folder could not be opened.',
          }],
        };
      }
      // Also try a single prepared-scene folder.
      const session = new SceneSession();
      const opened = session.open(projectPath);
      if (!opened.ok) {
        return {
          ok: false,
          errors: [{
            code: 'project.unreadable',
            message: loaded.errors?.[0]?.message
              ?? opened.errors?.[0]?.message
              ?? 'The project folder could not be opened.',
          }],
        };
      }
      const only = windows.scenes[0];
      const sceneId = only?.id ?? opened.scene.id;
      timelineByScene.set(
        sceneId,
        analyzeSceneTimeline(
          opened.scene,
          null,
          only?.characterLayerIds ?? [],
        ),
      );
      projectRoot = projectPath;
      projectSceneIds = [opened.scene.id];
      wordAnchorsUnavailable = 'a single prepared-scene folder has no narration words or word anchors';
      const assets = loadSceneObjectAssets(opened.scene, projectRoot);
      if (!assets.ok) return assets;
      objectAssetsByScene.set(sceneId, assets);
    } else {
      projectRoot = loaded.project.directory ?? projectPath;
      projectSceneIds = loaded.project.scenes.map((entry) => entry.scene.id);
      narrationDurationTicks = loaded.project.narration?.durationTicks ?? null;
      const narrationWords = loaded.project.narration?.words ?? null;
      if (!narrationWords || narrationWords.length === 0) {
        wordAnchorsUnavailable = 'the project has no narration words, so no object can be anchored';
      }
      for (const entry of loaded.project.scenes) {
        const match = windows.scenes.find((s) => s.id === entry.scene.id
          || entry.scene.id.endsWith(s.id)
          || s.id.endsWith(entry.scene.id));
        const characterLayerIds = match?.characterLayerIds ?? [];
        const sceneId = match?.id ?? entry.scene.id;
        timelineByScene.set(
          sceneId,
          analyzeProjectScene(entry, characterLayerIds),
        );
        if (narrationWords && narrationWords.length > 0) {
          const anchors = wordAnchorsFromCues(entry.objectCues ?? [], narrationWords);
          wordAnchorsByScene.set(sceneId, anchors);
          if (anchors.length > 0) {
            penBusyByScene.set(sceneId, analyzePenBusy({
              entry,
              words: narrationWords,
              sceneStartFrame: match?.startFrame ?? null,
            }));
          }
        }
        const assets = loadSceneObjectAssets(entry.scene, projectRoot);
        if (!assets.ok) return assets;
        objectAssetsByScene.set(sceneId, assets);
      }
    }
  }

  // Per-scene accumulators.
  /** @type {Map<string, { ink: number[], hands: import('./video-metrics.js').HandFrame[], lastRgb: Buffer | null, flagged: Map<string, Buffer> }>} */
  const buckets = new Map();
  for (const s of windows.scenes) {
    buckets.set(s.id, {
      ink: [],
      hands: [],
      lastRgb: null,
      flagged: new Map(),
    });
  }

  /** @type {Array<{ rgb: Buffer, width: number, height: number, frame: number }>} */
  const contactFrames = [];
  const contactStride = Math.max(1, Math.round(probed.fps));
  /** @type {number[]} */
  const blankDarkPerFrame = [];

  const analysisHeight = Math.max(1, Math.round((probed.height * ANALYSIS_WIDTH) / probed.width));
  const analysisMargin = Math.max(
    1,
    Math.round(HAND_MASK_MARGIN_PX * (analysisHeight / probed.height)),
  );

  const decoded = await streamRgbFrames(
    tools.ffmpeg,
    videoPath,
    probed.width,
    probed.height,
    (frameIndex, rgb) => {
      if (frameIndex % contactStride === 0) {
        contactFrames.push({
          rgb: Buffer.from(rgb),
          width: probed.width,
          height: probed.height,
          frame: frameIndex,
        });
      }
      pushBlankSample(rgb, probed.width, probed.height, blankDarkPerFrame);
      const scene = windows.scenes.find(
        (s) => frameIndex >= s.startFrame && frameIndex < s.endFrame,
      );
      if (!scene) return;
      const bucket = buckets.get(scene.id);
      if (!bucket) return;
      const small = scaleRgbNearest(rgb, probed.width, probed.height, ANALYSIS_WIDTH, analysisHeight);
      const local = analyzeFrame(small, ANALYSIS_WIDTH, analysisHeight, analysisMargin);
      bucket.ink.push(local.ink);
      bucket.hands.push(local.hand);
      if (frameIndex === scene.endFrame - 1) {
        bucket.lastRgb = Buffer.from(rgb);
      }
    },
  );
  if (!decoded.ok) return decoded;

  const blankRuns = blanksFromSamples(blankDarkPerFrame);

  /** @type {Map<string, import('./object-starts.js').ObjectStartRow[]>} */
  const objectStartRowsByScene = new Map();
  const reportedBlanks = blankRuns;
  /** @type {Array<{
   *   id: string,
   *   narrationStartFrame: number,
   *   narrationEndFrame: number,
   *   measureStartFrame: number,
   *   measureEndFrame: number,
   *   blankStartFrame: number | null,
   *   blankEndFrame: number | null,
   * }> | null} */
  let measureWindows = null;

  if (objectAssetsByScene.size > 0) {
    const measured = await measureObjectStartsFromVideo({
      ffmpeg: tools.ffmpeg,
      videoPath,
      videoWidth: probed.width,
      videoHeight: probed.height,
      frameCount: decoded.frameCount,
      scenes: windows.scenes,
      blanks: blankRuns,
      assetsByScene: objectAssetsByScene,
      streamRgbFrames,
    });
    if (!measured.ok) return measured;
    measureWindows = measured.windows;
    for (const scene of windows.scenes) {
      const videoStarts = measured.byScene.get(scene.id) ?? [];
      const timeline = timelineByScene.get(scene.id);
      const timelineObjects = timeline && Array.isArray(/** @type {any} */ (timeline).objects)
        ? /** @type {Array<{ layerId: string, name: string, startFrame: number }>} */ (
          /** @type {any} */ (timeline).objects
        )
        : null;
      const penBusy = penBusyByScene.get(scene.id);
      objectStartRowsByScene.set(
        scene.id,
        scoreObjectStarts(
          videoStarts,
          syncTargetsForScene(scene.id),
          timelineObjects,
          {
            sceneNarrationStart: scene.startFrame,
            wordAnchors: wordAnchorsByScene.get(scene.id) ?? null,
            wordAnchorsUnavailable,
            // Only an anchored scene whose pen-busy test ran can exempt a wait.
            penBusy: penBusy?.ok ? penBusy.byLayer : null,
            // Decision 0052: a whole video grades every word-anchored object
            // and does not read the excerpt table.
            wholeVideo: input.wholeVideo === true,
          },
        ),
      );
    }
  }

  if (decoded.frameCount !== probed.frameCount) {
    // Prefer the streamed count when probe nb_frames was estimated.
    // Scene windows were built from probe; if stream is shorter, refuse.
    if (decoded.frameCount < windows.scenes[windows.scenes.length - 1].startFrame + 1) {
      return {
        ok: false,
        errors: [{
          code: 'video.unreadable',
          message: `Decoded ${decoded.frameCount} frames but scene starts require more.`,
        }],
      };
    }
  }

  // Approved-cut reference (C069): read only, it sets no result. Analyze it
  // before grading so a unique match can supply the final scene's hand band.
  /** @type {object | null} */
  let reference = null;
  /** @type {number | null} */
  let referenceFrames = null;
  if (input.referencePath) {
    const referencePath = resolve(input.referencePath);
    const refProbe = await probeVideo(tools.ffprobe, referencePath);
    if (!refProbe.ok) {
      return { ok: false, errors: refProbe.errors.map((e) => ({ code: 'reference.unreadable', message: `Reference: ${e.message}` })) };
    }
    if (refProbe.fps !== probed.fps) {
      return {
        ok: false,
        errors: [{ code: 'reference.fps-mismatch', message: `The reference runs at ${refProbe.fps} fps and the video at ${probed.fps}; both must match.` }],
      };
    }
    const refAnalysisHeight = Math.max(1, Math.round((refProbe.height * ANALYSIS_WIDTH) / refProbe.width));
    const tracker = createReferenceTracker({
      width: refProbe.width,
      height: refProbe.height,
      analysisWidth: ANALYSIS_WIDTH,
      analysisHeight: refAnalysisHeight,
      analysisMargin: Math.max(1, Math.round(HAND_MASK_MARGIN_PX * (refAnalysisHeight / refProbe.height))),
    });
    const refDecoded = await streamRgbFrames(
      tools.ffmpeg, referencePath, refProbe.width, refProbe.height,
      (frameIndex, rgb) => tracker.push(frameIndex, rgb),
    );
    if (!refDecoded.ok) {
      return { ok: false, errors: refDecoded.errors.map((e) => ({ code: 'reference.unreadable', message: `Reference: ${e.message}` })) };
    }
    referenceFrames = refDecoded.frameCount;
    const summary = summarizeReference({
      tracked: tracker.finish(),
      width: refProbe.width,
      height: refProbe.height,
      analysisWidth: ANALYSIS_WIDTH,
      analysisHeight: refAnalysisHeight,
      stills: windows.scenes.flatMap((scene) => {
        const still = stills.get(scene.id);
        return still ? [{ sceneId: scene.id, ...still }] : [];
      }),
      scenes: windows.scenes,
    });
    reference = {
      path: basename(referencePath),
      sha256: sha256File(referencePath),
      width: refProbe.width,
      height: refProbe.height,
      fps: refProbe.fps,
      ...summary,
    };
  }

  /** @type {object[]} */
  const sceneReports = [];
  /** Final-frame ink against the still, on a whole-video run only (C167). @type {Map<string, { missing: number, extra: number }>} */
  const finalInk = new Map();
  const frameSizeGraded = (probed.width * 9 === probed.height * 16)
    || (probed.width * 4 === probed.height * 5);

  for (let sceneIndex = 0; sceneIndex < windows.scenes.length; sceneIndex += 1) {
    const scene = windows.scenes[sceneIndex];
    const bucket = /** @type {{ ink: number[], hands: import('./video-metrics.js').HandFrame[], lastRgb: Buffer | null }} */ (
      buckets.get(scene.id)
    );
    // Export wipes the first 15 frames of every scene after the first
    // (decision 0064). Exclude those from fullest-frame and drawing span (C100).
    const video = summarizeSceneVideo(bucket.ink, bucket.hands, ANALYSIS_WIDTH, analysisHeight, {
      incomingWipeFrames: incomingWipeFramesForScene(sceneIndex, windows.scenes.length),
    });
    const timeline = timelineByScene.get(scene.id) ?? null;

    let finalSsim = null;
    const still = stills.get(scene.id) ?? null;
    const stillSizeMatches = still
      && !wrongSizeStills.some((wrong) => wrong.id === scene.id);
    if (input.wholeVideo && frameSizeGraded && stillSizeMatches && bucket.lastRgb) {
      finalInk.set(scene.id, finalInkDiff(
        bucket.lastRgb,
        probed.width,
        probed.height,
        still.rgb,
        still.width,
        still.height,
        { width: probed.width, height: probed.height },
      ));
    }
    if (frameSizeGraded && stillSizeMatches && bucket.lastRgb) {
      finalSsim = frameStillSsim(
        bucket.lastRgb,
        probed.width,
        probed.height,
        still.rgb,
        still.width,
        still.height,
        { width: probed.width, height: probed.height },
      );
    }

    const timelineObjects = timeline && Array.isArray(/** @type {any} */ (timeline).objects)
      ? /** @type {Array<{ layerId: string, name: string }>} */ (/** @type {any} */ (timeline).objects)
      : null;
    const handByObject = timelineObjects
      ? handHeightByObject(
        bucket.hands,
        Array.isArray(/** @type {any} */ (timeline).penWindows)
          ? /** @type {Array<{ layerId: string, startFrame: number, endFrame: number }>} */ (
            /** @type {any} */ (timeline).penWindows
          )
          : [],
        timelineObjects,
      )
      : undefined;

    // A scene with at least one word-anchored object is timed to the narration
    // (decision 0045). A scene run without a project, or without narration
    // words, has no known anchors and is graded exactly as before.
    const anchored = (wordAnchorsByScene.get(scene.id)?.length ?? 0) > 0;
    const penBusy = penBusyByScene.get(scene.id);

    const referenceScene = /** @type {any} */ (reference)?.scenes?.find((row) => row.id === scene.id);
    const handHeightGrading = handHeightGradingForScene({
      wholeVideo: input.wholeVideo === true,
      sceneIndex,
      sceneCount: windows.scenes.length,
      referenceHandHeight: referenceScene?.referenceMeasures?.medianHandHeightShare ?? null,
    });

    const hasHandSpeed = Number.isFinite(video.handCentroidSpeedP50);
    const hasPenSpeed = timeline && Number.isFinite(/** @type {any} */ (timeline).penTipSpeedP50);
    /** @type {'handCentroid' | 'penTip' | 'none'} */
    let speedSource = 'none';
    if (hasHandSpeed) speedSource = 'handCentroid';
    else if (hasPenSpeed) speedSource = 'penTip';

    const gates = scoreSceneGates({
      drawingShare: video.drawingShare,
      holdSeconds: video.holdSeconds,
      longestStallSeconds: video.longestStallSeconds,
      handOnScreenShare: video.handOnScreenShare,
      medianHandHeightShare: video.medianHandHeightShare,
      handCentroidSpeedP50: video.handCentroidSpeedP50,
      handCentroidSpeedP90: video.handCentroidSpeedP90,
      penTipSpeedP50: timeline && 'penTipSpeedP50' in timeline
        ? /** @type {number} */ (timeline.penTipSpeedP50)
        : undefined,
      penTipSpeedP90: timeline && 'penTipSpeedP90' in timeline
        ? /** @type {number} */ (timeline.penTipSpeedP90)
        : undefined,
      liftLessJumps: timeline && 'liftLessJumps' in timeline
        ? /** @type {number} */ (timeline.liftLessJumps)
        : undefined,
      characterFirst: timeline && 'characterFirst' in timeline
        ? /** @type {'pass'|'fail'|'na'} */ (timeline.characterFirst)
        : 'na',
      finalSsim,
      speedSource,
      anchoredScene: anchored,
      handByObject,
      wholeVideo: input.wholeVideo === true,
      handHeightBand: handHeightGrading.band,
      ...(handHeightGrading.referenceHandHeight === null
        ? {}
        : {
          handHeightReference: handHeightGrading.referenceHandHeight,
          handHeightReferenceRule: handHeightGrading.referenceRule,
        }),
    });

    const objectStarts = objectStartRowsByScene.get(scene.id) ?? null;
    const measureWindow = measureWindows?.find((w) => w.id === scene.id) ?? null;

    // Additions that exist only in an anchored scene.
    const anchoredAdditions = anchored
      ? {
        penWaits: penWaitsFromRows(
          objectStarts ?? [],
          penBusy?.ok ? penBusy.byLayer : null,
        ),
        anchoredGrading: anchoredGrading(
          penBusy?.ok
            ? { ran: true }
            : { ran: false, reason: penBusy?.reason ?? 'the pen-busy test was not set up for this scene' },
        ),
      }
      : {};

    sceneReports.push({
      id: scene.id,
      startFrame: scene.startFrame,
      endFrame: scene.endFrame,
      video: {
        drawingShare: video.drawingShare,
        drawingFrames: video.drawingFrames,
        holdSeconds: video.holdSeconds,
        holdFrames: video.holdFrames,
        longestStallSeconds: video.longestStallSeconds,
        longestStallFrames: video.longestStallFrames,
        stallStartFrame: video.stallStartFrame,
        stallEndFrame: video.stallEndFrame,
        handOnScreenShare: video.handOnScreenShare,
        medianHandHeightShare: Number.isFinite(video.medianHandHeightShare)
          ? video.medianHandHeightShare
          : null,
        handCentroidSpeedP50: Number.isFinite(video.handCentroidSpeedP50)
          ? video.handCentroidSpeedP50
          : null,
        handCentroidSpeedP90: Number.isFinite(video.handCentroidSpeedP90)
          ? video.handCentroidSpeedP90
          : null,
        speedSource,
        finalSsim,
      },
      timeline,
      gates,
      objectStarts,
      measureWindow,
      drawingShare: video.drawingShare,
      holdSeconds: video.holdSeconds,
      longestStallSeconds: video.longestStallSeconds,
      handOnScreenShare: video.handOnScreenShare,
      speedSource,
      handByObject,
      ...(!frameSizeGraded ? { gradeStatus: 'not-graded' } : {}),
      ...anchoredAdditions,
    });
  }

  // Whole-video checks (C069): beside the scene results, changing none of them.
  const wholeVideo = input.wholeVideo
    ? wholeVideoChecks({
      videoFrames: decoded.frameCount,
      scenes: windows.scenes,
      projectSceneIds,
      narrationDurationTicks,
      missingStills,
      wrongSizeStills,
      finalSsim: new Map(sceneReports.map((s) => [
        /** @type {any} */ (s).id,
        /** @type {any} */ (s).video.finalSsim,
      ])),
      finalInk,
      videoWidth: probed.width,
      videoHeight: probed.height,
    })
    : null;

  // Collect flagged absolute frames to re-extract (stall midpoints + jump frames
  // + the latest object start when object rows are present).
  /** @type {Array<{ absFrame: number, label: string }>} */
  const flagRequests = [];
  for (const scene of windows.scenes) {
    const report = /** @type {any} */ (sceneReports.find((s) => s.id === scene.id));
    if (!report) continue;
    if (report.video.stallStartFrame !== null && report.video.stallEndFrame !== null) {
      const mid = scene.startFrame
        + Math.floor((report.video.stallStartFrame + report.video.stallEndFrame) / 2);
      flagRequests.push({ absFrame: mid, label: `${scene.id}-stall` });
    }
    const jumps = report.timeline?.jumps ?? [];
    for (const j of jumps) {
      flagRequests.push({
        absFrame: scene.startFrame + j.endFrame,
        label: `${scene.id}-jump-${j.fromPathId}`,
      });
    }
    const latestObject = latestObjectStartFrame(report.objectStarts ?? []);
    if (latestObject !== null) {
      flagRequests.push({
        absFrame: latestObject,
        label: `${scene.id}-latest-object`,
      });
    }
  }
  const uniqueFlags = dedupeFlags(flagRequests).slice(0, 12);
  /** @type {Array<{ label: string, frame: number, rgb: Buffer, width: number, height: number }>} */
  const flaggedImages = [];
  for (const f of uniqueFlags) {
    const decodedFlag = await decodeMp4FrameRgb(videoPath, f.absFrame, {
      width: probed.width,
      height: probed.height,
      ffmpegPath: tools.ffmpeg,
    });
    if (!decodedFlag.ok) continue;
    flaggedImages.push({
      label: f.label,
      frame: f.absFrame,
      rgb: Buffer.from(decodedFlag.rgb),
      width: probed.width,
      height: probed.height,
    });
  }

  /** @type {object[]} */
  const flaggedEvents = [];
  for (const scene of windows.scenes) {
    const report = /** @type {any} */ (sceneReports.find((s) => s.id === scene.id));
    if (!report) continue;
    if (report.video.stallStartFrame !== null && report.video.stallEndFrame !== null
      && report.video.longestStallFrames > 0) {
      flaggedEvents.push({
        type: 'stall',
        sceneId: scene.id,
        startFrame: scene.startFrame + report.video.stallStartFrame,
        endFrame: scene.startFrame + report.video.stallEndFrame,
        durationFrames: report.video.longestStallFrames,
      });
    }
    for (const j of report.timeline?.jumps ?? []) {
      flaggedEvents.push({
        type: 'liftLessJump',
        sceneId: scene.id,
        frame: scene.startFrame + j.endFrame,
        jumpPx: j.jumpPx,
        liftFrames: j.liftFrames,
        fromPathId: j.fromPathId,
        toPathId: j.toPathId,
      });
    }
  }

  const json = {
    schemaVersion: 1,
    fps: FPS,
    ...(!frameSizeGraded ? {
      gradeStatus: {
        result: 'not-graded',
        reason: `The ${probed.width}×${probed.height} video size is not graded. No Pass is assigned.`,
      },
    } : {}),
    video: {
      path: basename(videoPath),
      width: probed.width,
      height: probed.height,
      fps: probed.fps,
      frameCount: decoded.frameCount,
      sha256: sha256File(videoPath),
    },
    blankRuns: reportedBlanks,
    // Only reports that scored object starts say how: the gate target and the
    // reference-only comparison (decision 0041).
    ...(objectStartRowsByScene.size > 0 ? {
      objectStartPolicy: input.wholeVideo === true ? WHOLE_VIDEO_SYNC_POLICY : SYNC_POLICY,
    } : {}),
    scenes: sceneReports.map((s) => ({
      id: s.id,
      startFrame: s.startFrame,
      endFrame: s.endFrame,
      video: s.video,
      timeline: s.timeline,
      gates: s.gates,
      handByObject: s.handByObject,
      ...(s.gradeStatus ? { gradeStatus: s.gradeStatus } : {}),
      measureWindow: /** @type {any} */ (s).measureWindow,
      objectStarts: /** @type {any} */ (s).objectStarts,
      // Only a scene with a word-anchored object carries these (decision 0045).
      ...(/** @type {any} */ (s).anchoredGrading
        ? {
          penWaits: /** @type {any} */ (s).penWaits,
          anchoredGrading: /** @type {any} */ (s).anchoredGrading,
        }
        : {}),
    })),
    flaggedEvents,
    flaggedFrames: flaggedImages.map((f) => ({
      label: f.label,
      frame: f.frame,
    })),
    // Only a run asked for them carries these (C069).
    ...(wholeVideo ? { wholeVideo } : {}),
    ...(reference ? { reference } : {}),
  };

  const markdown = formatMarkdown({
    videoPath: basename(videoPath),
    ...(!frameSizeGraded ? {
      gradeStatus: `Frame size ${probed.width}×${probed.height} is not graded. No Pass is assigned.`,
    } : {}),
    blankRuns: reportedBlanks,
    scenes: sceneReports.map((s) => ({
      id: s.id,
      gates: s.gates,
      drawingShare: s.drawingShare,
      holdSeconds: s.holdSeconds,
      longestStallSeconds: s.longestStallSeconds,
      handOnScreenShare: s.handOnScreenShare,
      speedSource: s.speedSource,
      handByObject: s.handByObject,
      objectStarts: /** @type {any} */ (s).objectStarts,
      startFrame: s.startFrame,
      video: s.video,
      ...(/** @type {any} */ (s).anchoredGrading
        ? {
          penWaits: /** @type {any} */ (s).penWaits,
          anchoredGrading: /** @type {any} */ (s).anchoredGrading,
        }
        : {}),
    })),
    wholeVideo,
    reference,
  });

  // Write only after success: wipe empty/new out dir contents of our artifacts.
  mkdirSync(outDir, { recursive: true });
  const reportJson = stableStringify(json);
  writeFileSync(join(outDir, 'motion-report.json'), reportJson);
  writeFileSync(join(outDir, 'motion-report.md'), markdown);

  const sheet = buildContactSheet(
    contactFrames.map((f) => ({ rgb: f.rgb, width: f.width, height: f.height })),
    { thumbWidth: 320, thumbHeight: 180, columns: Math.min(12, Math.max(1, contactFrames.length)) },
  );
  writeFileSync(join(outDir, 'contact-sheet.png'), sheet.png);

  if (flaggedImages.length > 0) {
    const strip = buildContactSheet(
      flaggedImages.map((f) => ({
        rgb: f.rgb,
        width: probed.width,
        height: probed.height,
      })),
      {
        thumbWidth: 320,
        thumbHeight: 180,
        columns: Math.min(12, flaggedImages.length),
      },
    );
    writeFileSync(join(outDir, 'flagged-frames.png'), strip.png);
  } else {
    const blank = rgbToPng(Buffer.alloc(320 * 180 * 3, 255), 320, 180);
    writeFileSync(join(outDir, 'flagged-frames.png'), blank);
  }

  writeFileSync(join(outDir, 'flagged-frames.json'), stableStringify({
    frames: flaggedImages.map((f) => ({
      label: f.label,
      frame: f.frame,
    })),
  }));

  // Wall-clock and peak memory (C069). Not part of the report, which stays
  // byte-identical across runs; a whole-video or reference run writes them to
  // run-stats.json beside it.
  const wallClockMs = Math.round(performance.now() - startedAt);
  /** @type {MotionReportStats} */
  const stats = {
    frames: decoded.frameCount,
    referenceFrames,
    wallClockMs,
    peakRssBytes: process.resourceUsage().maxRSS * 1024,
    msPerFrame: Number((wallClockMs / decoded.frameCount).toFixed(3)),
  };
  if (input.wholeVideo || input.referencePath) {
    writeFileSync(join(outDir, 'run-stats.json'), `${JSON.stringify(stats, null, 2)}\n`);
  }

  return {
    ok: true,
    reportPath: join(outDir, 'motion-report.json'),
    json,
    stats,
  };
}

/**
 * @param {Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 */
function rgbFromRgba(rgba, width, height) {
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, p = 0, q = 0; i < width * height; i += 1, p += 4, q += 3) {
    rgb[q] = rgba[p];
    rgb[q + 1] = rgba[p + 1];
    rgb[q + 2] = rgba[p + 2];
  }
  return rgb;
}

/** @param {string} filePath */
function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

/**
 * @param {Array<{ absFrame: number, label: string }>} flags
 */
function dedupeFlags(flags) {
  /** @type {Map<string, { absFrame: number, label: string }>} */
  const map = new Map();
  for (const f of flags) {
    const key = `${f.absFrame}:${f.label}`;
    if (!map.has(key)) map.set(key, f);
  }
  return [...map.values()].sort((a, b) => a.absFrame - b.absFrame || a.label.localeCompare(b.label));
}
