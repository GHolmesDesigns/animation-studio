// Local studio page client. No CDN, no remote assets.

/** @type {string | null} */
let currentProjectId = null;
/** @type {number} */
let durationFrames = 0;
/** @type {number} */
let currentFrame = 0;
/** @type {number | null} */
let playTimer = null;
/** @type {boolean} */
let exportBusy = false;
/** @type {AbortController | null} */
let exportAbort = null;
/** @type {AbortController | null} */
let previewAbort = null;
/** @type {string | null} */
let previewObjectUrl = null;
/** @type {number} */
let previewToken = 0;

const homeView = document.getElementById('view-home');
const projectView = document.getElementById('view-project');
const homeMessage = document.getElementById('home-message');
const projectList = document.getElementById('project-list');
const projectName = document.getElementById('project-name');
const projectMeta = document.getElementById('project-meta');
const projectError = document.getElementById('project-error');
const previewFrame = /** @type {HTMLImageElement} */ (document.getElementById('preview-frame'));
const scrub = /** @type {HTMLInputElement} */ (document.getElementById('scrub'));
const frameReadout = document.getElementById('frame-readout');
const exportStatus = document.getElementById('export-status');
const exportResult = document.getElementById('export-result');
const exportProgress = document.getElementById('export-progress');
const exportProgressBar = /** @type {HTMLProgressElement | null} */ (
  document.getElementById('export-progress-bar')
);
const exportProgressLabel = document.getElementById('export-progress-label');
const btnPlay = /** @type {HTMLButtonElement} */ (document.getElementById('btn-play'));
const btnPause = /** @type {HTMLButtonElement} */ (document.getElementById('btn-pause'));
const btnStepBack = /** @type {HTMLButtonElement} */ (document.getElementById('btn-step-back'));
const btnStepForward = /** @type {HTMLButtonElement} */ (document.getElementById('btn-step-forward'));
const btnExport = /** @type {HTMLButtonElement} */ (document.getElementById('btn-export'));
const btnExportCancel = /** @type {HTMLButtonElement} */ (document.getElementById('btn-export-cancel'));

/**
 * @param {string} path
 * @param {RequestInit} [init]
 */
async function api(path, init) {
  const response = await fetch(path, {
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
  const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/export`, {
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

function stopPlayback() {
  if (playTimer !== null) {
    clearInterval(playTimer);
    playTimer = null;
  }
}

/**
 * One in-flight preview at a time so scrub/play does not pile up abandoned
 * responses on the local server (decision 0015).
 * @param {number} frame
 */
async function showFrame(frame) {
  if (currentProjectId === null || durationFrames < 1) return;
  const clamped = Math.max(0, Math.min(durationFrames - 1, frame));
  currentFrame = clamped;
  scrub.value = String(clamped);
  if (frameReadout) frameReadout.textContent = `Frame ${clamped} of ${durationFrames - 1}`;

  if (previewAbort) previewAbort.abort();
  const controller = new AbortController();
  previewAbort = controller;
  const token = ++previewToken;
  const url = `/api/projects/${encodeURIComponent(currentProjectId)}/preview?frame=${clamped}&format=png`;
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'image/png' } });
    if (!response.ok) return;
    const blob = await response.blob();
    if (token !== previewToken) return;
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = URL.createObjectURL(blob);
    previewFrame.src = previewObjectUrl;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
  }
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

async function loadHome() {
  stopPlayback();
  currentProjectId = null;
  homeView?.removeAttribute('hidden');
  projectView?.setAttribute('hidden', '');
  if (homeMessage) {
    homeMessage.hidden = true;
    homeMessage.textContent = '';
  }
  if (projectList) projectList.replaceChildren();

  const { response, body } = await api('/api/projects');
  if (!response.ok) {
    if (homeMessage) {
      homeMessage.hidden = false;
      homeMessage.textContent = body.errors?.[0]?.message ?? 'Could not list projects.';
    }
    return;
  }

  if (body.message) {
    if (homeMessage) {
      homeMessage.hidden = false;
      homeMessage.textContent = body.message;
    }
  }

  for (const project of body.projects ?? []) {
    const li = document.createElement('li');
    if (project.error) {
      li.className = 'error type-body';
      li.textContent = `${project.folderId}: ${project.error.message}`;
    } else {
      const link = document.createElement('a');
      link.href = `/projects/${encodeURIComponent(project.folderId)}`;
      link.className = 'type-body';
      link.textContent = project.name ?? project.folderId;
      li.append(link);
    }
    projectList?.append(li);
  }
}

/**
 * @param {string} projectId
 * @param {{ keepExport?: boolean }} [options]
 */
async function loadProject(projectId, options = {}) {
  stopPlayback();
  homeView?.setAttribute('hidden', '');
  projectView?.removeAttribute('hidden');
  if (projectError) {
    projectError.hidden = true;
    projectError.textContent = '';
  }
  if (!options.keepExport) {
    if (exportStatus) exportStatus.textContent = '';
    clearExportProgress();
    if (exportResult) {
      exportResult.hidden = true;
      exportResult.replaceChildren();
    }
  }

  const { response, body } = await api(`/api/projects/${encodeURIComponent(projectId)}`);
  if (!response.ok) {
    if (projectName) projectName.textContent = 'Project';
    fillMeta({});
    if (projectError) {
      projectError.hidden = false;
      projectError.textContent = body.errors?.[0]?.message ?? 'Project not found.';
    }
    currentProjectId = null;
    durationFrames = 0;
    btnExport.disabled = true;
    return;
  }

  const project = body.project;
  currentProjectId = project.folderId;
  durationFrames = project.durationFrames;
  if (projectName) projectName.textContent = project.name;
  const narration = project.narration?.status === 'present'
    ? `Present (${project.narration.durationTicks} ticks)`
    : 'Missing';
  const freeze = project.freeze?.snapshots?.length
    ? project.freeze.snapshots.join(', ')
    : 'None';
  fillMeta({
    Scenes: String(project.sceneCount),
    Duration: `${project.durationFrames} frames (${project.durationTicks} ticks)`,
    Narration: narration,
    Freeze: freeze,
  });

  scrub.min = '0';
  scrub.max = String(Math.max(0, durationFrames - 1));
  if (!options.keepExport) {
    scrub.value = '0';
    btnExport.disabled = false;
    await showFrame(0);
  } else {
    btnExport.disabled = false;
    await showFrame(currentFrame);
  }
}

async function route() {
  const id = routeProjectId();
  if (id) await loadProject(id);
  else await loadHome();
}

btnStepBack.addEventListener('click', () => {
  stopPlayback();
  void showFrame(currentFrame - 1);
});

btnStepForward.addEventListener('click', () => {
  stopPlayback();
  void showFrame(currentFrame + 1);
});

btnPause.addEventListener('click', () => {
  stopPlayback();
});

btnPlay.addEventListener('click', () => {
  if (currentProjectId === null || durationFrames < 1) return;
  stopPlayback();
  if (currentFrame >= durationFrames - 1) {
    currentFrame = 0;
  }
  /** @type {boolean} */
  let advancing = false;
  playTimer = window.setInterval(() => {
    if (advancing) return;
    if (currentFrame >= durationFrames - 1) {
      stopPlayback();
      return;
    }
    advancing = true;
    void showFrame(currentFrame + 1).finally(() => {
      advancing = false;
    });
  }, 1000 / 30);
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
    exportResult.hidden = true;
    exportResult.replaceChildren();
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
        ? `Encoding frame ${Math.min(frame + 1, frameCount)} of ${frameCount}…`
        : 'Encoding MP4…';
      setExportProgress(percent, detail);
    });

    if (!result.ok) {
      if (result.cancelled || controller.signal.aborted) {
        clearExportProgress();
        if (exportStatus) exportStatus.textContent = 'Export cancelled.';
        return;
      }
      clearExportProgress();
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
      exportResult.hidden = false;
      const lines = [
        `Output: ${artifact.path}`,
        `Duration: ${artifact.durationSec.toFixed(3)} s`,
        `Frames: ${artifact.frameCount}`,
        `File size: ${artifact.fileSize} bytes`,
      ];
      for (const line of lines) {
        const p = document.createElement('p');
        p.textContent = line;
        exportResult.append(p);
      }
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'control';
      open.textContent = 'Open folder';
      open.addEventListener('click', async () => {
        await api('/api/reveal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: artifact.folder }),
        });
      });
      const fileLink = document.createElement('a');
      fileLink.href = artifact.folderUrl;
      fileLink.textContent = 'Folder link';
      fileLink.className = 'type-label';
      const linkWrap = document.createElement('p');
      linkWrap.append(open, document.createTextNode(' '), fileLink);
      exportResult.append(linkWrap);
    }
    await loadProject(projectId, { keepExport: true });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      clearExportProgress();
      if (exportStatus) exportStatus.textContent = 'Export cancelled.';
      return;
    }
    clearExportProgress();
    if (exportStatus) {
      exportStatus.textContent = error instanceof Error ? error.message : 'Export failed.';
    }
  } finally {
    setExportBusy(false);
  }
});

window.addEventListener('popstate', () => {
  void route();
});

void route();
