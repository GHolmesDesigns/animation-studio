// @ts-check
// Explain an out-of-order or overlapping scene sequence and offer an explicit edit.

/** @param {Document} doc @param {HTMLElement} host
 * @param {{ message: string } | null | undefined} issue @param {() => void} onPlace */
export function renderSceneSequenceNotice(doc, host, issue, onPlace) {
  host.replaceChildren();
  host.hidden = !issue;
  if (!issue) return;
  const text = doc.createElement('p');
  text.className = 'type-body notice';
  text.textContent = issue.message;
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'Place scenes one after another';
  button.addEventListener('click', onPlace);
  host.append(text, button);
}

/** @param {typeof fetch} fetchImpl @param {string} projectId */
export async function postScenePlacement(fetchImpl, projectId) {
  try {
    const response = await fetchImpl('/api/projects/' + encodeURIComponent(projectId) + '/scenes/scene-place', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok || !payload.project) {
      return { ok: false, message: payload.errors?.[0]?.message ?? 'Could not place scenes.' };
    }
    return { ok: true, project: payload.project, ...(typeof payload.notice === 'string' ? { notice: payload.notice } : {}) };
  } catch {
    return { ok: false, message: 'Could not place scenes. Try again.' };
  }
}
