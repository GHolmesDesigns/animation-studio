// @ts-check
export { importPreparedScene, summarizeScene } from './import-prepared-scene.js';
export { SceneSession, EMPTY_MESSAGE } from './session.js';
export {
  resolveTimeline, frameState, frameToTicks, ticksToFrame,
  TICKS_PER_SECOND, TICKS_PER_FRAME, FPS, PEN_SPEED_PX_PER_SECOND, PEN_LIFT_FRAMES,
  PACE_CEILING_PX_PER_SECOND, PACED_DRAWING_SHARE_MIN, PACED_DRAWING_SHARE_MAX,
  PACED_CHAIN_DISTANCE_PX, PACED_SHORT_HOP_PX, PACED_SHORT_HOP_MIN_LIFT_FRAMES,
  PACED_SHORT_HOP_MIN_LIFT_TICKS, PACED_MIN_LIFT_FRAMES, PACED_MIN_LIFT_TICKS,
} from './timeline.js';
export {
  renderFrame, renderFrameToBitmap, createTarget, BACKGROUND, PASS_WIDTH,
  DEFAULT_REVEAL_BRUSH_DIAMETER_PX, layerNotDrawnShare,
} from './render-frame.js';
export { loadLayerRasters, blitLayerRaster } from './layer-rasters.js';
export {
  loadPenAsset, loadDefaultPen, penPlacement, penStrokes, compositePen,
  DEFAULT_PEN_ID, DEFAULT_PEN_MANIFEST, PEN_LIFT_OFFSET_Y,
} from './pen.js';
export { ScenePlayer, PREVIEW_EMPTY_MESSAGE } from './player.js';
export { mixPlan } from './mix-plan.js';
export { readWavHeader, buildPcmWav, ticksToSample, WAV_FORMAT_PCM } from './wav.js';
export { validateManifest, SUPPORTED_SCHEMA_VERSION, MANIFEST_FILE, LIMITS } from './handoff-schema.js';
export { proposePaths, PROPOSAL_FILE, PROPOSAL_LIMITS } from './propose-paths.js';
export { proposeFillSweeps, checkFillAnalysis } from './propose-fill-sweeps.js';
export {
  analyzeFillSweeps,
  FILL_SWEEP_NOT_DRAWN_THRESHOLD,
  FILL_SWEEP_MIN_AREA_PX,
  FILL_SWEEP_BRUSH_DIAMETER_PX,
  FILL_SWEEP_SPACING_PX,
  FILL_SWEEP_COLOR_ROLE,
  FILL_SWEEP_METHOD,
} from './fill-sweep.js';
export {
  ProposalSession,
  validateProposal,
  readApprovedPlanFile,
  REVIEW_PROGRESS_FILE,
  APPROVED_PLAN_FILE,
  REVIEW_PROGRESS_VERSION,
  APPROVED_PLAN_VERSION,
} from './proposal-session.js';
export { assembleScene } from './assemble-scene.js';
export { parseDrawNumber, splitByDrawNumber, DRAW_NUMBER_MAX } from './draw-order.js';
export { checkArtworkIntake, INTAKE_SSIM_MIN } from './artwork-intake.js';
export {
  loadHandAsset, assessHandAsset, HAND_RENDER_SCALE, HAND_HEIGHT_SHARE_MIN, HAND_HEIGHT_SHARE_MAX,
  handRest, handReach, handReachError,
} from './hand-asset.js';
export { meanSsim } from './ssim.js';
export { analyzeLineArt, LINE_ART } from './line-art.js';
export { StrokeEditor } from './stroke-editor.js';
export { reorderObjectPaths, movePath, reversePath, replacePath, validateScene, objectPathIds, MIN_PATH_LENGTH_PX } from './stroke-edit.js';
