// Music controls for Animate (decision 0103).
/** @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl */
export async function postAnimateMusic(fetchImpl, projectId, file) {
  try {
    const response = await fetchImpl(`/api/projects/${encodeURIComponent(projectId)}/music`, {
      method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': file.name }, body: file,
    });
    const body = await response.json();
    return response.ok && body?.ok ? { ok: true, project: body.project } : { ok: false, message: body?.errors?.[0]?.message ?? 'The music track was refused.' };
  } catch (error) { return { ok: false, message: error instanceof Error ? error.message : 'The music track was refused.' }; }
}

/** @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl */
export async function postAnimateMusicLevel(fetchImpl, projectId, gainDb) {
  try {
    const response = await fetchImpl(`/api/projects/${encodeURIComponent(projectId)}/music/level`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gainDb }),
    });
    const body = await response.json();
    return response.ok && body?.ok ? { ok: true, project: body.project } : { ok: false, message: body?.errors?.[0]?.message ?? 'The music level was refused.' };
  } catch (error) { return { ok: false, message: error instanceof Error ? error.message : 'The music level was refused.' }; }
}

/** @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl */
export async function deleteAnimateMusic(fetchImpl, projectId) {
  try {
    const response = await fetchImpl(`/api/projects/${encodeURIComponent(projectId)}/music`, { method: 'DELETE' });
    const body = await response.json();
    return response.ok && body?.ok ? { ok: true, project: body.project } : { ok: false, message: body?.errors?.[0]?.message ?? 'The music track could not be removed.' };
  } catch (error) { return { ok: false, message: error instanceof Error ? error.message : 'The music track could not be removed.' }; }
}

/** @param {Document} doc @param {HTMLElement} root @param {Record<string, any> | null} project
 * @param {{busy?:boolean,onPick?:()=>void,onRemove?:()=>void,onGain?:(value:number)=>void}} [handlers] */
export function renderAnimateMusic(doc, root, project, handlers = {}) {
  const music = project?.music?.status === 'present' ? project.music : null;
  const busy = handlers.busy === true;
  const actions = doc.createElement('div');
  actions.className = 'animate-narration-actions';
  const pick = doc.createElement('button');
  pick.type = 'button'; pick.className = 'animate-narration-action'; pick.textContent = music ? 'Replace music' : 'Add music';
  pick.disabled = busy; pick.addEventListener('click', () => handlers.onPick?.()); actions.append(pick);
  if (music) {
    const remove = doc.createElement('button');
    remove.type = 'button'; remove.className = 'animate-narration-action'; remove.textContent = 'Remove music';
    remove.disabled = busy; remove.addEventListener('click', () => handlers.onRemove?.()); actions.append(remove);
    const name = doc.createElement('p'); name.className = 'type-caption'; name.textContent = music.file.split('/').pop() ?? 'Music track'; root.append(actions, name);
    const label = doc.createElement('label'); label.className = 'frame-field';
    const text = doc.createElement('span'); text.className = 'type-body'; text.textContent = `Level: ${music.gainDb} dB`;
    const range = doc.createElement('input'); range.type = 'range'; range.min = '-40'; range.max = '0'; range.step = '1'; range.value = String(music.gainDb); range.disabled = busy; range.setAttribute('aria-label', 'Music level, decibels');
    range.addEventListener('input', () => { text.textContent = `Level: ${range.value} dB`; });
    range.addEventListener('change', () => handlers.onGain?.(Number(range.value)));
    label.append(text, range); root.append(label);
  } else root.append(actions);
}
