// @ts-check
// Window layout preferences are local to the browser and never edit a project.
export const TIMELINE_SHARE_KEY = 'studio.timelineShare';
export const DEFAULT_TIMELINE_SHARE = 36;

/** @param {unknown} value */
export function timelineShare(value) {
  const number = Number(value);
  return value !== null && value !== '' && Number.isFinite(number)
    ? Math.max(20, Math.min(70, Math.round(number))) : DEFAULT_TIMELINE_SHARE;
}

/** @param {string} state @param {string} [reason] */
export function saveStateText(state, reason = '') {
  if (state === 'saving') return 'Saving';
  if (state === 'error') return reason ? `Not saved: ${reason}` : 'Not saved';
  return 'Saved';
}

/** Project edits are the only requests that affect the save indicator.
 * @param {string} path @param {RequestInit} [init]
 */
export function isProjectWrite(path, init) {
  return /^(POST|PUT|PATCH|DELETE)$/i.test(init?.method ?? 'GET')
    && /^\/api\/projects\/[^/]+\/(timing|scenes|layers|narration|music|time-to-narration|history)(?:\/|$)/.test(path);
}

/**
 * Read the terminal result without delaying the caller's progress stream.
 * @param {Response} response
 * @returns {Promise<string>} An empty string denotes success.
 */
async function projectWriteFailure(response) {
  if (!response.ok) {
    try {
      const reason = (await response.clone().json())?.errors?.[0]?.message;
      if (typeof reason === 'string' && reason) return reason;
    } catch { /* no JSON */ }
    return 'The project change was refused.';
  }
  if (!(response.headers.get('content-type') ?? '').includes('application/x-ndjson')) return '';
  try {
    const text = await response.clone().text();
    const events = text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
    const error = events.find((event) => event.type === 'error' || (event.type === 'done' && event.ok !== true));
    if (error) return error.errors?.[0]?.message || error.message || 'The project change was refused.';
    return events.some((event) => event.type === 'done' && event.ok === true)
      ? '' : 'The project change did not finish.';
  } catch {
    return 'The project change did not finish.';
  }
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {(state: string, reason?: string) => void} onState
 */
export function createProjectFetch(fetchImpl, onState) {
  let pending = 0;
  let failure = '';
  function finish(reason) {
    if (reason) failure = reason;
    else failure = '';
    pending -= 1;
    if (pending === 0) onState(failure ? 'error' : 'saved', failure);
  }
  /** @type {typeof fetch} */
  const tracked = async (input, init) => {
    if (typeof input !== 'string' || !isProjectWrite(input, init)) return fetchImpl(input, init);
    pending += 1;
    onState('saving');
    try {
      const response = await fetchImpl(input, init);
      if ((response.headers.get('content-type') ?? '').includes('application/x-ndjson') && response.ok) {
        void projectWriteFailure(response).then(finish, () => finish('The project change did not finish.'));
      } else {
        finish(await projectWriteFailure(response));
      }
      return response;
    } catch (error) {
      finish(error instanceof Error ? error.message : 'Could not save the project.');
      throw error;
    }
  };
  return tracked;
}

/** @param {Document} doc @param {Window} host */
export function bindEditorLayout(doc, host) {
  const panel = doc.getElementById('mode-panel-animate');
  const divider = doc.getElementById('timeline-divider');
  const toggle = doc.getElementById('animate-controls-toggle');
  const controls = doc.getElementById('animate-controls-content');
  if (!panel || !divider || !toggle) return;
  let share = DEFAULT_TIMELINE_SHARE;
  try { share = timelineShare(host.localStorage.getItem(TIMELINE_SHARE_KEY)); } catch { /* storage unavailable */ }
  function paint() {
    panel?.style.setProperty('--timeline-share', `${share}%`);
    divider?.setAttribute('aria-valuenow', String(share));
    divider?.setAttribute('aria-valuetext', `Timeline ${share}%`);
  }
  function persist() {
    try { host.localStorage.setItem(TIMELINE_SHARE_KEY, String(share)); } catch { /* storage unavailable */ }
  }
  paint();
  // Remember controls that disappear at a breakpoint even if the browser
  // moves focus to the body before it dispatches the resize event.
  /** @type {HTMLElement | null} */
  let responsiveFocus = null;
  doc.addEventListener?.('focusin', (event) => {
    if (event.target === doc.body) return;
    const target = /** @type {HTMLElement | null} */ (event.target);
    responsiveFocus = target && (target === divider || target === toggle || controls?.contains(target)) ? target : null;
  });
  host.addEventListener?.('resize', () => {
    host.requestAnimationFrame(() => {
      const active = doc.activeElement;
      if (responsiveFocus && !responsiveFocus.getClientRects().length
        && (active === responsiveFocus || active === doc.body)) {
        const target = responsiveFocus === divider ? doc.getElementById('timeline-heading')
          : responsiveFocus === toggle ? doc.getElementById('selected-item-heading')
          : controls && !controls.getClientRects().length && toggle?.getClientRects().length ? toggle : null;
        if (target) {
          responsiveFocus = null;
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          return;
        }
      }
      if (active && panel.contains(active) && active.matches(':focus-visible')) {
        active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  });
  let pointerId = null;
  divider.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pointerId = event.pointerId;
    divider.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  divider.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointerId) return;
    const rect = panel.getBoundingClientRect();
    if (rect.height > 0) {
      share = timelineShare((rect.bottom - event.clientY) / rect.height * 100);
      paint();
    }
  });
  const finish = () => { if (pointerId !== null) { pointerId = null; persist(); } };
  divider.addEventListener('pointerup', finish);
  divider.addEventListener('pointercancel', finish);
  divider.addEventListener('lostpointercapture', finish);
  divider.addEventListener('keydown', (event) => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    share = timelineShare(event.key === 'Home' ? 20 : event.key === 'End' ? 70
      : share + (event.key === 'ArrowUp' ? 2 : -2));
    paint(); persist();
  });
  toggle.addEventListener('click', () => {
    const collapsed = panel.dataset.controlsCollapsed !== 'true';
    panel.dataset.controlsCollapsed = String(collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    const label = doc.getElementById('animate-controls-label') ?? toggle;
    label.textContent = collapsed ? 'Expand controls' : 'Collapse controls';
  });
}
