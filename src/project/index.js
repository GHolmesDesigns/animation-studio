// @ts-check
export {
  PROJECT_SCHEMA_VERSION, PROJECT_FILE, PROJECT_KIND, SCENES_DIR, RENDERS_DIR, NARRATION_DIR,
  MUSIC_DIR, MUSIC_GAIN_MIN_DB, MUSIC_GAIN_MAX_DB, DEFAULT_MUSIC_GAIN_DB,
  PROJECT_LIMITS, validateProjectDocument, isSafeRelativeDirectory,
} from './project-schema.js';
export { migrateProjectDocument, MIGRATIONS } from './migrate.js';
export { authorTiming, timelineFromAuthored } from './timing.js';
export {
  applyCues, deriveObjectCues, setSceneCue, setSceneHold, setScenePhrase, setObjectCue,
  setObjectDrawDuration, setObjectReveal, setObjectAnchor, setObjectVisibleFrom, fitSceneDrawWindow,
  videoDurationTicks, narrationOverrun, absoluteFrameFromTicks, absoluteObjectFrame,
  isFrameAligned,
} from './cues.js';
export {
  DEFAULT_REVEAL_DURATION_FRAMES, DEFAULT_REVEAL_DURATION_TICKS,
  REVEAL_MODES, WIPE_DIRECTIONS, defaultObjectReveal, normalizeObjectReveal,
  isNonPenReveal, cloneObjectCue, withTimelineReveals, penSuppressedAt,
} from './reveal.js';
export { importNarration } from './narration.js';
export { importMusic, setMusicGain, removeMusic } from './music.js';
export { importNarrationWords, secondsToTicks } from './narration-words.js';
export { withoutObjectAnchors } from './object-anchor.js';
export { ProjectPreview, openProjectPreview } from './preview.js';
export { migrateSnapshotDocument, SNAPSHOT_MIGRATIONS } from './snapshot-migrate.js';
export {
  setLayerFlip, setLayerHidden, setLayerLocked, setLayerOpacity, setLayerScaleRotate,
  setLayerTranslate, setSceneLayerStack,
  withTimelineComposeHidden, composeHiddenLayerIds,
} from './layers.js';
export { createProject, loadProject, saveProject, reviseProjectScene, remasterScene } from './io.js';
export {
  addBlankScene, allocateSceneId, deleteScene, duplicateScene, reorderScenes,
} from './scenes.js';
export { ProjectSession, PROJECT_EMPTY_MESSAGE, summarizeProject } from './session.js';
export {
  SNAPSHOT_SCHEMA_VERSION, SNAPSHOT_FILE, SNAPSHOT_KIND, SNAPSHOT_FONTS_DIR,
  SNAPSHOT_SCENES_DIR, SNAPSHOT_NARRATION_DIR, SNAPSHOT_MUSIC_DIR, SNAPSHOT_PEN_DIR, SNAPSHOT_LIMITS,
  DEFAULT_EXPORT_SETTINGS, validateSnapshotDocument, isSafeSnapshotPath,
} from './snapshot-schema.js';
export {
  engineIdentity, preflightFreeze, freezeRenderSnapshot, loadRenderSnapshot,
  buildInputIdentities,
} from './snapshot.js';
export {
  DECODED_FRAME_MAX_CHANNEL_DELTA, DECODED_FRAME_MAX_MEAN_ABS_ERROR,
  composeExportFrame, cueProjectFrame, exportFrameCount, fitToExportSize,
  measureDecodedTolerance, penForSnapshot, rawFrameSha256, resolveSceneFrame,
  scaleNearest, snapshotMixPlan,
} from './export-compose.js';
export { exportNarratedMp4, exportSnapshotDirectory, decodeMp4FrameRgb } from './export-mp4.js';
export { resolveBinary, probeMedia } from './export-ffmpeg.js';
