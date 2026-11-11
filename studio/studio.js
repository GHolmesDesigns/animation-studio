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
const btnPlay = /** @type {HTMLButtonElement} */ (document.getElementById('btn-play'));
const btnPause = /** @type {HTMLButtonElement} */ (document.getElementById('btn-pause'));
const btnStepBack = /** @type {HTMLButtonElement} */ (document.getElementById('btn-step-back'));
const btnStepForward = /** @type {HTMLButtonElement} */ (document.getElementById('btn-step-forward'));
const btnExport = /** @type {HTMLButtonElement} */ (document.getElementById('btn-export'));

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

btnExport.addEventListener('click', async () => {
  if (currentProjectId === null || exportBusy) return;
  exportBusy = true;
  btnExport.disabled = true;
  if (exportStatus) exportStatus.textContent = 'Working… freezing snapshot and encoding MP4.';
  if (exportResult) {
    exportResult.hidden = true;
    exportResult.replaceChildren();
  }
  try {
    const { response, body } = await api(`/api/projects/${encodeURIComponent(currentProjectId)}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!response.ok) {
      const error = body.errors?.[0];
      if (exportStatus) {
        exportStatus.textContent = error
          ? `${error.code}: ${error.message}`
          : 'Export failed.';
      }
      return;
    }
    if (exportStatus) exportStatus.textContent = 'Export finished.';
    const artifact = body.artifact;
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
    // Refresh freeze state without clearing the export result.
    await loadProject(currentProjectId, { keepExport: true });
  } catch (error) {
    if (exportStatus) {
      exportStatus.textContent = error instanceof Error ? error.message : 'Export failed.';
    }
  } finally {
    exportBusy = false;
    btnExport.disabled = currentProjectId === null;
  }
});

window.addEventListener('popstate', () => {
  void route();
});

void route();
