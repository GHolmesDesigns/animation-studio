// Local studio page client. No CDN, no remote assets.
import { bindEditorLayout, createProjectFetch, saveStateText } from './editor-layout.js';
import { renderSceneSequenceNotice, postScenePlacement } from './scene-sequence.js';
import {
  cuePreviewFrame,
  layerFinishedFrame,
  sceneFinishedBoundaryFrame,
  projectMetaRows,
  sceneIsCovered,
  saveSceneTiming,
  sceneTimingView,
  scrubMaxFrame,
  timingErrorMessage,
} from './scene-timing.js';
import { isSpokenNarrationWord, narrationWordRows, saveObjectTiming } from './object-timing.js';
import { createSelectedItemPanel, isPathlessDrawLayer, layerCueToSceneTime, MAX_SCENE_PHRASE_LENGTH, panelFieldValue, panelLayerStart, shouldSelectDraggedScene } from './selected-item-panel.js';
import {
  renderTimeline,
  setTimelinePlayhead,
  revealTimelineFrame,
  resetTimeline,
} from './timeline.js';
import { createTimelineDragQueue } from './timeline-drag-queue.js';
import { createWaveformLoader } from './timeline-audio.js';
import { createWordPicker, nextOpeningScene } from './word-picker.js';
import { closingSceneId, createOpeningWordList } from './opening-word-list.js';
import { createSceneNavigation } from './scene-navigation.js';
import { createPanelSaveQueue } from './panel-save-queue.js';
import { createTimingReceipt, matchedTimingChanges, timingChangeMessage, timingFieldId } from './timing-receipt.js';
import { createTimingWriteBarrier } from './timing-write-barrier.js';
import {
  applyEditorMode,
  EDITOR_MODES,
  editorModeHref,
  parseEditorMode,
} from './editor-mode.js';
import {
  bindHistoryControls,
  historySceneHref,
  historySelectionAfterStep,
} from './history-controls.js';
import {
  composeSceneHref,
  composeSceneIdAfterAdd,
  composeSceneIdAfterDuplicate,
  composeScenesFromSummary,
  parseComposeScene,
  focusComposeSceneRow,
  postComposeSceneWrite,
  resolveComposeSceneId,
  setComposeSceneStatus,
} from './compose-scenes.js';
import {
  composeSceneFinishedFrame,
  fetchComposePreviewPng,
  setComposePreviewStatus,
} from './compose-preview.js';
import {
  bindComposeLaterTabs,
  postComposeLayerWrite,
  renderComposeLayerList,
  setComposeLayerStatus,
} from './compose-layers.js';
import {
  activateComposeDockTab,
  bindComposeDockTabs,
  composeUploadProgressLabel,
  postComposePsdImport,
  renderComposeUploadGroups,
  setComposeUploadStatus,
  uploadComposePsd,
  xhrComposePsdUpload,
} from './compose-uploads.js';
import {
  applyComposeTraceButtonState,
  composeLayerTraceMark,
  composeTraceDisabledReason,
  composeTraceProgressLabel as formatComposeTraceProgress,
  composeTraceProgressRatio,
  postComposeSceneTrace,
} from './compose-trace.js';
import { bindComposeCanvasPointer } from './compose-canvas.js';
import { bindComposeKeyboardShortcuts } from './compose-keyboard.js';
import { renderComposeFacts } from './compose-facts.js';
import { renderComposeSceneStrip } from './compose-scene-strip.js';
import {
  renderComposeArrange,
  showComposeArrangeError,
} from './compose-arrange.js';
import {
  bindLaterRail,
  bindNewProject,
  newProjectComposeHref,
  renderProjectCards,
  renderRecentExports,
  renderProposalLinks,
  showHomeNotice,
} from './workspace-home.js';
import { applyFrameAspect } from './frame-size.js';
import { isPlaybackShortcut, previewAudioUrl, PreviewAudioClock, PreviewFrameQueue, PreviewPlayback } from './preview-transport.js';
import { hidePreviewPicture, previewClockMaximum, previewPreparationProgress, updatePreviewPictureStatus } from './preview-picture.js';
import { formatExportProgress, formatLength, formatMoment, formatPreviewPreparation, TICKS_PER_FRAME } from './time.js';
import { renderPreviewTime } from './preview-time.js';
import {
  renderExportQueueResult,
  renderOutputMatrix,
  renderPreflight,
} from './deliver-layout.js';
import {
  narrationDoneStatus,
  narrationProgressLabel,
  postAnimateNarration,
  postAnimateNarrationWords,
  renderAnimateNarration,
  setAnimateNarrationStatus,
  transcriptionNeedsWordsFile,
} from './animate-narration.js';
import { deleteAnimateMusic, postAnimateMusic, postAnimateMusicLevel, renderAnimateMusic } from './animate-music.js';
import {
  postAnimateTimeToNarration,
  renderAnimateTimeToNarration,
  renderAnimateTimeToNarrationResult,
  setAnimateTimeToNarrationStatus,
  timeToNarrationProgressLabel,
  timeToNarrationRefusalStatus,
  timeToNarrationChangedStatus,
  timeToNarrationReadiness,
} from './animate-time-to-narration.js';

const saveState = document.getElementById('project-save-state');
function setProjectSaveState(state, reason = '') {
  if (!saveState) return;
  saveState.dataset.state = state;
  saveState.textContent = saveStateText(state, reason);
}
const projectFetch = createProjectFetch(window.fetch.bind(window), setProjectSaveState);
bindEditorLayout(document, window);

/** @type {string | null} */
let currentProjectId = null;
/** @type {string | null} */
let currentProposalId = null;
/** @type {Record<string, any> | null} */
let currentProposalView = null;
/** @type {string | null} */
let selectedRegionId = null;
/** @type {HTMLImageElement | null} */
let proposalSourceImage = null;
/** @type {number} */
let durationFrames = 0;
/** @type {number} */
let currentFrame = 0;
/** @type {string | null} */
let previewSceneId = null;
let previewSceneBoundary = false;
let forceVideoFrame = false;
/** @type {boolean} */
let exportBusy = false;
/** @type {AbortController | null} */
let exportAbort = null;
/** @type {string | null} */
let previewObjectUrl = null;
/** @type {number | null} */
let previewStatusTimer = null;
/** @type {AbortController | null} */
let composePreviewAbort = null;
/** @type {string | null} */
let composePreviewObjectUrl = null;
/** @type {number} */
let composePreviewToken = 0;
/** @type {ReturnType<typeof sceneTimingView> | null} */
let currentTimingView = null;
/** @type {Record<string, any> | null} */
let currentProjectSummary = null;
/**
 * The hand as the server described it when the open project loaded. The answers
 * to edits do not repeat it, and no edit can change it.
 * @type {Record<string, any> | null}
 */
let currentHand = null;
/** @type {string | null} */
let selectedObjectSceneId = null;
/** @type {string | null} */
let selectedAnimateLayerId = null;
let animateSelectionRevision = 0;
/** Panel and drag edits share the same project write boundary. */
const panelSaveQueue = createPanelSaveQueue(() => timelineDragQueue.settled());
// Reloading a project must read after its outstanding opening writes finish.
/** @type {Map<string, Promise<import('./selected-item-panel.js').PanelResult>>} */
const pendingOpeningWrites = new Map();
/** @type {string | null} */
let selectedComposeSceneId = null;
/** @type {string | null} */
let selectedComposeLayerId = null;
/** @type {{ syncOverlay: () => void, cancelDrag: () => boolean } | null} */
let composeCanvasPointer = null;
/** When true, Escape cleared the layer; the dock keeps no aria-current. */
let composeLayerSelectionCleared = false;
/** @type {number} */
let timingGeneration = 0;
/** @type {boolean} */
let timingSaveInFlight = false;
let historyStepPending = false;
const timelineDragQueue = createTimelineDragQueue({
  current() {
    if (currentProjectId === null || !currentTimingView) return null;
    return { projectId: currentProjectId, generation: timingGeneration, targets: currentTimingView.timelineDrag ?? [] };
  },
  busy: () => timingSaveInFlight,
  blocked: () => historyStepPending || panelSaveQueue.pending() || timingWriteBarrier.isActive(timingGeneration),
  status: (message) => setTimelineStatus(message),
  save: saveTimelineDrag,
});
const timingWriteBarrier = createTimingWriteBarrier({
  panel: () => panelSaveQueue.settled(),
  drag: () => timelineDragQueue.settled(),
});
/** @type {boolean} */
let composeLayerSaveInFlight = false;
/** @type {boolean} */
let composeSceneSaveInFlight = false;
/** @type {boolean} */
let narrationBusy = false;
/** @type {boolean} */
let musicBusy = false;
/** @type {boolean} */
let offerNarrationWordsFile = false;
/** @type {boolean} */
let timeToNarrationBusy = false;
/** @type {boolean} */
let composeUploadBusy = false;
/** @type {AbortController | null} */
let composeUploadAbort = null;
/** @type {import('./compose-uploads.js').ComposePsdSession | null} */
let composePsdSession = null;
/** @type {string | null} */
let composePsdSessionProjectId = null;
/** @type {boolean} */
let composeTraceBusy = false;
/** @type {AbortController | null} */
let composeTraceAbort = null;
/** @type {Map<string, Set<string>>} */
const composeTraceWipeByScene = new Map();
/** @type {ReturnType<typeof bindHistoryControls> | null} */
let historyControls = null;

let historyNoticeTargetId = '';

const timingReceipt = createTimingReceipt(document, async (isCurrent) => {
  if (!historyControls) return;
  await historyControls.noteEdit();
  if (isCurrent()) await historyControls.request('undo');
});

/** @param {import('./scene-timing.js').SceneTimingView} view @param {import('./selected-item-panel.js').PanelEdit} edit */
function showSavedTiming(view, edit) {
  const target = document.getElementById(timingFieldId(edit)) ?? timelineStatus;
  timingReceipt.show(target, timingChangeMessage(view, edit));
}

function noteStudioHistory() {
  timingReceipt.clear();
  setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, '');
  if (!historyControls) return;
  void historyControls.noteEdit();
}

const homeView = document.getElementById('view-home');
const projectView = document.getElementById('view-project');
const proposalView = document.getElementById('view-proposal');
const siteHeader = document.getElementById('site-header');
const modeNav = document.getElementById('mode-nav');
const homeMessage = document.getElementById('home-message');
const proposalsHomeMessage = document.getElementById('proposals-home-message');
const projectList = document.getElementById('project-list');
const proposalList = document.getElementById('proposal-list');
const projectName = document.getElementById('project-name');
const projectMeta = document.getElementById('project-meta');
const projectError = document.getElementById('project-error');
const sceneTimingStatus = document.getElementById('scene-timing-status');
const selectedItemRoot = document.getElementById('selected-item-panel');
selectedItemRoot?.addEventListener('focusin', () => { animateSelectionRevision += 1; });
selectedItemRoot?.addEventListener('input', () => { animateSelectionRevision += 1; timingReceipt.clear(); });
// A history notice belongs to the completed action. Remove it when work resumes.
document.addEventListener('pointerdown', () => timingReceipt.clearNotice(), true);
document.addEventListener('keydown', () => timingReceipt.clearNotice(), true);
const selectedPanel = selectedItemRoot ? createSelectedItemPanel(document, selectedItemRoot, {
  onSelectScene: (id) => { chooseAnimateScene(id); document.getElementById('selected-scene-' + id)?.focus(); },
  onSelectLayer: (id) => { chooseAnimateLayer(id); document.getElementById('selected-layer-' + id)?.focus(); },
  onSave: queueSelectedItemSave,
  onPhraseChange: () => renderTimeToNarrationControls(currentProjectSummary ?? currentTimingView),
}) : null;
let chosenClosingSceneId = null;
const openingWordRoot = document.getElementById('opening-word-list');
const openingWordList = openingWordRoot ? createOpeningWordList(document, openingWordRoot, chooseAnimateScene) : null;
const sceneNavigation = createSceneNavigation(document, chooseAnimateScene);
const wordPickerRoot = document.getElementById('word-picker');
const wordPicker = wordPickerRoot ? createWordPicker(document, wordPickerRoot, {
  onSeek(frame) { stopPlayback(); void showFrame(frame); },
  resolve: resolveSceneWord,
  bounds: getSceneWordBounds,
  onChoose: choosePickedWord,
  onClosing: chooseWordlessClosing,
  onSelectScene(id) { chooseAnimateScene(id); document.getElementById('selected-scene-' + id)?.focus(); },
}) : null;
const composeSceneList = document.getElementById('compose-scene-list');
const composeSceneEmpty = document.getElementById('compose-scene-empty');
const composeSceneStatus = document.getElementById('compose-scene-status');
const btnComposeSceneAdd = document.getElementById('compose-scene-add');
const btnComposeSceneTrace = /** @type {HTMLButtonElement | null} */ (
  document.getElementById('compose-scene-trace')
);
const composeTraceReason = document.getElementById('compose-trace-reason');
const composeTraceProgress = document.getElementById('compose-trace-progress');
const composeTraceProgressLabel = document.getElementById('compose-trace-progress-label');
const composeTraceProgressBar = /** @type {HTMLProgressElement | null} */ (
  document.getElementById('compose-trace-progress-bar')
);
const btnComposeTraceCancel = /** @type {HTMLButtonElement | null} */ (
  document.getElementById('compose-trace-cancel')
);
const composePreviewFrame = /** @type {HTMLImageElement | null} */ (
  document.getElementById('compose-preview-frame')
);
const composeSelectionOverlay = document.getElementById('compose-selection-overlay');
const composePreviewStage = composePreviewFrame?.parentElement ?? null;
const composePreviewStatus = document.getElementById('compose-preview-status');
const composeLayerList = document.getElementById('compose-layer-list');
const composeLayerEmpty = document.getElementById('compose-layer-empty');
const composeLayerStatus = document.getElementById('compose-layer-status');
const composeUploadsChoose = document.getElementById('compose-uploads-choose');
const composeUploadsPsdInput = /** @type {HTMLInputElement | null} */ (
  document.getElementById('compose-uploads-psd-input')
);
const composeUploadsProgress = document.getElementById('compose-uploads-progress');
const composeUploadsProgressLabel = document.getElementById('compose-uploads-progress-label');
const composeUploadsProgressBar = /** @type {HTMLProgressElement | null} */ (
  document.getElementById('compose-uploads-progress-bar')
);
const composeUploadsCancel = document.getElementById('compose-uploads-cancel');
const composeUploadsSession = document.getElementById('compose-uploads-session');
const composeUploadsGroupList = document.getElementById('compose-uploads-group-list');
const composeUploadsStatus = document.getElementById('compose-uploads-status');
const composeFacts = document.getElementById('compose-facts');

const timelineStatus = document.getElementById('timeline-status');
const timelineRoot = document.getElementById('timeline');
const waveformLoader = createWaveformLoader(projectFetch);
const audioRowsOpen = { voice: false, music: false };
const animateNarrationStatus = document.getElementById('animate-narration-status');
const animateNarrationProgress = document.getElementById('animate-narration-progress');
const animateNarrationControls = document.getElementById('animate-narration-controls');
const animateNarrationWavInput = /** @type {HTMLInputElement | null} */ (
  document.getElementById('animate-narration-wav-input')
);
const animateNarrationWordsInput = /** @type {HTMLInputElement | null} */ (
  document.getElementById('animate-narration-words-input')
);
const animateMusicStatus = document.getElementById('animate-music-status');
const animateMusicControls = document.getElementById('animate-music-controls');
const animateMusicInput = /** @type {HTMLInputElement | null} */ (document.getElementById('animate-music-input'));
const animateTimeToNarrationStatus = document.getElementById('animate-time-to-narration-status');
const animateTimeToNarrationProgress = document.getElementById('animate-time-to-narration-progress');
const animateTimeToNarrationControls = document.getElementById('animate-time-to-narration-controls');
const animateTimeToNarrationResult = document.getElementById('animate-time-to-narration-result');
const proposalName = document.getElementById('proposal-name');
const proposalProgress = document.getElementById('proposal-progress');
const proposalError = document.getElementById('proposal-error');
const proposalEmpty = document.getElementById('proposal-empty');
const proposalDone = document.getElementById('proposal-done');
const proposalReview = document.getElementById('proposal-review');
const regionCanvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('region-canvas'));
const regionDetail = document.getElementById('region-detail');
const regionList = document.getElementById('region-list');
const flaggedPathList = document.getElementById('flagged-path-list');
const regionNote = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('region-note'));
const reviewStatus = document.getElementById('review-status');
let previewFrame = /** @type {HTMLImageElement} */ (document.getElementById('preview-frame'));
const previewStage = document.getElementById('preview-stage');
const previewUpdating = document.getElementById('preview-updating');
const sceneThumbnail = document.getElementById('selected-scene-thumbnail');
let scenePicture = /** @type {HTMLImageElement | null} */ (document.getElementById('selected-scene-picture'));
const scenePictureStatus = document.getElementById('selected-scene-picture-status');
/** @type {AbortController | null} */
let scenePictureAbort = null;
/** @type {string | null} */
let scenePictureUrl = null;
/** @type {import('./scene-timing.js').SceneTimingView | null} */
let scenePictureView = null;
/** @type {string | null} */
let scenePictureId = null;
const previewVoiceAudio = new Audio();
const previewMusicAudio = new Audio();
const scrub = /** @type {HTMLInputElement} */ (document.getElementById('scrub'));
const currentTimeValue = document.getElementById('current-time-value');
const videoLengthValue = document.getElementById('video-length-value');
const exportStatus = document.getElementById('export-status');
const exportResult = document.getElementById('export-result');
const exportProgress = document.getElementById('export-progress');
const exportProgressBar = /** @type {HTMLProgressElement | null} */ (
  document.getElementById('export-progress-bar')
);
const exportProgressLabel = document.getElementById('export-progress-label');
const btnPlay = /** @type {HTMLButtonElement} */ (document.getElementById('btn-play'));
const previewSoundStatus = document.getElementById('preview-sound-status');
const previewImageStatus = document.getElementById('preview-image-status');
const previewSceneStatus = document.getElementById('preview-scene-status');
const btnStepBack = /** @type {HTMLButtonElement} */ (document.getElementById('btn-step-back'));
const btnStepForward = /** @type {HTMLButtonElement} */ (document.getElementById('btn-step-forward'));
const btnExport = /** @type {HTMLButtonElement} */ (document.getElementById('btn-export'));
const btnExportCancel = /** @type {HTMLButtonElement} */ (document.getElementById('btn-export-cancel'));
const preflightList = document.getElementById('preflight-list');
const outputMatrixBody = document.getElementById('output-matrix-body');
const btnRegionPrev = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-region-prev'));
const btnRegionNext = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-region-next'));
const btnResolveRegion = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-resolve-region'));
const btnApproveProposal = /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-approve-proposal'));

/**
 * @param {string} path
 * @param {RequestInit} [init]
 */
async function api(path, init) {
  const response = await projectFetch(path, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Unexpected response from ${path}.`);
  }
  const body = await response.json();
  return { response, body };
}

/**
 * @param {number} percent
 * @param {string} [statusText]
 */
function setExportProgress(percent, statusText) {
  const clamped = Math.max(0, Math.min(100, Math.floor(percent)));
  if (exportProgress) exportProgress.hidden = false;
  if (exportProgressBar) {
    exportProgressBar.value = clamped;
    exportProgressBar.textContent = `${clamped}%`;
  }
  if (exportProgressLabel) exportProgressLabel.textContent = `${clamped}%`;
  if (statusText !== undefined && exportStatus) exportStatus.textContent = statusText;
}

function clearExportProgress() {
  if (exportProgress) exportProgress.hidden = true;
  if (exportProgressBar) {
    exportProgressBar.value = 0;
    exportProgressBar.textContent = '0%';
  }
  if (exportProgressLabel) exportProgressLabel.textContent = '0%';
}

/**
 * @param {boolean} busy
 */
function setExportBusy(busy) {
  exportBusy = busy;
  btnExport.disabled = busy || currentProjectId === null;
  if (busy) {
    btnExportCancel.hidden = false;
    btnExportCancel.disabled = false;
  } else {
    btnExportCancel.hidden = true;
    btnExportCancel.disabled = true;
    exportAbort = null;
  }
}

/**
 * Stream NDJSON export events until done or error.
 * @param {string} projectId
 * @param {AbortSignal} signal
 * @param {(progress: { phase?: string, percent?: number, frame?: number, frameCount?: number }) => void} onProgress
 * @returns {Promise<{ ok: true, artifact: Record<string, unknown>, snapshotId: string }
 *   | { ok: false, errors: Array<{ code?: string, message?: string }>, cancelled?: boolean }>}
 */
async function streamExport(projectId, signal, onProgress) {
  const response = await projectFetch(`/api/projects/${encodeURIComponent(projectId)}/export`, {
    method: 'POST',
    headers: {
      Accept: 'application/x-ndjson',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ stream: true }),
    signal,
  });

  if (!response.ok || !response.body) {
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const body = await response.json();
      return { ok: false, errors: body.errors ?? [{ message: 'Export failed.' }] };
    }
    return { ok: false, errors: [{ message: `Export failed (${response.status}).` }] };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  /** @type {{ ok: true, artifact: Record<string, unknown>, snapshotId: string }
   *   | { ok: false, errors: Array<{ code?: string, message?: string }>, cancelled?: boolean }
   *   | null} */
  let finalEvent = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf('\n');
      if (!line) continue;
      /** @type {Record<string, unknown>} */
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      if (event.type === 'progress') {
        onProgress(/** @type {{ phase?: string, percent?: number, frame?: number, frameCount?: number }} */ (event));
      } else if (event.type === 'done' && event.ok === true) {
        finalEvent = {
          ok: true,
          snapshotId: /** @type {string} */ (event.snapshotId),
          artifact: /** @type {Record<string, unknown>} */ (event.artifact),
        };
      } else if (event.type === 'error') {
        const errors = /** @type {Array<{ code?: string, message?: string }>} */ (
          event.errors ?? [{ message: 'Export failed.' }]
        );
        finalEvent = {
          ok: false,
          errors,
          cancelled: errors.some((e) => e.code === 'export.cancelled'),
        };
      }
    }
  }

  if (finalEvent) return finalEvent;
  return { ok: false, errors: [{ message: 'Export ended without a result.' }] };
}

function routeProjectId() {
  const match = window.location.pathname.match(/^\/projects\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function routeProposalId() {
  const match = window.location.pathname.match(/^\/proposals\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function stopPlayback() {
  playback.pause();
}

/** Resolve the same project-relative tracks used by the mix plan. */
function previewTracks() {
  const project = currentProjectSummary;
  if (currentProjectId === null || !project) return {};
  const voiceClip = project.mixPlan?.clips?.find((clip) => clip.track === 'voice');
  const musicClip = project.mixPlan?.clips?.find((clip) => clip.track === 'music');
  const base = `/api/projects/${encodeURIComponent(currentProjectId)}`;
  return {
    voice: project.narration?.status === 'present' ? {
      element: previewVoiceAudio, src: previewAudioUrl(base, 'narration', project.narration.sha256 ?? '', location.href),
      duration: (voiceClip?.durationTicks ?? project.narration.durationTicks) / 600,
    } : undefined,
    music: project.music?.status === 'present' ? {
      element: previewMusicAudio, src: previewAudioUrl(base, 'music', project.music.sha256, location.href),
      duration: (musicClip?.durationTicks ?? project.music.durationTicks) / 600, loop: true,
    } : undefined,
  };
}

/** Update the visible transport immediately, independently of the picture request. */
function updatePlayhead(frame, playing) {
  currentFrame = frame;
  scrub.value = String(frame);
  scrub.setAttribute('aria-valuetext', formatMoment(frame * TICKS_PER_FRAME));
  setTimelinePlayhead(document, frame, playing, previewSceneBoundary && frame === durationFrames);
  renderPreviewTime(currentTimeValue, videoLengthValue, frame, currentTimingView?.durationTicks);
  btnPlay.textContent = playing ? 'Pause' : 'Play';
  const music = currentProjectSummary?.mixPlan?.clips?.find((clip) => clip.track === 'music');
  if (music) {
    const fade = Math.max(0, Math.min(1, ((durationFrames - frame) * TICKS_PER_FRAME) / (music.fadeOutTicks || 900)));
    previewMusicAudio.volume = Math.max(0, Math.min(1, Number(music.gain) * fade));
  }
}

/** Switch between an isolated scene inspection and the normal video preview.
 * @param {string | null} sceneId @param {boolean} [boundary] */
function setScenePreview(sceneId, boundary = false) {
  if (previewSceneId !== sceneId || previewSceneBoundary !== boundary) {
    previewSceneId = sceneId;
    previewSceneBoundary = boundary;
    frameQueue.clear();
  }
  if (!previewSceneStatus) return;
  const scene = currentTimingView?.scenes.find((row) => row.id === sceneId);
  previewSceneStatus.hidden = !scene;
  previewSceneStatus.textContent = scene && boundary
    ? 'Completed scene inspection: ' + scene.name + '. Play, scrub or step to see the video.'
    : scene?.durationTicks === 0
    ? scene.name + ' has no preview time. Add artwork in Compose or set a pause in Animate.'
    : scene ? 'Scene preview: ' + scene.name + '. Play or scrub to see the video.' : '';
}

const frameQueue = new PreviewFrameQueue({
  async load(frame, signal) {
    if (currentProjectId === null) throw new Error('No project is open.');
    const forceVideo = forceVideoFrame && previewSceneId === null;
    const priority = playback.playing && previewSceneId === null && !forceVideo ? '&priority=playback' : '';
    const scene = previewSceneId === null ? '' : '&scene=' + encodeURIComponent(previewSceneId);
    const url = `/api/projects/${encodeURIComponent(currentProjectId)}/preview?frame=${frame}&format=png${priority}${scene}`;
    const response = await projectFetch(url, { signal, headers: { Accept: 'image/png' } });
    const progress = previewPreparationProgress(response.headers);
    if (forceVideo && response.status === 200) forceVideoFrame = false;
    if (previewSceneId === null && progress) updatePreviewPreparationStatus(progress.ready, progress.total);
    if (response.status === 204) return null;
    if (!response.ok) throw new Error('Preview unavailable.');
    return response.blob();
  },
  async display(blob, frame, valid) {
    if (!blob) throw new Error('Preview unavailable.');
    const url = URL.createObjectURL(blob);
    const image = /** @type {HTMLImageElement} */ (previewFrame.cloneNode(false));
    image.src = url;
    image.alt = 'Preview at ' + formatMoment(frame * TICKS_PER_FRAME);
    image.hidden = false;
    try { await image.decode(); } catch (error) { URL.revokeObjectURL(url); throw error; }
    if (!valid()) { URL.revokeObjectURL(url); return false; }
    previewFrame.replaceWith(image);
    previewFrame = image;
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = url;
    return true;
  },
  onPictureState({ updating }) {
    updatePreviewPictureStatus(previewStage, previewUpdating, updating, playback.playing);
  },
  onError() {
    if (previewUpdating && previewUpdating.textContent !== 'Picture unavailable') previewUpdating.textContent = 'Picture unavailable';
    if (previewImageStatus) previewImageStatus.textContent = 'Could not load the preview frame.';
  },
});

function clearPreviewPicture() {
  frameQueue.clear();
  hidePreviewPicture(previewFrame);
  if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
  previewObjectUrl = null;
}

/** Show the selected scene's last picture independently of the playhead.
 * @param {import('./scene-timing.js').SceneTimingView | null} view */
async function updateSelectedSceneThumbnail(view) {
  const id = selectedObjectSceneId;
  if (scenePictureView === view && scenePictureId === id) return;
  scenePictureView = view;
  scenePictureId = id;
  scenePictureAbort?.abort();
  scenePictureAbort = null;
  if (scenePictureUrl) URL.revokeObjectURL(scenePictureUrl);
  scenePictureUrl = null;
  if (scenePicture) {
    scenePicture.hidden = true;
    scenePicture.removeAttribute('src');
    scenePicture.alt = '';
  }
  if (sceneThumbnail) sceneThumbnail.hidden = !id || !view;
  if (scenePictureStatus) scenePictureStatus.textContent = '';
  if (!id || !view || !currentProjectId || !scenePicture) return;
  const scene = view.scenes.find((row) => row.id === id);
  const frame = scene ? sceneFinishedBoundaryFrame(scene) : null;
  if (!scene || frame === null) {
    if (scenePictureStatus) scenePictureStatus.textContent = 'This scene has no picture yet.';
    return;
  }
  const controller = new AbortController();
  scenePictureAbort = controller;
  if (scenePictureStatus) scenePictureStatus.textContent = 'Loading scene picture';
  try {
    const result = await fetchComposePreviewPng({
      projectId: currentProjectId, frame, sceneId: id, signal: controller.signal, fetch: projectFetch,
    });
    if (controller.signal.aborted) return;
    if (!result.ok) throw new Error(result.message);
    const url = URL.createObjectURL(result.blob);
    const image = /** @type {HTMLImageElement} */ (scenePicture.cloneNode(false));
    image.src = url;
    image.alt = scene.name + ' at ' + formatMoment(frame * TICKS_PER_FRAME);
    image.hidden = false;
    try { await image.decode(); } catch (error) { URL.revokeObjectURL(url); throw error; }
    if (controller.signal.aborted) { URL.revokeObjectURL(url); return; }
    scenePicture.replaceWith(image);
    scenePicture = image;
    scenePictureUrl = url;
    if (scenePictureStatus) scenePictureStatus.textContent = 'Finished scene';
  } catch {
    if (!controller.signal.aborted && scenePictureStatus) scenePictureStatus.textContent = 'Could not load the scene picture.';
  }
}

function updatePreviewPreparationStatus(ready, total) {
  const label = formatPreviewPreparation(ready, total);
  if (previewImageStatus && label !== null) previewImageStatus.textContent = label;
}

function stopPreviewStatusPolling() {
  if (previewStatusTimer !== null) window.clearInterval(previewStatusTimer);
  previewStatusTimer = null;
  if (previewImageStatus) previewImageStatus.textContent = '';
}

function closePreviewPreparation(projectId) {
  if (!projectId) return;
  void projectFetch(`/api/projects/${encodeURIComponent(projectId)}/preview/close`, { method: 'POST' }).catch(() => {});
}

function startPreviewStatusPolling() {
  stopPreviewStatusPolling();
  const projectId = currentProjectId;
  if (projectId === null) return;
  const refresh = async () => {
    if (projectId !== currentProjectId) return;
    try {
      const response = await projectFetch(`/api/projects/${encodeURIComponent(projectId)}/preview-status`);
      if (!response.ok || projectId !== currentProjectId) return;
      const status = await response.json();
      updatePreviewPreparationStatus(status.ready, status.total);
    } catch { /* A transient status failure does not interrupt playback. */ }
  };
  void refresh();
  previewStatusTimer = window.setInterval(() => { void refresh(); }, 1000);
}

const playback = new PreviewPlayback({
  clock: new PreviewAudioClock({
    now: () => performance.now(),
    onStatus(message) { if (previewSoundStatus) previewSoundStatus.textContent = message; },
  }),
  schedule: (callback) => window.requestAnimationFrame(callback),
  cancel: (handle) => window.cancelAnimationFrame(handle),
  onFrame(frame, playing) {
    if (playing) scrub.max = String(scrubMaxFrame(durationFrames));
    if (playing && previewSceneId !== null) {
      forceVideoFrame = true;
      setScenePreview(null);
    }
    updatePlayhead(frame, playing);
    if (playing) frameQueue.request(frame);
    else void frameQueue.seek(frame);
  },
});

/** Show an exact frame for scrubbing, stepping or refreshing after an edit.
 * @param {number} frame @param {string | null} [sceneId] @param {boolean} [boundary] */
async function showFrame(frame, sceneId = null, boundary = false) {
  if (currentProjectId === null || durationFrames < 1) {
    setScenePreview(null);
    clearPreviewPicture();
    if (currentProjectId !== null) updatePlayhead(0, false);
    return;
  }
  const clamped = Math.max(0, Math.min(boundary && sceneId ? durationFrames : durationFrames - 1, frame));
  scrub.max = String(previewClockMaximum(durationFrames, clamped, boundary && Boolean(sceneId)));
  setScenePreview(sceneId, boundary);
  updatePlayhead(clamped, false);
  await frameQueue.seek(clamped, true);
}

/**
 * @param {Record<string, string>} rows
 */
function fillMeta(rows) {
  if (!projectMeta) return;
  projectMeta.replaceChildren();
  for (const [term, value] of Object.entries(rows)) {
    const dt = document.createElement('dt');
    dt.textContent = term;
    const dd = document.createElement('dd');
    dd.textContent = value;
    projectMeta.append(dt, dd);
  }
}

function setSceneTimingStatus(text) {
  if (!sceneTimingStatus) return;
  sceneTimingStatus.textContent = text;
}

let scenePlacementPending = false;

async function onPlaceScenes(fromTimeline = false, fromCompose = false) {
  if (currentProjectId === null || scenePlacementPending) return;
  timingReceipt.clear();
  const beforeView = currentTimingView;
  scenePlacementPending = true;
  const id = currentProjectId;
  const generation = timingGeneration;
  const result = await postScenePlacement(projectFetch, id);
  scenePlacementPending = false;
  if (generation !== timingGeneration || currentProjectId !== id) return;
  if (!result.ok) {
    if (fromTimeline) { setTimelineStatus(result.message); timelineStatus?.focus(); }
    else if (fromCompose) setComposeSceneStatus(composeSceneStatus, result.message);
    else setSceneTimingStatus(result.message);
    return;
  }
  currentProjectSummary = result.project;
  applyTimingView(sceneTimingView(result.project));
  const message = result.notice ?? 'Scenes placed one after another.';
  if (fromTimeline) { setTimelineStatus(message); timelineStatus?.focus(); }
  else if (fromCompose) {
    applyComposeScenes(selectedComposeSceneId);
    setComposeSceneStatus(composeSceneStatus, message);
    void showComposeCuePreview(selectedComposeSceneId);
  }
  else { setSceneTimingStatus(message); sceneTimingStatus?.focus(); }
  noteStudioHistory();
  const afterView = sceneTimingView(result.project);
  const changed = afterView.scenes.filter((scene) => beforeView?.scenes.some((before) =>
    before.id === scene.id && (before.cueTicks !== scene.cueTicks || before.holdTicks !== scene.holdTicks)));
  const target = fromTimeline ? timelineStatus : fromCompose ? composeSceneStatus : sceneTimingStatus;
  if (changed.length) {
    const first = changed[0];
    const old = beforeView?.scenes.find((scene) => scene.id === first.id);
    const message = timingChangeMessage(afterView, { field: old?.cueTicks !== first.cueTicks ? 'scene-cue' : 'scene-hold', sceneId: first.id, raw: '' })
      + (changed.length > 1 ? ' ' + (changed.length - 1) + (changed.length === 2 ? ' other scene changed.' : ' other scenes changed.') : '');
    timingReceipt.show(target, message);
  }
}

function setTimelineStatus(text) {
  if (!timelineStatus) return;
  timelineStatus.textContent = text;
}

function clearSceneTiming() {
  setScenePreview(null);
  currentTimingView = null;
  renderPreviewTime(currentTimeValue, videoLengthValue, null, null);
  selectedObjectSceneId = null;
  selectedAnimateLayerId = null;
  void updateSelectedSceneThumbnail(null);
  selectedPanel?.reset({ authoritative: true });
  wordPicker?.reset();
  openingWordList?.reset();
  sceneNavigation.render([], null);
  chosenClosingSceneId = null;
  timeToNarrationControlsKey = '';
  if (timelineRoot) resetTimeline(timelineRoot);
  setSceneTimingStatus('');
  setTimelineStatus('');
}

/** @param {import('./scene-timing.js').SceneTimingView} view */
function renderWordPicker(view) {
  sceneNavigation.render(view.scenes, selectedObjectSceneId);
  openingWordList?.render(view.scenes, selectedObjectSceneId, closingSceneId(view, chosenClosingSceneId));
  wordPicker?.render(view, { sceneId: selectedObjectSceneId, layerId: selectedAnimateLayerId, closingId: closingSceneId(view, chosenClosingSceneId) });
}

/** Read-only bounds use the same saved opening words as the matcher. */
async function getSceneWordBounds(sceneId) {
  const projectId = currentProjectId, generation = timingGeneration;
  await panelSaveQueue.settled();
  if (!projectId || projectId !== currentProjectId || generation !== timingGeneration)
    return { ok: false, message: 'The project is no longer open.' };
  const query = new URLSearchParams({ sceneId });
  const response = await projectFetch('/api/projects/' + encodeURIComponent(projectId) + '/word-choice?' + query);
  const body = await response.json();
  return response.ok ? body : { ok: false, message: body.errors?.[0]?.message ?? 'Available words could not be checked.' };
}

/** Read-only validation uses the saved preceding phrases after pending edits. */
async function resolveSceneWord(sceneId, index) {
  const projectId = currentProjectId, generation = timingGeneration;
  await panelSaveQueue.settled();
  if (!projectId || projectId !== currentProjectId || generation !== timingGeneration)
    return { ok: false, message: 'The project is no longer open.' };
  const query = new URLSearchParams({ sceneId, wordIndex: String(index) });
  const response = await projectFetch('/api/projects/' + encodeURIComponent(projectId) + '/word-choice?' + query);
  const body = await response.json();
  return response.ok && body.ok ? { ok: true, phrase: body.phrase }
    : { ok: false, message: body.errors?.[0]?.message ?? 'This word cannot be used.' };
}

/** @param {string} sceneId @param {string | null} layerId @param {number} index @param {string} [phrase] @param {boolean} [focusNext] */
async function choosePickedWord(sceneId, layerId, index, phrase, focusNext = false) {
  if (!selectedPanel || !currentTimingView || sceneId !== selectedObjectSceneId || layerId !== selectedAnimateLayerId)
    return { ok: false, message: 'The selected item changed. Choose the word again.' };
  const projectId = currentProjectId, generation = timingGeneration, selectionAtStart = animateSelectionRevision;
  await panelSaveQueue.settled();
  if (projectId !== currentProjectId || generation !== timingGeneration || selectionAtStart !== animateSelectionRevision
    || sceneId !== selectedObjectSceneId || layerId !== selectedAnimateLayerId)
    return { ok: false, message: 'The selected item changed. Choose the word again.' };
  if (!narrationWordRows(currentTimingView).some((word) => word.index === index && isSpokenNarrationWord(word.text))) {
    return { ok: false, message: 'Choose a spoken narration word.' };
  }
  const beforeWord = currentTimingView.scenes.find((scene) => scene.id === sceneId)?.objectCues.find((cue) => cue.layerId === layerId)?.anchor?.wordIndex ?? null;
  const result = await selectedPanel.pick(layerId
    ? { field: 'layer-anchor', sceneId, layerId, raw: String(index) }
    : { field: 'phrase', sceneId, raw: phrase ?? '' });
  if (!result.ok || !currentTimingView || projectId !== currentProjectId || generation !== timingGeneration
    || selectionAtStart !== animateSelectionRevision) return result;
  if (layerId) {
    renderSelectedPanel(currentTimingView);
    const afterWord = currentTimingView.scenes.find((scene) => scene.id === sceneId)?.objectCues.find((cue) => cue.layerId === layerId)?.anchor?.wordIndex ?? null;
    if (beforeWord !== afterWord) showSavedTiming(currentTimingView, { field: 'layer-anchor', sceneId, layerId, raw: '' });
    return result;
  }
  if (chosenClosingSceneId === sceneId) chosenClosingSceneId = null;
  const next = nextOpeningScene(currentTimingView.scenes, sceneId, closingSceneId(currentTimingView, chosenClosingSceneId));
  if (next) {
    chooseAnimateScene(next.id);
    if (focusNext && (document.activeElement === document.body || document.activeElement?.classList.contains('word-picker-action')))
      wordPicker?.focusScenePicker(next.id);
  }
  return result;
}

/** @param {string} sceneId */
async function chooseWordlessClosing(sceneId) {
  if (!selectedPanel || currentTimingView?.scenes.at(-1)?.id !== sceneId || selectedAnimateLayerId)
    return { ok: false, message: 'Only the last scene can have no words.' };
  const projectId = currentProjectId, generation = timingGeneration, selectionAtStart = animateSelectionRevision;
  await panelSaveQueue.settled();
  if (projectId !== currentProjectId || generation !== timingGeneration || selectionAtStart !== animateSelectionRevision
    || currentTimingView?.scenes.at(-1)?.id !== sceneId || selectedObjectSceneId !== sceneId || selectedAnimateLayerId)
    return { ok: false, message: 'The selected item changed. Choose the word again.' };
  const result = await selectedPanel.pick({ field: 'phrase', sceneId, raw: '' });
  if (result.ok && currentTimingView && projectId === currentProjectId && generation === timingGeneration
    && selectionAtStart === animateSelectionRevision && selectedObjectSceneId === sceneId) {
    chosenClosingSceneId = sceneId;
    renderWordPicker(currentTimingView);
    renderTimeToNarrationControls(currentProjectSummary ?? currentTimingView);
  }
  return result;
}

/** @param {import('./scene-timing.js').SceneTimingView} view */
function renderSelectedPanel(view) {
  timingReceipt.clear();
  const scene = view.scenes.find((row) => row.id === selectedObjectSceneId) ?? view.scenes[0];
  selectedObjectSceneId = scene?.id ?? null;
  if (!scene?.layers.some((layer) => layer.id === selectedAnimateLayerId)) selectedAnimateLayerId = null;
  selectedPanel?.render(view, { sceneId: selectedObjectSceneId, layerId: selectedAnimateLayerId });
  void updateSelectedSceneThumbnail(view);
  renderWordPicker(view);
}

/**
 * @param {ReturnType<typeof sceneTimingView>} view
 * @param {{ preservePanel?: boolean }} [options]
 */
function applyTimingView(view, options = {}) {
  // A saved edit can change the picture at the same time. Mark it before
  // rebuilding the controls, and refresh through the shared preview queue.
  stopPlayback();
  frameQueue.invalidate();
  currentTimingView = view;
  durationFrames = view.durationFrames;
  renderPreviewTime(currentTimeValue, videoLengthValue, currentFrame, view.durationTicks);
  fillMeta(projectMetaRows(view));
  applyFrameAspect(projectView, view.size);
  const maxFrame = scrubMaxFrame(durationFrames);
  scrub.min = '0';
  scrub.max = String(maxFrame);
  if (currentFrame <= maxFrame) {
    scrub.value = String(currentFrame);
    scrub.setAttribute('aria-valuetext', formatMoment(currentFrame * TICKS_PER_FRAME));
  }
  const timelineNotice = document.getElementById('timeline-sequence-notice');
  if (timelineNotice) renderSceneSequenceNotice(document, timelineNotice, view.sceneSequenceIssue, () => { void onPlaceScenes(true); });
  const composeNotice = document.getElementById('compose-sequence-notice');
  if (composeNotice) renderSceneSequenceNotice(document, composeNotice, view.sceneSequenceIssue, () => { void onPlaceScenes(false, true); });
  const sequenceNotice = document.getElementById('scene-sequence-notice');
  if (sequenceNotice) renderSceneSequenceNotice(document, sequenceNotice, view.sceneSequenceIssue, () => { void onPlaceScenes(); });
  if (options.preservePanel) selectedPanel?.refresh(view);
  else { selectedPanel?.reset(); renderSelectedPanel(view); }
  void updateSelectedSceneThumbnail(view);
  renderWordPicker(view);
  renderTimelinePanel(view);
  renderNarrationControls(currentProjectSummary ?? view);
  renderMusicControls(currentProjectSummary ?? view);
  renderTimeToNarrationControls(currentProjectSummary ?? view);
  return showFrame(currentFrame);
}

/** @param {string} text */
function setNarrationProgress(text) {
  if (!animateNarrationProgress) return;
  animateNarrationProgress.textContent = text;
  animateNarrationProgress.hidden = text === '';
}

/** @param {string} text */
function setTimeToNarrationProgress(text) {
  if (!animateTimeToNarrationProgress) return;
  animateTimeToNarrationProgress.textContent = text;
}

/**
 * Opening phrases currently shown on the scene timing panel.
 * @param {Record<string, any> | null | undefined} project
 */
function currentScenePhrases(project) {
  const scenes = Array.isArray(currentTimingView?.scenes)
    ? currentTimingView.scenes
    : (Array.isArray(project?.scenes) ? project.scenes : []);
  if (scenes.length === 0) return [];
  if (selectedPanel && currentTimingView) {
    const phrases = selectedPanel.phrases(currentTimingView);
    const last = phrases.at(-1);
    if (last?.phrase === null && !closingSceneId(currentTimingView, chosenClosingSceneId)) last.phrase = '';
    return phrases;
  }
  return scenes.map((scene) => ({
    sceneId: String(scene.id),
    phrase: Object.prototype.hasOwnProperty.call(scene, 'phrase')
      ? /** @type {string | null} */ (scene.phrase)
      : null,
  }));
}

let timeToNarrationControlsKey = '';
/**
 * @param {Record<string, any> | null | undefined} project
 */
function renderTimeToNarrationControls(project) {
  if (!animateTimeToNarrationControls) return;
  const scenes = currentScenePhrases(project);
  const draft = selectedPanel?.openingDraft() ?? null;
  const readiness = timeToNarrationReadiness(project, scenes, draft);
  const key = JSON.stringify([timeToNarrationBusy, readiness]);
  if (key === timeToNarrationControlsKey) return;
  timeToNarrationControlsKey = key;
  // Keep the scene link mounted while an opening moves from draft to saving.
  // Blurring the field can start that save between pointer down and click.
  const reasonNode = document.getElementById('animate-time-to-narration-reason');
  const sceneLink = document.getElementById('animate-time-to-narration-scene');
  const reload = document.getElementById('animate-time-to-narration-reload');
  if (!timeToNarrationBusy && readiness.reason && readiness.sceneId && reasonNode && sceneLink
    && Boolean(reload) === Boolean(draft?.uncertain)) {
    const scene = project?.scenes?.find((row) => row.id === readiness.sceneId);
    const label = 'Go to ' + (scene?.name ?? 'scene');
    if (reasonNode.textContent !== readiness.reason) reasonNode.textContent = readiness.reason;
    if (sceneLink.textContent !== label) {
      sceneLink.textContent = label;
      sceneLink.setAttribute('aria-label', label);
    }
    sceneLink.setAttribute('data-scene-id', readiness.sceneId);
    return;
  }
  const activeId = document.activeElement?.id;
  const restoreFocus = activeId === 'animate-time-to-narration'
    || activeId === 'animate-time-to-narration-scene' || activeId === 'animate-time-to-narration-reason'
    || activeId === 'animate-time-to-narration-reload';
  renderAnimateTimeToNarration(
    document,
    animateTimeToNarrationControls,
    project,
    scenes,
    {
      busy: timeToNarrationBusy,
      draft,
      onReload: () => { if (currentProjectId) void loadProject(currentProjectId); },
      onSelectScene: (id) => {
        chooseAnimateScene(id);
        document.getElementById('selected-scene-' + id)?.focus();
      },
      onTime: () => {
        void onTimeToNarration();
      },
    },
  );
  if (restoreFocus) {
    const target = document.getElementById(activeId ?? '')
      ?? document.getElementById('animate-time-to-narration-scene')
      ?? document.getElementById('animate-time-to-narration');
    if (target && !('disabled' in target && target.disabled)) target.focus({ preventScroll: true });
    else document.getElementById('animate-time-to-narration-reason')?.focus({ preventScroll: true });
  }
}

/**
 * @param {Record<string, any> | null | undefined} project
 */
function renderNarrationControls(project) {
  if (!animateNarrationControls) return;
  renderAnimateNarration(document, animateNarrationControls, project, {
    busy: narrationBusy,
    offerWordsFile: offerNarrationWordsFile || (project?.narration?.status === 'present' && !project.narration.words?.length),
    onRemove: () => { void onRemoveNarration(); },
    onPickWav: () => {
      if (narrationBusy || !animateNarrationWavInput) return;
      animateNarrationWavInput.value = '';
      animateNarrationWavInput.click();
    },
    onPickWords: () => {
      if (narrationBusy || !animateNarrationWordsInput) return;
      animateNarrationWordsInput.value = '';
      animateNarrationWordsInput.click();
    },
  });
}

/** @param {Record<string, any> | null | undefined} project */
function renderMusicControls(project) {
  if (!animateMusicControls) return;
  renderAnimateMusic(document, animateMusicControls, project, {
    busy: musicBusy,
    onPick: () => { if (!musicBusy && animateMusicInput) { animateMusicInput.value = ''; animateMusicInput.click(); } },
    onRemove: () => { void onRemoveMusic(); },
    onGain: (gainDb) => { void onSetMusicGain(gainDb); },
  });
}

/** @param {Record<string, any>} project */
function applyMusicProject(project) {
  currentProjectSummary = project;
  applyTimingView(sceneTimingView(project));
  if (preflightList) renderPreflight(document, preflightList, withKnownHand(project));
  noteStudioHistory();
}

async function onMusicChosen(file) {
  if (currentProjectId === null || musicBusy) return;
  const projectId = currentProjectId;
  musicBusy = true;
  if (animateMusicStatus) animateMusicStatus.textContent = 'Uploading music…';
  renderMusicControls(currentProjectSummary);
  try {
    const result = await postAnimateMusic(projectFetch, projectId, file);
    if (currentProjectId !== projectId) return;
    if (!result.ok) { if (animateMusicStatus) animateMusicStatus.textContent = result.message; return; }
    applyMusicProject(result.project);
    if (animateMusicStatus) animateMusicStatus.textContent = 'Music track saved.';
  } finally { musicBusy = false; renderMusicControls(currentProjectSummary); }
}

async function onRemoveMusic() {
  if (currentProjectId === null || musicBusy) return;
  const projectId = currentProjectId;
  musicBusy = true; renderMusicControls(currentProjectSummary);
  try {
    const result = await deleteAnimateMusic(projectFetch, projectId);
    if (!result.ok) { if (animateMusicStatus) animateMusicStatus.textContent = result.message; return; }
    applyMusicProject(result.project);
    if (animateMusicStatus) animateMusicStatus.textContent = 'Music removed.';
  } finally { musicBusy = false; renderMusicControls(currentProjectSummary); }
}

async function onSetMusicGain(gainDb) {
  if (currentProjectId === null || musicBusy) return;
  const projectId = currentProjectId;
  musicBusy = true;
  try {
    const result = await postAnimateMusicLevel(projectFetch, projectId, gainDb);
    if (currentProjectId !== projectId) return;
    if (!result.ok) { if (animateMusicStatus) animateMusicStatus.textContent = result.message; return; }
    applyMusicProject(result.project);
    if (animateMusicStatus) animateMusicStatus.textContent = `Music level set to ${gainDb} dB.`;
  } finally { musicBusy = false; renderMusicControls(currentProjectSummary); }
}

/**
 * @param {Record<string, any>} project
 * @param {{ preservePanel?: boolean }} [options]
 */
function applyNarrationProject(project, options = {}) {
  currentProjectSummary = project;
  const view = sceneTimingView(project);
  applyTimingView(view, options);
  setSceneTimingStatus(view.scenes.length === 0 ? 'This project has no scenes.' : '');
  if (preflightList) renderPreflight(document, preflightList, withKnownHand(project));
  noteStudioHistory();
}

/**
 * An edit's answer with the open project's hand named, which it does not repeat.
 * @param {Record<string, any>} summary
 */
function withKnownHand(summary) {
  return { ...summary, hand: summary.hand ?? currentHand };
}

async function onRemoveNarration() {
  if (currentProjectId === null || narrationBusy) return;
  const projectId = currentProjectId;
  const generation = timingGeneration;
  narrationBusy = true;
  renderNarrationControls(currentProjectSummary);
  try {
    const response = await projectFetch('/api/projects/' + encodeURIComponent(projectId) + '/narration', { method: 'DELETE' });
    const result = await response.json();
    if (generation !== timingGeneration || currentProjectId !== projectId) return;
    if (!response.ok || !result.ok) {
      setAnimateNarrationStatus(animateNarrationStatus, result.errors?.[0]?.message ?? 'Narration could not be removed.');
      return;
    }
    offerNarrationWordsFile = false;
    setAnimateNarrationStatus(animateNarrationStatus, 'Narration removed.');
    applyNarrationProject(result.project, { preservePanel: true });
  } catch {
    if (generation === timingGeneration && currentProjectId === projectId)
      setAnimateNarrationStatus(animateNarrationStatus, 'Narration could not be removed. Reload to check the project.');
  } finally {
    if (generation === timingGeneration && currentProjectId === projectId) {
      narrationBusy = false;
      renderNarrationControls(currentProjectSummary);
    }
  }
}

/**
 * @param {File} file
 */
async function onNarrationWavChosen(file) {
  if (currentProjectId === null || narrationBusy) return;
  const projectId = currentProjectId;
  const generation = timingGeneration;
  const before = currentProjectSummary;
  narrationBusy = true;
  offerNarrationWordsFile = false;
  setAnimateNarrationStatus(animateNarrationStatus, '');
  setNarrationProgress(narrationProgressLabel(undefined));
  renderNarrationControls(before);
  try {
    const result = await postAnimateNarration(
      projectFetch,
      projectId,
      file,
      (progress) => {
        setNarrationProgress(narrationProgressLabel(progress.step));
      },
    );
    if (generation !== timingGeneration || currentProjectId !== projectId) return;
    if (!result.ok) {
      setNarrationProgress('');
      setAnimateNarrationStatus(animateNarrationStatus, result.message);
      renderNarrationControls(before);
      return;
    }
    setNarrationProgress('');
    offerNarrationWordsFile = transcriptionNeedsWordsFile(result.transcription);
    setAnimateNarrationStatus(
      animateNarrationStatus,
      narrationDoneStatus(result.project, result.transcription),
    );
    applyNarrationProject(result.project);
  } finally {
    if (generation === timingGeneration && currentProjectId === projectId) {
      narrationBusy = false;
      renderNarrationControls(currentProjectSummary);
    } else {
      narrationBusy = false;
    }
  }
}

/**
 * @param {File} file
 */
async function onNarrationWordsChosen(file) {
  if (currentProjectId === null || narrationBusy) return;
  const projectId = currentProjectId;
  const generation = timingGeneration;
  const before = currentProjectSummary;
  narrationBusy = true;
  setNarrationProgress('Loading words file…');
  renderNarrationControls(before);
  try {
    const bytes = await file.arrayBuffer();
    const result = await postAnimateNarrationWords(projectFetch, projectId, bytes);
    if (generation !== timingGeneration || currentProjectId !== projectId) return;
    if (!result.ok) {
      setNarrationProgress('');
      setAnimateNarrationStatus(animateNarrationStatus, result.message);
      renderNarrationControls(before);
      return;
    }
    setNarrationProgress('');
    offerNarrationWordsFile = false;
    const count = result.wordCount;
    setAnimateNarrationStatus(
      animateNarrationStatus,
      count === 1 ? 'Loaded 1 word.' : `Loaded ${count} words.`,
    );
    applyNarrationProject(result.project);
  } finally {
    if (generation === timingGeneration && currentProjectId === projectId) {
      narrationBusy = false;
      renderNarrationControls(currentProjectSummary);
    } else {
      narrationBusy = false;
    }
  }
}

/** @param {string[]} [cutSceneIds] @param {string} [cutProposalId] @param {string} [nearMissId] */
async function onTimeToNarration(cutSceneIds, cutProposalId, nearMissId) {
  if (timeToNarrationBusy) return;
  if (historyStepPending) {
    setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, 'Wait for Undo or Redo to finish, then match again. Nothing has been saved.');
    return;
  }
  if (currentProjectId === null || currentTimingView === null) {
    setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, 'Open a project before matching. Nothing has been saved.');
    return;
  }
  const projectId = currentProjectId;
  const generation = timingGeneration;
  timingReceipt.clear();
  timeToNarrationBusy = true;
  setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, '');
  if (animateTimeToNarrationResult) renderAnimateTimeToNarrationResult(document, animateTimeToNarrationResult, null);
  const hasPendingEdits = panelSaveQueue.pending() || timelineDragQueue.pending();
  setTimeToNarrationProgress(timeToNarrationProgressLabel(hasPendingEdits ? 'waiting-for-edits' : undefined, null));
  renderTimeToNarrationControls(currentProjectSummary ?? currentTimingView);
  let matchStarted = false;
  try {
    await timingWriteBarrier.run(generation, async () => {
      if (generation !== timingGeneration || currentProjectId !== projectId || !currentTimingView) return;
      const beforeSummary = currentProjectSummary;
      const beforeView = currentTimingView;
      const scenes = currentScenePhrases(beforeSummary ?? beforeView);
      const readiness = timeToNarrationReadiness(beforeSummary ?? beforeView, scenes, selectedPanel?.openingDraft());
      if (readiness.reason) {
        setTimeToNarrationProgress('');
        setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, readiness.reason + ' No match was started.');
        return;
      }
      setTimeToNarrationProgress(timeToNarrationProgressLabel(undefined, null));
      matchStarted = true;
      const result = await postAnimateTimeToNarration(
        projectFetch,
        projectId,
        scenes,
        (progress) => {
          if (generation !== timingGeneration || currentProjectId !== projectId) return;
          const scene = beforeSummary?.scenes?.find((item) => item.id === progress.scene);
          setTimeToNarrationProgress(timeToNarrationProgressLabel(progress.step, scene?.name));
        },
        cutSceneIds,
        cutProposalId,
        nearMissId,
      );
      if (generation !== timingGeneration || currentProjectId !== projectId) return;
      if (!result.ok) {
        setTimeToNarrationProgress('');
        const refusedScene = beforeSummary?.scenes?.find((scene) => scene.id === result.sceneId)?.name;
        setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, timeToNarrationRefusalStatus(result, refusedScene));
        if (result.uncertain) {
          if (animateTimeToNarrationResult) renderAnimateTimeToNarrationResult(document, animateTimeToNarrationResult, null);
          return;
        }
        if (animateTimeToNarrationResult) {
          renderAnimateTimeToNarrationResult(document, animateTimeToNarrationResult, {
            project: beforeSummary,
            refusal: {
              message: result.message,
              code: result.code,
              sceneId: result.sceneId ?? null,
              candidates: result.candidates,
              cutProposal: result.cutProposal,
              cutProposalId: result.cutProposalId,
              nearMissProposal: result.nearMissProposal,
              nearMissId: result.nearMissId,
            },
          }, (ids, proposalId) => { void onTimeToNarration(ids, proposalId); },
          (proposalId) => { void onTimeToNarration(undefined, undefined, proposalId); });
        }
        if (result.sceneId) chooseAnimateScene(result.sceneId);
        // A refusal keeps all saved timing unchanged.
        return;
      }
      setTimeToNarrationProgress('');
      const afterView = sceneTimingView(result.project);
      const changes = matchedTimingChanges(beforeView, afterView);
      if (animateTimeToNarrationResult) {
        renderAnimateTimeToNarrationResult(document, animateTimeToNarrationResult, {
          project: result.project,
          proposal: result.proposal,
          overwrittenHandSet: result.overwrittenHandSet,
        });
      }
      applyNarrationProject(result.project, { preservePanel: true });
      setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, timeToNarrationChangedStatus(changes));
      if (changes.length) {
        const change = changes.find((item) => item.sceneId === selectedObjectSceneId && item.layerId === selectedAnimateLayerId)
          ?? changes[0];
        const other = changes.length - 1;
        const message = timingChangeMessage(afterView, change)
          + (other ? ' ' + other + (other === 1 ? ' other timing change.' : ' other timing changes.') : '');
        const target = document.getElementById(timingFieldId(change)) ?? animateTimeToNarrationStatus;
        timingReceipt.show(target, message);
      }
    });
  } catch {
    if (generation === timingGeneration && currentProjectId === projectId) {
      setTimeToNarrationProgress('');
      setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, matchStarted
        ? 'Could not confirm the match result. Reload the project to check what was saved.'
        : 'Could not finish pending timing edits. No match was started. Reload the project to check what was saved.');
    }
  } finally {
    if (generation === timingGeneration && currentProjectId === projectId) {
      timeToNarrationBusy = false;
      renderTimeToNarrationControls(currentProjectSummary);
    }
  }
}

/** Select a scene throughout Animate and show its first moment. */
function chooseAnimateScene(sceneId) {
  const scene = currentTimingView?.scenes.find((row) => row.id === sceneId);
  if (!scene || !currentTimingView) return;
  animateSelectionRevision += 1;
  selectedObjectSceneId = sceneId;
  selectedAnimateLayerId = null;
  setTimelineStatus('');
  renderSelectedPanel(currentTimingView);
  wordPicker?.revealScene();
  renderTimelinePanel(currentTimingView);
  stopPlayback();
  const frame = cuePreviewFrame(scene.cueFrames);
  if (scene.durationTicks === 0) {
    setScenePreview(sceneId);
    frameQueue.clear();
    previewFrame.hidden = true;
    updatePlayhead(Math.max(0, Math.min(Math.max(0, durationFrames - 1), frame)), false);
  } else {
    void showFrame(frame, sceneIsCovered(currentTimingView, sceneId, frame) ? sceneId : null);
  }
  if (timelineRoot) revealTimelineFrame(timelineRoot, frame);
}

/** @param {string} layerId */
function chooseAnimateLayer(layerId) {
  const scene = currentTimingView?.scenes.find((row) => row.id === selectedObjectSceneId);
  if (!scene || !currentTimingView || !scene.layers.some((layer) => layer.id === layerId)) return;
  animateSelectionRevision += 1;
  selectedAnimateLayerId = layerId;
  renderSelectedPanel(currentTimingView);
  renderTimelinePanel(currentTimingView);
  stopPlayback();
  const frame = layerFinishedFrame(scene, layerId);
  if (frame !== null) {
    const boundary = frame === sceneFinishedBoundaryFrame(scene);
    const inspect = boundary || sceneIsCovered(currentTimingView, scene.id, frame);
    void showFrame(frame, inspect ? scene.id : null, boundary);
    if (timelineRoot) revealTimelineFrame(timelineRoot, frame);
  }
}

/** @param {import('./scene-timing.js').SceneTimingView} view */
function renderTimelinePanel(view) {
  if (!timelineRoot) return;
  renderTimeline(document, timelineRoot, view, selectedObjectSceneId, currentFrame, {
    selectedLayerId: selectedAnimateLayerId,
    audio: {
      projectId: currentProjectId, loader: waveformLoader, open: audioRowsOpen,
      voiceControls: animateNarrationControls, voiceStatus: animateNarrationStatus, voiceProgress: animateNarrationProgress,
      musicControls: animateMusicControls, musicStatus: animateMusicStatus,
      onAddVoice: () => { if (!narrationBusy && animateNarrationWavInput) { animateNarrationWavInput.value = ''; animateNarrationWavInput.click(); } },
      onAddMusic: () => { if (!musicBusy && animateMusicInput) { animateMusicInput.value = ''; animateMusicInput.click(); } },
      onSelectWord: (index) => wordPicker?.select(index, false),
      onLoadWords: () => { if (!narrationBusy && animateNarrationWordsInput) { animateNarrationWordsInput.value = ''; animateNarrationWordsInput.click(); } },
    },
    onSeek: (frame) => { stopPlayback(); void showFrame(frame); },
    onDrag: (target, ticks) => { void onTimelineDrag(target, ticks); },
    onSelectScene: (sceneId) => {
      chooseAnimateScene(sceneId);
      document.getElementById('timeline-scene-' + sceneId)?.focus({ preventScroll: true });
    },
    onSelectEndPause: (sceneId) => {
      chooseAnimateScene(sceneId);
      document.getElementById('selected-scene-hold-' + sceneId + '-')?.focus();
    },
    onSelectLayer: (layerId) => {
      chooseAnimateLayer(layerId);
      document.getElementById('timeline-layer-' + layerId)?.focus({ preventScroll: true });
    },
    onRestoreWord: (sceneId, layerId, ticks) => queueSelectedItemSave({
      field: 'layer-cue', sceneId, layerId, raw: formatMoment(ticks),
    }),
  });
}

/** @param {import('../src/project/timeline-drag.js').DragTarget} target @param {number} ticks */
function onTimelineDrag(target, ticks) {
  timingReceipt.clear();
  timelineDragQueue.enqueue(target, ticks);
}

/** @param {import('../src/project/timeline-drag.js').DragTarget} target @param {number} ticks
 * @returns {Promise<boolean>} */
async function saveTimelineDrag(target, ticks) {
  if (currentProjectId === null || !currentTimingView || timingSaveInFlight) return false;
  const projectId = currentProjectId;
  const generation = timingGeneration;
  const selectionAtStart = animateSelectionRevision;
  timingSaveInFlight = true;
  stopPlayback();
  try {
    const response = await projectFetch('/api/projects/' + encodeURIComponent(projectId) + '/timing/timeline-drag', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: target.kind, sceneId: target.sceneId,
        ...(target.layerId ? { layerId: target.layerId } : {}), ticks }),
    });
    const result = await response.json();
    if (generation !== timingGeneration || currentProjectId !== projectId) return false;
    if (!response.ok || !result.ok) {
      setTimelineStatus(result.errors?.[0]?.message ?? 'The timing change was refused.');
      return false;
    }
    currentProjectSummary = result.project;
    const followDrag = shouldSelectDraggedScene(selectionAtStart, animateSelectionRevision);
    const sceneChanged = followDrag && selectedObjectSceneId !== target.sceneId;
    if (followDrag) selectedObjectSceneId = target.sceneId;
    if (sceneChanged) selectedAnimateLayerId = null;
    const view = sceneTimingView(result.project);
    applyTimingView(view, { preservePanel: true });
    if (sceneChanged) renderSelectedPanel(view);
    setTimelineStatus('');
    noteStudioHistory();
    /** @type {import('./selected-item-panel.js').PanelEdit} */
    const edit = { field: target.kind === 'scene-boundary' ? 'scene-cue' : target.kind === 'scene-end' ? 'scene-hold'
      : target.kind === 'layer-start' ? 'layer-cue' : 'layer-duration',
      sceneId: target.sceneId, layerId: target.layerId, raw: '' };
    showSavedTiming(view, edit);
    return true;
  } catch {
    if (generation === timingGeneration && currentProjectId === projectId) setTimelineStatus('Could not save timing. Reload to check the saved project.');
    return false;
  } finally {
    timingSaveInFlight = false;
  }
}

/** @param {import('./selected-item-panel.js').PanelEdit} edit */
function queueSelectedItemSave(edit) {
  const id = currentProjectId;
  const generation = timingGeneration;
  if (historyStepPending) return Promise.resolve({ ok: false, message: 'History is changing. Try again when it finishes.' });
  if (timingWriteBarrier.isActive(generation)) return Promise.resolve({ ok: false, message: 'Matching to narration is in progress. Try again when it finishes.' });
  const saving = panelSaveQueue.enqueue(() => saveSelectedItem(edit, id, generation));
  if (edit.field === 'phrase' && id) {
    pendingOpeningWrites.set(id, saving);
    const clear = () => { if (pendingOpeningWrites.get(id) === saving) pendingOpeningWrites.delete(id); };
    void saving.then(clear, clear);
  }
  return saving;
}

/** @param {import('./selected-item-panel.js').PanelEdit} edit @param {string | null} id @param {number} generation */
async function saveSelectedItem(edit, id, generation) {
  timingReceipt.clear();
  const view = currentTimingView;
  if (!id || !view || id !== currentProjectId || generation !== timingGeneration) {
    return { ok: false, message: 'The project is no longer open.' };
  }
  const scene = view.scenes.find((row) => row.id === edit.sceneId);
  if (!scene) return { ok: false, message: 'This scene no longer exists.' };
  stopPlayback();
  /** @type {{ ok: boolean, posted?: boolean, uncertain?: boolean, message?: string, suggestedTicks?: number, view?: import('./scene-timing.js').SceneTimingView | null }} */
  let result;
  if (edit.field === 'scene-cue' || edit.field === 'scene-hold') {
    result = await saveSceneTiming(projectFetch, id, edit.field === 'scene-cue' ? 'cue' : 'hold', edit.sceneId, edit.raw, view);
  } else if (edit.field === 'phrase') {
    const phrase = edit.raw.trim() === '' && view.scenes.at(-1)?.id === edit.sceneId ? null : edit.raw;
    if (phrase !== null && (phrase.trim() === '' || phrase.length > MAX_SCENE_PHRASE_LENGTH)) {
      return { ok: false, message: `Enter opening words, up to ${MAX_SCENE_PHRASE_LENGTH} characters.` };
    }
    if (phrase === scene.phrase) return { ok: true, value: panelFieldValue(view, edit) };
    const response = await projectFetch('/api/projects/' + encodeURIComponent(id) + '/timing/scene-phrase', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sceneId: edit.sceneId, phrase }),
    });
    const body = await response.json();
    result = response.ok && body?.ok === true && body.project
      ? { ok: true, posted: true, view: sceneTimingView(body.project) }
      : { ok: false, uncertain: response.status >= 500 || response.status === 408 || body?.ok !== false,
        message: timingErrorMessage(body) };
  } else {
    if (!edit.layerId) return { ok: false, message: 'Select a layer first.' };
    let raw = edit.raw;
    if (edit.field === 'layer-cue') {
      const converted = layerCueToSceneTime(raw, scene.cueTicks, panelLayerStart(scene, edit.layerId));
      if (!converted.ok) return { ok: false, message: converted.message, suggestedValue: formatMoment(scene.cueTicks) };
      raw = converted.raw;
    }
    const field = edit.field === 'layer-cue' ? (isPathlessDrawLayer(scene, edit.layerId) ? 'visible' : 'cue')
      : edit.field === 'layer-duration' ? 'duration' : 'anchor';
    result = await saveObjectTiming(projectFetch, id, field, edit.sceneId, edit.layerId, raw, view, { bounded: true });
  }
  if (id !== currentProjectId || generation !== timingGeneration) return { ok: false, message: 'The project is no longer open.' };
  if (!result.ok) {
    if (result.uncertain) return { ok: false, uncertain: true, message: 'The save could not be confirmed. Reload the project to check the saved timing before trying again.' };
    const suggestedValue = typeof result.suggestedTicks === 'number'
      ? (edit.field === 'layer-cue' ? formatMoment(result.suggestedTicks) : formatLength(result.suggestedTicks))
      : undefined;
    return { ok: false, message: result.message ?? 'The change could not be saved.', suggestedValue };
  }
  if (result.posted && result.view) {
    currentProjectSummary = result.view;
    applyTimingView(result.view, { preservePanel: true });
    setSceneTimingStatus(edit.field === 'phrase' ? 'Saved.' : '');
    noteStudioHistory();
    if (edit.field !== 'phrase') showSavedTiming(result.view, edit);
  }
  return { ok: true, value: panelFieldValue(result.view ?? view, edit) };
}

/**
 * @param {boolean} visible
 */
function setSiteHeaderVisible(visible) {
  if (!siteHeader) return;
  siteHeader.hidden = !visible;
}

/**
 * Project path with the current mode and Compose scene selection.
 * @param {string} projectId
 * @param {string} mode
 * @param {string | null | undefined} [sceneId]
 */
function projectEditorHref(projectId, mode, sceneId = selectedComposeSceneId) {
  const path = `/projects/${encodeURIComponent(projectId)}`;
  const withMode = editorModeHref(path, mode);
  return composeSceneHref(withMode, parseEditorMode(withMode), sceneId);
}

/**
 * Point each mode tab at this project so a direct link restores the mode
 * and the Compose scene selection.
 * @param {string} projectId
 */
function syncModeTabHrefs(projectId) {
  for (const mode of EDITOR_MODES) {
    const tab = document.getElementById(`mode-${mode}`);
    if (!tab) continue;
    tab.setAttribute('href', projectEditorHref(projectId, mode));
  }
}

/**
 * Clear the Compose still without touching Animate's playhead.
 */
function clearComposePreview() {
  if (composePreviewAbort) {
    composePreviewAbort.abort();
    composePreviewAbort = null;
  }
  composePreviewToken += 1;
  if (composePreviewObjectUrl) {
    URL.revokeObjectURL(composePreviewObjectUrl);
    composePreviewObjectUrl = null;
  }
  if (composePreviewFrame) composePreviewFrame.removeAttribute('src');
  composeCanvasPointer?.syncOverlay();
  setComposePreviewStatus(composePreviewStatus, '');
}

/**
 * Request the selected scene's cue through the existing preview path.
 * Leaves Animate currentFrame, scrub, and timing fields alone.
 * @param {string | null | undefined} [sceneId]
 */
async function showComposeCuePreview(sceneId = selectedComposeSceneId) {
  if (!composePreviewFrame || currentProjectId === null) return;
  const wanted = typeof sceneId === 'string' ? sceneId.trim() : '';
  if (wanted === '' || !currentProjectSummary) {
    clearComposePreview();
    return;
  }

  const frame = composeSceneFinishedFrame(currentProjectSummary, wanted);
  if (frame === null) {
    clearComposePreview();
    setComposePreviewStatus(composePreviewStatus, 'This scene has no preview frames yet.');
    return;
  }
  if (composePreviewAbort) composePreviewAbort.abort();
  const controller = new AbortController();
  composePreviewAbort = controller;
  const token = ++composePreviewToken;
  setComposePreviewStatus(composePreviewStatus, '');

  try {
    const result = await fetchComposePreviewPng({
      projectId: currentProjectId,
      frame,
      sceneId: wanted,
      signal: controller.signal,
    });
    if (token !== composePreviewToken) return;
    if (!result.ok) {
      setComposePreviewStatus(composePreviewStatus, result.message);
      return;
    }
    if (composePreviewObjectUrl) URL.revokeObjectURL(composePreviewObjectUrl);
    composePreviewObjectUrl = URL.createObjectURL(result.blob);
    composePreviewFrame.src = composePreviewObjectUrl;
    composePreviewFrame.alt = `Scene preview at ${formatMoment(result.frame * TICKS_PER_FRAME)}`;
    composePreviewFrame.decode?.().then(() => {
      composeCanvasPointer?.syncOverlay();
    }, () => {
      composeCanvasPointer?.syncOverlay();
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    if (token !== composePreviewToken) return;
    setComposePreviewStatus(
      composePreviewStatus,
      error instanceof Error ? error.message : 'Could not load the scene frame.',
    );
  }
}

/**
 * Keep the Compose scene token in the URL when the resolved selection changes.
 * @param {string | null} sceneId
 * @param {boolean} [replace]
 */
function syncComposeSceneInUrl(sceneId, replace = false) {
  const id = routeProjectId();
  if (!id) return;
  const mode = parseEditorMode(window.location.search);
  const selectedMode = mode === 'compose' ? mode : 'compose';
  syncModeTabHrefs(id);
  const next = projectEditorHref(id, selectedMode, sceneId);
  const current = `${window.location.pathname}${window.location.search}`;
  if (next === current) return;
  const state = { editorMode: selectedMode, composeScene: sceneId };
  if (replace) history.replaceState(state, '', next);
  else history.pushState(state, '', next);
}

/**
 * Render Compose scenes from the open summary.
 * @param {string | null | undefined} [wantedSceneId]
 * @returns {string | null}
 */
function applyComposeScenes(wantedSceneId = selectedComposeSceneId) {
  if (!composeSceneList) {
    selectedComposeSceneId = null;
    selectedComposeLayerId = applyComposeLayers(null);
    applyComposeFacts();
    return null;
  }
  selectedComposeSceneId = renderComposeSceneStrip(
    document,
    composeSceneList,
    composeSceneEmpty,
    currentProjectSummary,
    wantedSceneId,
    {
      projectId: currentProjectId,
      menuRoot: document.getElementById('compose-scene-menu'),
      traceDisabled: Boolean(composeTraceDisabledReason(currentProjectSummary,
        resolveComposeSceneId(composeScenesFromSummary(currentProjectSummary), wantedSceneId))),
      traceReason: composeTraceDisabledReason(currentProjectSummary,
        resolveComposeSceneId(composeScenesFromSummary(currentProjectSummary), wantedSceneId)) ?? '',
      onTrace() { btnComposeSceneTrace?.click(); },
      onSelect(sceneId) {
        selectComposeScene(sceneId);
        focusComposeStripButton(sceneId);
      },
      onDuplicate(sceneId) {
        void onComposeSceneWrite('scene-duplicate', { sceneId });
      },
      onDelete(sceneId) {
        void onComposeSceneWrite('scene-delete', { sceneId });
      },
      onReorder(sceneIds, source) {
        void onComposeSceneWrite('scene-reorder', { sceneIds }, source);
      },
    },
  );
  if (btnComposeSceneAdd) {
    btnComposeSceneAdd.disabled = currentProjectId === null || composeTraceBusy;
  }
  applyComposeTraceControls();
  selectedComposeLayerId = applyComposeLayers(selectedComposeLayerId);
  applyComposeUploads();
  applyComposeFacts();
  return selectedComposeSceneId;
}

/**
 * Show or clear the Trace scene progress block.
 * @param {boolean} visible
 * @param {string} [label]
 * @param {number} [ratio]
 */
function setComposeTraceProgress(visible, label = 'Tracing scene…', ratio = 0) {
  if (composeTraceProgress) composeTraceProgress.hidden = !visible;
  if (composeTraceProgressLabel) {
    composeTraceProgressLabel.textContent = label;
  }
  if (composeTraceProgressBar) {
    const percent = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    composeTraceProgressBar.value = percent;
  }
  if (btnComposeTraceCancel) {
    btnComposeTraceCancel.disabled = !visible;
  }
}

/**
 * Enable or disable Trace scene from the selected scene summary.
 */
function applyComposeTraceControls() {
  const reason = composeTraceBusy
    ? ''
    : (currentProjectId === null
      ? 'Open a project to trace a scene.'
      : composeTraceDisabledReason(currentProjectSummary, selectedComposeSceneId));
  applyComposeTraceButtonState(
    btnComposeSceneTrace,
    composeTraceReason,
    composeTraceBusy ? '' : reason,
    { busy: composeTraceBusy },
  );
  if (composeTraceBusy) {
    if (composeTraceReason) {
      composeTraceReason.textContent = '';
      composeTraceReason.hidden = true;
    }
  }
}

/**
 * Trace the selected Compose scene with NDJSON progress and cancel.
 */
async function onComposeSceneTrace() {
  if (currentProjectId === null || selectedComposeSceneId === null || composeTraceBusy) return;
  const reason = composeTraceDisabledReason(currentProjectSummary, selectedComposeSceneId);
  if (reason !== '') {
    applyComposeTraceControls();
    return;
  }
  const generation = timingGeneration;
  const projectId = currentProjectId;
  const sceneId = selectedComposeSceneId;
  const before = currentProjectSummary;
  const controller = new AbortController();
  composeTraceAbort = controller;
  composeTraceBusy = true;
  setComposeSceneStatus(composeSceneStatus, '');
  setComposeTraceProgress(true, formatComposeTraceProgress(null), 0);
  applyComposeTraceControls();
  if (btnComposeSceneAdd) btnComposeSceneAdd.disabled = true;
  try {
    const result = await postComposeSceneTrace(projectFetch, projectId, sceneId, {
      signal: controller.signal,
      onProgress(event) {
        setComposeTraceProgress(
          true,
          formatComposeTraceProgress(event),
          composeTraceProgressRatio(event),
        );
      },
    });
    if (generation !== timingGeneration || currentProjectId !== projectId) return;
    if (!result.ok) {
      if (result.cancelled) {
        setComposeSceneStatus(composeSceneStatus, '');
      } else {
        setComposeSceneStatus(composeSceneStatus, result.message);
      }
      currentProjectSummary = before;
      selectedComposeSceneId = applyComposeScenes(selectedComposeSceneId);
      void showComposeCuePreview(selectedComposeSceneId);
      return;
    }
    composeTraceWipeByScene.set(sceneId, new Set(result.sceneWipeLayers));
    currentProjectSummary = result.project;
    const view = sceneTimingView(result.project);
    applyTimingView(view);
    selectedComposeSceneId = applyComposeScenes(selectedComposeSceneId);
    setComposeSceneStatus(composeSceneStatus, result.notice ?? '');
    noteStudioHistory();
    void showComposeCuePreview(selectedComposeSceneId);
  } finally {
    composeTraceBusy = false;
    composeTraceAbort = null;
    setComposeTraceProgress(false);
    applyComposeTraceControls();
    if (btnComposeSceneAdd) {
      btnComposeSceneAdd.disabled = currentProjectId === null;
    }
  }
}

/**
 * @param {import('./compose-scenes.js').ComposeSceneAction} action
 * @param {Record<string, unknown>} body
 */
async function onComposeSceneWrite(action, body, focusSceneId = null) {
  if (currentProjectId === null || composeSceneSaveInFlight) return;
  const generation = timingGeneration;
  const projectId = currentProjectId;
  const before = currentProjectSummary;
  composeSceneSaveInFlight = true;
  setComposeSceneStatus(composeSceneStatus, '');
  try {
    const result = await postComposeSceneWrite(
      projectFetch,
      projectId,
      action,
      body,
      before,
    );
    if (generation !== timingGeneration || currentProjectId !== projectId) return;
    if (!result.ok || !result.project) {
      setProjectSaveState('error', result.message);
      setComposeSceneStatus(composeSceneStatus, result.message);
      return;
    }
    currentProjectSummary = result.project;
    const view = sceneTimingView(result.project);
    applyTimingView(view);
    /** @type {string | null} */
    let wanted = resolveComposeSceneId(
      composeScenesFromSummary(result.project),
      selectedComposeSceneId,
    );
    if (action === 'scene-add') {
      const added = composeSceneIdAfterAdd(before, result.project);
      if (added) wanted = added;
    } else if (action === 'scene-duplicate' && typeof body.sceneId === 'string') {
      const copied = composeSceneIdAfterDuplicate(before, result.project, body.sceneId);
      if (copied) wanted = copied;
    }
    if (focusSceneId) wanted = focusSceneId;
    selectedComposeSceneId = wanted;
    selectedComposeSceneId = applyComposeScenes(selectedComposeSceneId);
    const urlScene = parseComposeScene(window.location.search);
    if (urlScene !== selectedComposeSceneId) {
      syncComposeSceneInUrl(selectedComposeSceneId, action === 'scene-delete');
    }
    setComposeSceneStatus(composeSceneStatus, (action === 'scene-add' || action === 'scene-duplicate')
      && before?.narration?.status === 'present' ? 'Match to narration again after adding or duplicating a scene.' : '');
    noteStudioHistory();
    void showComposeCuePreview(selectedComposeSceneId);
    if (action === 'scene-delete') {
      focusComposeSceneRow(composeSceneList, selectedComposeSceneId);
    } else if (action === 'scene-reorder' && focusSceneId) {
      focusComposeStripButton(focusSceneId);
    }
  } finally {
    composeSceneSaveInFlight = false;
  }
}

/**
 * Render Compose layers for the selected scene. Selection is local only.
 * @param {string | null | undefined} [wantedLayerId]
 * @returns {string | null}
 */
function applyComposeLayers(wantedLayerId = selectedComposeLayerId) {
  if (!composeLayerList) {
    selectedComposeLayerId = null;
    composeLayerSelectionCleared = false;
    applyComposeFacts();
    return null;
  }
  const wipeNames = selectedComposeSceneId
    ? (composeTraceWipeByScene.get(selectedComposeSceneId) ?? null)
    : null;
  const allowEmpty = composeLayerSelectionCleared === true
    && (wantedLayerId === null || wantedLayerId === undefined || wantedLayerId === '');
  selectedComposeLayerId = renderComposeLayerList(
    document,
    composeLayerList,
    composeLayerEmpty,
    currentProjectSummary,
    selectedComposeSceneId,
    wantedLayerId,
    {
      allowEmptySelection: allowEmpty,
      projectId: currentProjectId,
      wipeLayerNames: wipeNames,
      layerTraceMark: composeLayerTraceMark,
      onSelect(layerId) {
        selectComposeLayer(layerId);
        focusComposeLayerControl(layerId);
      },
      onStackOrder(layerIds) {
        void onComposeLayerWrite('stack-order', {
          sceneId: selectedComposeSceneId,
          layerIds,
        });
      },
      onHidden(layerId, hidden) {
        void onComposeLayerWrite('layer-hidden', {
          sceneId: selectedComposeSceneId,
          layerId,
          hidden,
        });
      },
      onLocked(layerId, locked) {
        void onComposeLayerWrite('layer-lock', {
          sceneId: selectedComposeSceneId,
          layerId,
          locked,
        });
      },
    },
  );
  if (selectedComposeLayerId !== null) composeLayerSelectionCleared = false;
  applyComposeFacts();
  applyComposeUploads();
  composeCanvasPointer?.syncOverlay();
  return selectedComposeLayerId;
}

/**
 * Show or clear the Uploads progress block.
 * @param {boolean} visible
 * @param {string} [label]
 * @param {number} [ratio]
 */
function setComposeUploadProgress(visible, label = '', ratio = 0) {
  if (composeUploadsProgress) composeUploadsProgress.hidden = !visible;
  if (composeUploadsProgressLabel) {
    composeUploadsProgressLabel.textContent = label;
  }
  if (composeUploadsProgressBar) {
    const percent = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    composeUploadsProgressBar.value = percent;
  }
  if (composeUploadsCancel instanceof HTMLButtonElement) {
    composeUploadsCancel.disabled = !visible;
  }
  if (composeUploadsChoose instanceof HTMLButtonElement) {
    composeUploadsChoose.disabled = visible || currentProjectId === null;
  }
}

/**
 * Render Uploads groups for the remembered PSD session on this project.
 */
function applyComposeUploads() {
  if (!composeUploadsGroupList) return;
  if (composePsdSessionProjectId !== currentProjectId) {
    composePsdSession = null;
    composePsdSessionProjectId = currentProjectId;
  }
  renderComposeUploadGroups(
    document,
    composeUploadsGroupList,
    composeUploadsSession,
    composePsdSession,
    currentProjectSummary,
    selectedComposeSceneId,
    {
      busy: composeUploadBusy,
      onImport(groupName) {
        void onComposePsdImport(groupName);
      },
    },
  );
  if (composeUploadsChoose instanceof HTMLButtonElement && !composeUploadBusy) {
    composeUploadsChoose.disabled = currentProjectId === null;
  }
}

/**
 * Upload a chosen PSD for the open project and remember its groups.
 * @param {File} file
 */
async function onComposePsdUpload(file) {
  if (currentProjectId === null || composeUploadBusy) return;
  const name = typeof file.name === 'string' ? file.name : '';
  if (!/\.psd$/i.test(name)) {
    setComposeUploadStatus(composeUploadsStatus, 'Choose a .psd file.');
    return;
  }
  const generation = timingGeneration;
  const projectId = currentProjectId;
  composeUploadBusy = true;
  if (composeUploadAbort) composeUploadAbort.abort();
  const controller = new AbortController();
  composeUploadAbort = controller;
  setComposeUploadStatus(composeUploadsStatus, '');
  setComposeUploadProgress(true, composeUploadProgressLabel(0), 0);
  applyComposeUploads();
  try {
    const result = await uploadComposePsd(
      xhrComposePsdUpload,
      projectId,
      file,
      name,
      {
        signal: controller.signal,
        onProgress(ratio) {
          setComposeUploadProgress(true, composeUploadProgressLabel(ratio), ratio);
        },
      },
    );
    if (generation !== timingGeneration || currentProjectId !== projectId) return;
    if (!result.ok) {
      setComposeUploadProgress(false);
      setComposeUploadStatus(composeUploadsStatus, result.message);
      return;
    }
    composePsdSession = result.session;
    composePsdSessionProjectId = projectId;
    setComposeUploadProgress(false);
    setComposeUploadStatus(composeUploadsStatus, '');
    applyComposeUploads();
  } finally {
    if (composeUploadAbort === controller) composeUploadAbort = null;
    composeUploadBusy = false;
    if (generation === timingGeneration && currentProjectId === projectId) {
      setComposeUploadProgress(false);
      applyComposeUploads();
    }
  }
}

/**
 * Import one remembered PSD group into the selected empty scene.
 * @param {string} groupName
 */
async function onComposePsdImport(groupName) {
  if (
    currentProjectId === null
    || composeUploadBusy
    || !composePsdSession
    || composePsdSessionProjectId !== currentProjectId
  ) {
    return;
  }
  const sceneId = typeof selectedComposeSceneId === 'string' ? selectedComposeSceneId.trim() : '';
  if (sceneId === '') return;
  const generation = timingGeneration;
  const projectId = currentProjectId;
  const before = currentProjectSummary;
  composeUploadBusy = true;
  setComposeUploadStatus(composeUploadsStatus, '');
  applyComposeUploads();
  try {
    const result = await postComposePsdImport(
      projectFetch,
      projectId,
      {
        sceneId,
        uploadId: composePsdSession.uploadId,
        group: groupName,
      },
      before,
    );
    if (generation !== timingGeneration || currentProjectId !== projectId) return;
    if (!result.ok || !result.project) {
      setComposeUploadStatus(composeUploadsStatus, result.message);
      return;
    }
    currentProjectSummary = result.project;
    const view = sceneTimingView(result.project);
    applyTimingView(view);
    selectedComposeSceneId = applyComposeScenes(selectedComposeSceneId);
    setComposeUploadStatus(composeUploadsStatus, `Imported ${groupName}.`);
    noteStudioHistory();
    void showComposeCuePreview(selectedComposeSceneId);
  } finally {
    composeUploadBusy = false;
    if (generation === timingGeneration && currentProjectId === projectId) {
      applyComposeUploads();
    }
  }
}

/**
 * @param {import('./compose-layers.js').ComposeLayerAction} action
 * @param {Record<string, unknown>} body
 */
async function onComposeLayerWrite(action, body) {
  if (currentProjectId === null || composeLayerSaveInFlight) return;
  const focused = document.activeElement;
  const restoreLayerFocus = Boolean(focused && composeLayerList?.contains(focused));
  const focusedLayerId = focused?.closest('.compose-layer-item')?.getAttribute('data-layer-id') ?? null;
  const sceneId = typeof body.sceneId === 'string' ? body.sceneId.trim() : '';
  if (sceneId === '') return;
  const generation = timingGeneration;
  const projectId = currentProjectId;
  const before = currentProjectSummary;
  composeLayerSaveInFlight = true;
  setComposeLayerStatus(composeLayerStatus, '');
  try {
    const result = await postComposeLayerWrite(
      projectFetch,
      projectId,
      action,
      body,
      before,
    );
    if (generation !== timingGeneration || currentProjectId !== projectId) return;
    if (!result.ok || !result.project) {
      setProjectSaveState('error', result.message);
      setComposeLayerStatus(composeLayerStatus, result.message);
      applyComposeFacts();
      showComposeArrangeError(document, result.message);
      return;
    }
    currentProjectSummary = result.project;
    const view = sceneTimingView(result.project);
    applyTimingView(view);
    applyComposeScenes(selectedComposeSceneId);
    if (restoreLayerFocus) focusComposeLayerControl(focusedLayerId ?? selectedComposeLayerId);
    setComposeLayerStatus(composeLayerStatus, '');
    showComposeArrangeError(document, '');
    noteStudioHistory();
    void showComposeCuePreview(selectedComposeSceneId);
  } finally {
    composeLayerSaveInFlight = false;
  }
}

/**
 * Render read-only Compose selection facts and the Arrange inspector.
 */
function applyComposeFacts() {
  if (!composeFacts) return;
  renderComposeFacts(
    document,
    composeFacts,
    currentProjectSummary,
    selectedComposeSceneId,
    selectedComposeLayerId,
  );
  renderComposeArrange(
    document,
    composeFacts,
    currentProjectSummary,
    selectedComposeSceneId,
    selectedComposeLayerId,
    {
      onTranslate(body) {
        void onComposeLayerWrite('layer-translate', body);
      },
      onScaleRotate(body) {
        void onComposeLayerWrite('layer-scale-rotate', body);
      },
      onOpacity(body) {
        void onComposeLayerWrite('layer-opacity', body);
      },
      onFlip(body) {
        void onComposeLayerWrite('layer-flip', body);
      },
    },
  );
}

/**
 * Keep Compose selection in the URL. Does not load or write the project.
 * @param {string} sceneId
 */
function focusComposeStripButton(sceneId) {
  if (!composeSceneList || !sceneId) return;
  const buttons = composeSceneList.querySelectorAll('.compose-scene-button');
  for (const button of buttons) {
    if (button instanceof HTMLButtonElement && button.dataset.sceneId === sceneId) {
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      break;
    }
  }
}

/**
 * Keep Compose selection in the URL. Does not load or write the project.
 * @param {string} sceneId
 */
function selectComposeScene(sceneId) {
  const id = routeProjectId();
  if (!id) return;
  selectedComposeLayerId = null;
  composeLayerSelectionCleared = false;
  selectedComposeSceneId = applyComposeScenes(sceneId);
  const mode = parseEditorMode(window.location.search);
  const selectedMode = mode === 'compose' ? mode : 'compose';
  applyEditorMode(document, selectedMode);
  syncModeTabHrefs(id);
  const next = projectEditorHref(id, selectedMode, selectedComposeSceneId);
  const current = `${window.location.pathname}${window.location.search}`;
  if (next !== current) {
    history.pushState({ editorMode: selectedMode, composeScene: selectedComposeSceneId }, '', next);
  }
  void showComposeCuePreview(selectedComposeSceneId);
}

/**
 * Keep Compose layer selection in memory only. Does not write the project.
 * @param {string} layerId
 */
function focusComposeLayerControl(layerId) {
  if (!composeLayerList || !layerId) return;
  for (const button of composeLayerList.querySelectorAll('.compose-layer-button')) {
    if (button instanceof HTMLButtonElement && button.dataset.layerId === layerId) {
      button.focus({ preventScroll: true });
      return;
    }
  }
}

/** @param {string} layerId */
function selectComposeLayer(layerId) {
  composeLayerSelectionCleared = false;
  selectedComposeLayerId = applyComposeLayers(layerId);
}

/**
 * Clear the Compose layer selection without writing the project.
 */
function clearComposeLayerSelection() {
  composeLayerSelectionCleared = true;
  selectedComposeLayerId = applyComposeLayers(null);
}

/**
 * Change mode without loading the project again. Timing fields and an
 * in-flight export stay in the document; only the visible panel changes.
 * Compose freezes Animate playback so the playhead survives the visit, and
 * requests its own still without overwriting currentFrame.
 * @param {string} mode
 */
function selectEditorMode(mode) {
  const selected = applyEditorMode(document, mode);
  if (selected !== 'animate') stopPlayback();
  const id = routeProjectId();
  if (id) {
    syncModeTabHrefs(id);
    const next = projectEditorHref(id, selected, selectedComposeSceneId);
    const current = `${window.location.pathname}${window.location.search}`;
    if (next !== current) {
      history.pushState({ editorMode: selected, composeScene: selectedComposeSceneId }, '', next);
    }
  }
  if (selected === 'compose') {
    selectedComposeSceneId = applyComposeScenes(selectedComposeSceneId);
    void showComposeCuePreview(selectedComposeSceneId);
  }
  return selected;
}

async function loadHome() {
  timingGeneration += 1;
  closePreviewPreparation(currentProjectId);
  stopPreviewStatusPolling();
  historyControls?.clear();
  stopPlayback();
  setScenePreview(null);
  clearPreviewPicture();
  selectedObjectSceneId = null;
  void updateSelectedSceneThumbnail(null);
  currentProjectId = null;
  currentProjectSummary = null;
  selectedComposeSceneId = null;
  selectedComposeLayerId = null;
  composeLayerSelectionCleared = false;
  if (composeUploadAbort) composeUploadAbort.abort();
  composeUploadAbort = null;
  composeUploadBusy = false;
  composePsdSession = null;
  composePsdSessionProjectId = null;
  currentProposalId = null;
  currentProposalView = null;
  setSiteHeaderVisible(false);
  homeView?.removeAttribute('hidden');
  projectView?.setAttribute('hidden', '');
  proposalView?.setAttribute('hidden', '');
  showHomeNotice(homeMessage, '');
  showHomeNotice(proposalsHomeMessage, '');
  if (projectList) projectList.replaceChildren();
  if (proposalList) proposalList.replaceChildren();
  if (composeSceneList) composeSceneList.replaceChildren();
  if (composeSceneEmpty) {
    composeSceneEmpty.hidden = true;
    composeSceneEmpty.textContent = '';
  }
  clearComposePreview();
  if (composeLayerList) composeLayerList.replaceChildren();
  if (composeLayerEmpty) {
    composeLayerEmpty.hidden = true;
    composeLayerEmpty.textContent = '';
  }
  setComposeLayerStatus(composeLayerStatus, '');
  setComposeSceneStatus(composeSceneStatus, '');
  setComposeUploadStatus(composeUploadsStatus, '');
  setComposeUploadProgress(false);
  composeTraceBusy = false;
  if (composeTraceAbort) {
    composeTraceAbort.abort();
    composeTraceAbort = null;
  }
  composeTraceWipeByScene.clear();
  setComposeTraceProgress(false);
  applyComposeTraceControls();
  if (composeUploadsGroupList) composeUploadsGroupList.replaceChildren();
  if (composeUploadsSession) {
    composeUploadsSession.hidden = true;
    composeUploadsSession.textContent = '';
  }
  activateComposeDockTab(document, 'layers');
  if (btnComposeSceneAdd) btnComposeSceneAdd.disabled = true;
  if (composeFacts) {
    composeFacts.replaceChildren();
    composeFacts.hidden = true;
  }

  const { response, body } = await api('/api/projects');
  if (!response.ok) {
    showHomeNotice(homeMessage, body.errors?.[0]?.message ?? 'Could not list projects.');
  } else {
    showHomeNotice(homeMessage, body.message);
    if (projectList) renderProjectCards(document, projectList, body.projects ?? []);
  }

  void loadRecentExports();
  const proposals = await api('/api/proposals');
  if (!proposals.response.ok) {
    showHomeNotice(
      proposalsHomeMessage,
      proposals.body.errors?.[0]?.message ?? 'Could not list proposals.',
    );
    return;
  }
  const proposalsHeading = document.getElementById("proposals-home-heading");
  if (proposalsHeading) proposalsHeading.hidden = !(proposals.body.proposals?.length);
  showHomeNotice(proposalsHomeMessage, proposals.body.proposals?.length ? proposals.body.message : "");
  if (proposalList) renderProposalLinks(document, proposalList, proposals.body.proposals ?? []);
}

async function loadRecentExports() {
  const list = document.getElementById('recent-exports-list');
  const message = document.getElementById('recent-exports-message');
  if (!list || !message) return;
  list.replaceChildren();
  message.hidden = false;
  message.textContent = 'Loading recent exports…';
  try {
    const { response, body } = await api('/api/recent-exports');
    if (!response.ok) throw Error('Could not list recent exports.');
    const exports = body.exports ?? [];
    renderRecentExports(document, list, exports);
    message.textContent = exports.length ? '' : 'No exports yet.';
    message.hidden = exports.length > 0;
  } catch {
    message.textContent = 'Recent exports could not be loaded.';
  }
}

/**
 * @param {string} projectId
 * @param {{ keepExport?: boolean }} [options]
 */
async function loadProject(projectId, options = {}) {
  setProjectSaveState('saved');
  timingGeneration += 1;
  if (currentProjectId !== projectId) closePreviewPreparation(currentProjectId);
  stopPreviewStatusPolling();
  const generation = timingGeneration;
  historyControls?.clear();
  stopPlayback();
  setScenePreview(null);
  clearPreviewPicture();
  void updateSelectedSceneThumbnail(null);
  currentProposalId = null;
  setSiteHeaderVisible(false);
  homeView?.setAttribute('hidden', '');
  proposalView?.setAttribute('hidden', '');
  projectView?.removeAttribute('hidden');
  if (projectError) {
    projectError.hidden = true;
    projectError.textContent = '';
  }
  if (!options.keepExport) {
    if (exportStatus) exportStatus.textContent = '';
    clearExportProgress();
    if (exportResult) {
      renderExportQueueResult(document, exportResult, { ok: false });
    }
  }

  // A same-project reload must not read ahead of an opening save whose
  // response is still in flight.
  await pendingOpeningWrites.get(projectId)?.catch(() => {});
  if (generation !== timingGeneration) return;
  const { response, body } = await api(`/api/projects/${encodeURIComponent(projectId)}`);
  if (!response.ok) {
    if (projectName) projectName.textContent = 'Project';
    fillMeta({});
    if (projectError) {
      projectError.hidden = false;
      projectError.textContent = body.errors?.[0]?.message ?? 'Project not found.';
    }
    currentProjectId = null;
    currentProjectSummary = null;
    durationFrames = 0;
    narrationBusy = false;
    musicBusy = false;
    offerNarrationWordsFile = false;
    timeToNarrationBusy = false;
    setAnimateNarrationStatus(animateNarrationStatus, '');
    setNarrationProgress('');
    if (animateNarrationControls) animateNarrationControls.replaceChildren();
    if (animateMusicControls) animateMusicControls.replaceChildren();
    if (animateMusicStatus) animateMusicStatus.textContent = '';
    setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, '');
    setTimeToNarrationProgress('');
    if (animateTimeToNarrationControls) animateTimeToNarrationControls.replaceChildren();
    if (animateTimeToNarrationResult) animateTimeToNarrationResult.replaceChildren();
    clearSceneTiming();
    applyComposeScenes(null);
    clearComposePreview();
    if (preflightList) preflightList.replaceChildren();
    btnExport.disabled = true;
    historyControls?.clear();
    return;
  }
  if (generation !== timingGeneration) return;

  const project = body.project;
  if (currentProjectId !== project.folderId) {
    composeTraceWipeByScene.clear();
  }
  currentProjectId = project.folderId;
  startPreviewStatusPolling();
  currentProjectSummary = project;
  offerNarrationWordsFile = false;
  timeToNarrationBusy = false;
  setAnimateNarrationStatus(animateNarrationStatus, '');
  setNarrationProgress('');
  setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, '');
  setTimeToNarrationProgress('');
  if (animateTimeToNarrationResult) animateTimeToNarrationResult.replaceChildren();
  currentHand = project.hand ?? null;
  if (preflightList) renderPreflight(document, preflightList, project);
  if (outputMatrixBody) renderOutputMatrix(document, outputMatrixBody, btnExport, project.size);
  if (projectName) projectName.textContent = project.name;
  if (!options.keepExport) currentFrame = 0;
  const view = sceneTimingView(project);
  // The project GET reconciles any opening whose save response was lost.
  selectedPanel?.reset({ authoritative: true });
  const picture = applyTimingView(view);
  setSceneTimingStatus(view.scenes.length === 0 ? 'This project has no scenes.' : '');
  applyComposeScenes(parseComposeScene(window.location.search) ?? selectedComposeSceneId);
  syncModeTabHrefs(project.folderId);
  void historyControls?.load(project.folderId);
  btnExport.disabled = false;
  await picture;
  if (parseEditorMode(window.location.search) === 'compose') {
    void showComposeCuePreview(selectedComposeSceneId);
  }
}

/**
 * Refresh Compose, Animate, and Deliver from a history step.
 * Keeps the selected scene and layer when they still exist, selects a scene
 * that came back, and otherwise falls back to the first scene.
 * The scene query is updated to match. This does not reload the page.
 * @param {Record<string, any>} project
 */
function applyHistoryProject(project) {
  const before = currentProjectSummary;
  const selection = historySelectionAfterStep(
    before,
    project,
    selectedComposeSceneId,
    selectedComposeLayerId,
  );
  currentProjectSummary = project;
  selectedComposeSceneId = selection.sceneId;
  selectedComposeLayerId = selection.layerId;
  composeLayerSelectionCleared = false;
  if (projectName && typeof project?.name === 'string' && project.name !== '') {
    projectName.textContent = project.name;
  }
  const view = sceneTimingView(project);
  // The project controls are ready synchronously. Picture preparation may
  // take longer and must not keep subsequent timing edits locked.
  void applyTimingView(view);
  setSceneTimingStatus(view.scenes.length === 0 ? 'This project has no scenes.' : '');
  applyComposeScenes(selectedComposeSceneId);
  if (preflightList) renderPreflight(document, preflightList, withKnownHand(project));
  const id = routeProjectId();
  if (id) {
    syncModeTabHrefs(id);
    const next = historySceneHref(
      `${window.location.pathname}${window.location.search}`,
      selectedComposeSceneId,
    );
    const current = `${window.location.pathname}${window.location.search}`;
    if (next !== current) {
      history.replaceState(
        { editorMode: parseEditorMode(next), composeScene: selectedComposeSceneId },
        '',
        next,
      );
    }
  }
  void showComposeCuePreview(selectedComposeSceneId);
  const composePanel = document.getElementById('mode-panel-compose');
  const composeOpen = !!composePanel
    && composePanel.hidden !== true
    && !composePanel.hasAttribute('hidden');
  if (selection.restoredSceneId && composeOpen) {
    focusComposeSceneRow(composeSceneList, selectedComposeSceneId);
  }
}

/**
 * @param {Record<string, any>} view
 */
function applyProposalView(view) {
  currentProposalView = view;
  const proposal = view.proposal;
  if (!proposal) {
    if (proposalEmpty) proposalEmpty.hidden = false;
    if (proposalDone) proposalDone.hidden = true;
    if (proposalReview) proposalReview.hidden = true;
    if (proposalProgress) proposalProgress.textContent = view.message ?? '';
    if (btnApproveProposal) btnApproveProposal.disabled = true;
    return;
  }

  if (proposalEmpty) proposalEmpty.hidden = true;
  if (proposalName) proposalName.textContent = proposal.name ?? currentProposalId ?? 'Path proposal';
  const resolved = proposal.resolvedCount ?? 0;
  const total = proposal.regionCount ?? 0;
  const remaining = proposal.unresolved ?? 0;
  if (proposalProgress) {
    proposalProgress.textContent = total === 0
      ? 'No review regions.'
      : `${resolved} resolved, ${remaining} remaining.`;
  }

  if (total === 0) {
    if (proposalDone) proposalDone.hidden = false;
    if (proposalReview) proposalReview.hidden = true;
  } else {
    if (proposalDone) proposalDone.hidden = true;
    if (proposalReview) proposalReview.hidden = false;
  }

  if (btnApproveProposal) {
    btnApproveProposal.disabled = !proposal.approval?.allowed || view.approved !== null;
  }

  const regions = proposal.regions ?? [];
  if (!selectedRegionId || !regions.some((r) => r.id === selectedRegionId)) {
    selectedRegionId = regions.find((r) => !r.resolved)?.id ?? regions[0]?.id ?? null;
  }
  renderRegionList(regions);
  renderSelectedRegion();
}

/**
 * @param {Array<Record<string, any>>} regions
 */
function renderRegionList(regions) {
  if (!regionList) return;
  regionList.replaceChildren();
  for (const region of regions) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'type-body';
    button.textContent = `${region.id} · ${region.reason} · ${region.resolved ? 'resolved' : 'unresolved'}`;
    button.setAttribute('aria-current', region.id === selectedRegionId ? 'true' : 'false');
    button.addEventListener('click', () => {
      selectedRegionId = region.id;
      renderRegionList(regions);
      renderSelectedRegion();
    });
    li.append(button);
    regionList.append(li);
  }
}

function selectedRegion() {
  const regions = currentProposalView?.proposal?.regions ?? [];
  return regions.find((r) => r.id === selectedRegionId) ?? null;
}

function renderSelectedRegion() {
  const region = selectedRegion();
  const proposal = currentProposalView?.proposal;
  if (!region || !proposal) {
    if (regionDetail) regionDetail.textContent = '';
    if (flaggedPathList) flaggedPathList.replaceChildren();
    return;
  }
  if (regionDetail) {
    regionDetail.textContent = `${region.message} At (${region.point[0]}, ${region.point[1]}).`;
  }
  if (regionNote) regionNote.value = region.note ?? '';
  drawRegionCanvas(region, proposal);
  renderFlaggedPaths(region, proposal);
}

/**
 * @param {Record<string, any>} region
 * @param {Record<string, any>} proposal
 */
function renderFlaggedPaths(region, proposal) {
  if (!flaggedPathList) return;
  flaggedPathList.replaceChildren();
  const order = proposal.paths ?? [];
  const flagged = order.filter((p) => region.pathIds.includes(p.id));
  flagged.forEach((path, index) => {
    const li = document.createElement('li');
    const title = document.createElement('p');
    title.className = 'type-body';
    title.textContent = `${index + 1}. ${path.id}`;
    const actions = document.createElement('div');
    actions.className = 'flagged-path-actions';
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', `Actions for ${path.id}`);

    const reverse = document.createElement('button');
    reverse.type = 'button';
    reverse.className = 'control';
    reverse.textContent = 'Reverse direction';
    reverse.setAttribute('aria-label', `Reverse direction of ${path.id}`);
    reverse.addEventListener('click', () => {
      void runPathAction('reverse', path.id);
    });

    const earlier = document.createElement('button');
    earlier.type = 'button';
    earlier.className = 'control';
    earlier.textContent = 'Move earlier';
    earlier.setAttribute('aria-label', `Move ${path.id} earlier in draw order`);
    earlier.addEventListener('click', () => {
      void runPathAction('move-earlier', path.id);
    });

    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'control';
    later.textContent = 'Move later';
    later.setAttribute('aria-label', `Move ${path.id} later in draw order`);
    later.addEventListener('click', () => {
      void runPathAction('move-later', path.id);
    });

    actions.append(reverse, earlier, later);
    li.append(title, actions);
    flaggedPathList.append(li);
  });
}

/**
 * @param {Record<string, any>} region
 * @param {Record<string, any>} proposal
 */
function drawRegionCanvas(region, proposal) {
  if (!regionCanvas || !proposalSourceImage) return;
  const ctx = regionCanvas.getContext('2d');
  if (!ctx) return;
  const pad = Math.max(48, (region.radius ?? 6) * 8);
  const srcW = proposal.source.width;
  const srcH = proposal.source.height;
  const left = Math.max(0, Math.floor(region.point[0] - pad));
  const top = Math.max(0, Math.floor(region.point[1] - pad));
  const right = Math.min(srcW, Math.ceil(region.point[0] + pad));
  const bottom = Math.min(srcH, Math.ceil(region.point[1] + pad));
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);
  const scale = Math.min(640 / width, 360 / height, 4);
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));
  regionCanvas.width = outW;
  regionCanvas.height = outH;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(proposalSourceImage, left, top, width, height, 0, 0, outW, outH);

  const paths = (proposal.paths ?? []).filter((p) => region.pathIds.includes(p.id));
  paths.forEach((path, index) => {
    const points = path.points ?? [];
    if (points.length < 2) return;
    ctx.strokeStyle = '#6C3BFF';
    ctx.lineWidth = Math.max(2, scale);
    ctx.beginPath();
    points.forEach((pt, i) => {
      const x = (pt[0] - left) * scale;
      const y = (pt[1] - top) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    const start = points[0];
    const next = points[1];
    const sx = (start[0] - left) * scale;
    const sy = (start[1] - top) * scale;
    const nx = (next[0] - left) * scale;
    const ny = (next[1] - top) * scale;
    const angle = Math.atan2(ny - sy, nx - sx);
    ctx.fillStyle = '#141820';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(4, scale * 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(angle) * 14, sy + Math.sin(angle) * 14);
    ctx.lineTo(
      sx + Math.cos(angle + 2.5) * 8,
      sy + Math.sin(angle + 2.5) * 8,
    );
    ctx.closePath();
    ctx.fill();

    ctx.font = `${Math.max(12, Math.round(scale * 4))}px "Helvetica Neue", Arial, sans-serif`;
    ctx.fillStyle = '#141820';
    ctx.fillText(String(index + 1), sx + 6, sy - 6);
  });

  ctx.strokeStyle = '#141820';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(
    (region.point[0] - left) * scale,
    (region.point[1] - top) * scale,
    Math.max(6, (region.radius ?? 6) * scale),
    0,
    Math.PI * 2,
  );
  ctx.stroke();
}

/**
 * @param {string} proposalId
 */
async function loadProposalSource(proposalId) {
  const response = await projectFetch(`/api/proposals/${encodeURIComponent(proposalId)}/source`, {
    headers: { Accept: 'image/png' },
  });
  if (!response.ok) throw new Error('Could not load the proposal source image.');
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = () => resolve(undefined);
    image.onerror = () => reject(new Error('Could not decode the proposal source image.'));
    image.src = url;
  });
  proposalSourceImage = image;
}

/**
 * @param {string} proposalId
 */
async function loadProposal(proposalId) {
  timingGeneration += 1;
  stopPlayback();
  currentProjectId = null;
  clearSceneTiming();
  setSiteHeaderVisible(false);
  homeView?.setAttribute('hidden', '');
  projectView?.setAttribute('hidden', '');
  proposalView?.removeAttribute('hidden');
  if (proposalError) {
    proposalError.hidden = true;
    proposalError.textContent = '';
  }
  if (reviewStatus) reviewStatus.textContent = '';

  const { response, body } = await api(`/api/proposals/${encodeURIComponent(proposalId)}`);
  if (!response.ok) {
    currentProposalId = null;
    currentProposalView = null;
    if (proposalName) proposalName.textContent = 'Path proposal';
    if (proposalProgress) proposalProgress.textContent = '';
    if (proposalReview) proposalReview.hidden = true;
    if (proposalEmpty) proposalEmpty.hidden = false;
    if (proposalError) {
      proposalError.hidden = false;
      proposalError.textContent = body.errors?.[0]?.message ?? 'Proposal not found.';
    }
    return;
  }

  currentProposalId = proposalId;
  await loadProposalSource(proposalId);
  applyProposalView(body.view);
}

/**
 * @param {'reverse' | 'move-earlier' | 'move-later'} action
 * @param {string} pathId
 */
async function runPathAction(action, pathId) {
  if (currentProposalId === null) return;
  const { response, body } = await api(`/api/proposals/${encodeURIComponent(currentProposalId)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pathId }),
  });
  if (!response.ok) {
    if (reviewStatus) {
      reviewStatus.textContent = body.errors?.[0]?.message ?? 'Could not update the path.';
    }
    return;
  }
  applyProposalView(body.view);
  if (reviewStatus) {
    const reopened = Array.isArray(body.reopenedRegions) && body.reopenedRegions.length > 0
      ? ` Reopened ${body.reopenedRegions.join(', ')}.`
      : '';
    reviewStatus.textContent = `${action} applied to ${pathId}.${reopened}`;
  }
}

async function resolveSelectedRegion() {
  if (currentProposalId === null || selectedRegionId === null) return;
  const note = regionNote?.value ?? '';
  const { response, body } = await api(`/api/proposals/${encodeURIComponent(currentProposalId)}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ regionId: selectedRegionId, note }),
  });
  if (!response.ok) {
    if (reviewStatus) {
      reviewStatus.textContent = body.errors?.[0]?.message ?? 'Could not resolve the region.';
    }
    return;
  }
  applyProposalView(body.view);
  if (reviewStatus) reviewStatus.textContent = `Resolved ${selectedRegionId}.`;
}

async function approveCurrentProposal() {
  if (currentProposalId === null) return;
  const { response, body } = await api(`/api/proposals/${encodeURIComponent(currentProposalId)}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!response.ok) {
    if (reviewStatus) {
      reviewStatus.textContent = body.errors?.[0]?.message ?? 'Could not approve the proposal.';
    }
    return;
  }
  applyProposalView(body.view);
  if (reviewStatus) {
    reviewStatus.textContent = `Approved plan written (${body.plan?.pathCount ?? 0} paths).`;
  }
}

function shiftSelectedRegion(delta) {
  const regions = currentProposalView?.proposal?.regions ?? [];
  if (regions.length === 0) return;
  const index = Math.max(0, regions.findIndex((r) => r.id === selectedRegionId));
  const next = regions[(index + delta + regions.length) % regions.length];
  selectedRegionId = next.id;
  renderRegionList(regions);
  renderSelectedRegion();
}

async function route() {
  const proposalId = routeProposalId();
  if (proposalId) {
    await loadProposal(proposalId);
    return;
  }
  const id = routeProjectId();
  if (!id) {
    await loadHome();
    return;
  }
  applyEditorMode(document, window.location.search);
  selectedComposeSceneId = parseComposeScene(window.location.search);
  syncModeTabHrefs(id);
  if (currentProjectId === id && projectView && !projectView.hasAttribute('hidden')) {
    applyComposeScenes(selectedComposeSceneId);
    if (parseEditorMode(window.location.search) === 'compose') {
      void showComposeCuePreview(selectedComposeSceneId);
    }
    return;
  }
  await loadProject(id);
}

animateNarrationWavInput?.addEventListener('change', () => {
  const file = animateNarrationWavInput.files?.[0];
  if (!file) return;
  void onNarrationWavChosen(file);
});

animateNarrationWordsInput?.addEventListener('change', () => {
  const file = animateNarrationWordsInput.files?.[0];
  if (!file) return;
  void onNarrationWordsChosen(file);
});

animateMusicInput?.addEventListener('change', () => {
  const file = animateMusicInput.files?.[0];
  if (file) void onMusicChosen(file);
});

btnStepBack.addEventListener('click', () => {
  stopPlayback();
  void showFrame(currentFrame - 1);
});

btnStepForward.addEventListener('click', () => {
  stopPlayback();
  void showFrame(currentFrame + 1);
});

function togglePlayback() {
  if (currentProjectId === null || durationFrames < 1) return;
  if (playback.playing) playback.pause();
  else playback.play(currentFrame, durationFrames, previewTracks());
}

btnPlay.addEventListener('click', togglePlayback);

window.addEventListener('keydown', (event) => {
  if (currentProjectId === null || parseEditorMode(window.location.search) !== 'animate'
    || !isPlaybackShortcut(event)) return;
  event.preventDefault();
  if (!event.repeat) togglePlayback();
});

scrub.addEventListener('input', () => {
  stopPlayback();
  void showFrame(Number(scrub.value));
});

btnExportCancel.addEventListener('click', () => {
  if (!exportBusy || !exportAbort) return;
  btnExportCancel.disabled = true;
  if (exportStatus) exportStatus.textContent = 'Cancelling…';
  exportAbort.abort();
});

btnExport.addEventListener('click', async () => {
  if (currentProjectId === null || exportBusy) return;
  const projectId = currentProjectId;
  const controller = new AbortController();
  exportAbort = controller;
  setExportBusy(true);
  setExportProgress(0, 'Preparing… freezing snapshot.');
  if (exportResult) {
    renderExportQueueResult(document, exportResult, { ok: false, cancelled: true });
  }
  try {
    const result = await streamExport(projectId, controller.signal, (progress) => {
      const percent = typeof progress.percent === 'number' ? progress.percent : 0;
      if (progress.phase === 'freeze') {
        setExportProgress(percent, 'Preparing… freezing snapshot.');
        return;
      }
      const frame = typeof progress.frame === 'number' ? progress.frame : null;
      const frameCount = typeof progress.frameCount === 'number' ? progress.frameCount : null;
      const detail = frame !== null && frameCount !== null
        ? formatExportProgress(frame, frameCount)
        : 'Encoding MP4…';
      setExportProgress(percent, detail);
    });

    if (!result.ok) {
      clearExportProgress();
      const cancelled = Boolean(result.cancelled || controller.signal.aborted);
      if (exportResult) {
        renderExportQueueResult(document, exportResult, { ok: false, cancelled });
      }
      if (cancelled) {
        if (exportStatus) exportStatus.textContent = 'Export cancelled.';
        return;
      }
      const error = result.errors[0];
      if (exportStatus) {
        exportStatus.textContent = error
          ? `${error.code ? `${error.code}: ` : ''}${error.message ?? 'Export failed.'}`
          : 'Export failed.';
      }
      return;
    }

    setExportProgress(100, 'Export finished.');
    const artifact = /** @type {{
      path: string,
      durationSec: number,
      frameCount: number,
      fileSize: number,
      folder: string,
      folderUrl: string,
    }} */ (result.artifact);
    if (exportResult) {
      renderExportQueueResult(document, exportResult, { ok: true, artifact }, {
        onOpenFolder(folder) {
          void api('/api/reveal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: folder }),
          });
        },
      });
    }
    await loadProject(projectId, { keepExport: true });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      clearExportProgress();
      if (exportResult) {
        renderExportQueueResult(document, exportResult, { ok: false, cancelled: true });
      }
      if (exportStatus) exportStatus.textContent = 'Export cancelled.';
      return;
    }
    clearExportProgress();
    if (exportResult) {
      renderExportQueueResult(document, exportResult, { ok: false });
    }
    if (exportStatus) {
      exportStatus.textContent = error instanceof Error ? error.message : 'Export failed.';
    }
  } finally {
    setExportBusy(false);
  }
});

btnRegionPrev?.addEventListener('click', () => {
  shiftSelectedRegion(-1);
});

btnRegionNext?.addEventListener('click', () => {
  shiftSelectedRegion(1);
});

btnResolveRegion?.addEventListener('click', () => {
  void resolveSelectedRegion();
});

btnApproveProposal?.addEventListener('click', () => {
  void approveCurrentProposal();
});

window.addEventListener('keydown', (event) => {
  if (currentProposalId === null || proposalView?.hasAttribute('hidden')) return;
  const target = /** @type {HTMLElement | null} */ (event.target);
  if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    shiftSelectedRegion(-1);
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    shiftSelectedRegion(1);
  }
});

modeNav?.addEventListener('click', (event) => {
  const origin = event.target instanceof Element ? event.target : null;
  const tab = origin?.closest('[data-editor-mode]');
  if (!(tab instanceof HTMLAnchorElement)) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  selectEditorMode(tab.getAttribute('data-editor-mode') ?? '');
});

window.addEventListener('popstate', () => {
  void route();
});

bindLaterRail(document, window.location);
bindComposeLaterTabs(document, window.location);
bindComposeDockTabs(document, () => {
  applyComposeUploads();
});
composeUploadsChoose?.addEventListener('click', () => {
  if (composeUploadBusy || currentProjectId === null || !composeUploadsPsdInput) return;
  composeUploadsPsdInput.click();
});
composeUploadsPsdInput?.addEventListener('change', () => {
  const file = composeUploadsPsdInput.files?.[0] ?? null;
  composeUploadsPsdInput.value = '';
  if (!file) return;
  void onComposePsdUpload(file);
});
composeUploadsCancel?.addEventListener('click', () => {
  if (!composeUploadBusy || !composeUploadAbort) return;
  composeUploadsCancel.setAttribute('disabled', 'true');
  setComposeUploadProgress(true, 'Cancelling upload…', composeUploadsProgressBar?.value
    ? Number(composeUploadsProgressBar.value) / 100
    : 0);
  composeUploadAbort.abort();
});
if (composePreviewFrame) {
  composeCanvasPointer = bindComposeCanvasPointer(composePreviewFrame, {
    get project() {
      return currentProjectSummary;
    },
    get sceneId() {
      return selectedComposeSceneId;
    },
    getSelectedLayerId() {
      return selectedComposeLayerId;
    },
    overlay: composeSelectionOverlay,
    pointerTarget: composePreviewStage ?? composePreviewFrame,
    host: document,
    saveInFlight() {
      return composeLayerSaveInFlight;
    },
    onSelect(layerId) {
      selectComposeLayer(layerId);
    },
    onTranslate(layerId, offsetX, offsetY) {
      void onComposeLayerWrite('layer-translate', {
        sceneId: selectedComposeSceneId,
        layerId,
        offsetX,
        offsetY,
      });
    },
    onScaleRotate(layerId, scaleX, scaleY, rotationDeg) {
      void onComposeLayerWrite('layer-scale-rotate', {
        sceneId: selectedComposeSceneId,
        layerId,
        scaleX,
        scaleY,
        rotationDeg,
      });
    },
  });
}
bindComposeKeyboardShortcuts(document, window, {
  isActive() {
    return currentProjectId !== null
      && !!projectView
      && !projectView.hasAttribute('hidden')
      && parseEditorMode(window.location.search) === 'compose';
  },
  getProject() {
    return currentProjectSummary;
  },
  getSceneId() {
    return selectedComposeSceneId;
  },
  getLayerId() {
    return selectedComposeLayerId;
  },
  saveInFlight() {
    return composeLayerSaveInFlight;
  },
  onNudgeTranslate(layerId, offsetX, offsetY) {
    void onComposeLayerWrite('layer-translate', {
      sceneId: selectedComposeSceneId,
      layerId,
      offsetX,
      offsetY,
    });
  },
  onRestack(layerIds) {
    void onComposeLayerWrite('stack-order', {
      sceneId: selectedComposeSceneId,
      layerIds,
    });
  },
  onSelectScene(sceneId) {
    selectComposeScene(sceneId);
  },
  onClearSelection() {
    clearComposeLayerSelection();
  },
  onLockedMessage(message) {
    setComposeLayerStatus(composeLayerStatus, message);
  },
});
btnComposeSceneAdd?.addEventListener('click', () => {
  if (composeTraceBusy) return;
  void onComposeSceneWrite('scene-add', {});
});
btnComposeSceneTrace?.addEventListener('click', () => {
  void onComposeSceneTrace();
});
btnComposeTraceCancel?.addEventListener('click', () => {
  if (!composeTraceBusy || !composeTraceAbort) return;
  btnComposeTraceCancel.disabled = true;
  setComposeTraceProgress(
    true,
    'Cancelling…',
    composeTraceProgressBar ? Number(composeTraceProgressBar.value) / 100 : 0,
  );
  composeTraceAbort.abort();
});
bindNewProject(document, {
  async createProject(body) {
    const { response, body: data } = await api('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      return {
        ok: false,
        message: data.errors?.[0]?.message ?? 'Could not create the project.',
      };
    }
    const project = data.project;
    return {
      ok: true,
      folderId: project?.folderId,
      sceneId: project?.scenes?.[0]?.id ?? null,
    };
  },
  navigateToCompose(folderId, sceneId) {
    const next = newProjectComposeHref(folderId, sceneId);
    history.pushState({ editorMode: 'compose', composeScene: sceneId }, '', next);
    void route();
  },
});
if (outputMatrixBody) renderOutputMatrix(document, outputMatrixBody, btnExport);

historyControls = bindHistoryControls(document, window, {
  fetchImpl: projectFetch,
  async beforeStep() {
    historyNoticeTargetId = document.activeElement?.closest('.selected-item-field')?.id || timingReceipt.savedTargetId();
    timingReceipt.clear();
    setAnimateTimeToNarrationStatus(animateTimeToNarrationStatus, '');
    historyStepPending = true;
    selectedItemRoot?.setAttribute('aria-busy', 'true');
    const hadPending = timelineDragQueue.pending() || panelSaveQueue.pending() || timingWriteBarrier.isActive(timingGeneration);
    await Promise.all([timelineDragQueue.settled(), panelSaveQueue.settled(), timingWriteBarrier.settled(timingGeneration)]);
    if (hadPending && currentProjectId !== null) await historyControls?.load(currentProjectId);
  },
  afterStep() { historyStepPending = false; selectedItemRoot?.setAttribute('aria-busy', 'false'); },
  canRequest: (direction) => direction === 'undo' && (timelineDragQueue.pending() || panelSaveQueue.pending() || timingWriteBarrier.isActive(timingGeneration)),
  isActive() {
    return currentProjectId !== null && !!projectView && !projectView.hasAttribute('hidden');
  },
  onApplied(result) {
    if (!result.project) return undefined;
    return applyHistoryProject(result.project);
  },
  showApplied(message) {
    const target = historyNoticeTargetId && document.getElementById(historyNoticeTargetId);
    if (!target || target.closest('[hidden]')) return false;
    timingReceipt.showNotice(target, message);
    return true;
  },
  clearApplied() { timingReceipt.clearNotice(); },
  onReload() {
    if (currentProjectId !== null) void loadProject(currentProjectId);
  },
});

void route();
