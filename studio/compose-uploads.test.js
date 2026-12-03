import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPOSE_LATER_TAB_IDS } from './compose-layers.js';
import {
  activateComposeDockTab,
  bindComposeDockTabs,
  composeGroupSummaryLabel,
  composeImportDisabledReason,
  composePsdSessionFromUpload,
  composeSceneIsEmpty,
  composeUploadProgressLabel,
  postComposePsdImport,
  renderComposeUploadGroups,
  setComposeUploadStatus,
  uploadComposePsd,
} from './compose-uploads.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @returns {any}
 */
function composeDocument() {
  /** @type {Map<string, any>} */
  const byId = new Map();

  /**
   * @param {string} tag
   */
  function createElement(tag) {
    let id = '';
    let textContent = '';
    /** @type {any} */
    const el = {
      tag,
      children: /** @type {any[]} */ ([]),
      attrs: /** @type {Record<string, string>} */ ({}),
      listeners: /** @type {Record<string, ((...args: any[]) => void)[]>} */ ({}),
      className: '',
      hidden: false,
      disabled: false,
      type: '',
      get id() {
        return id;
      },
      set id(value) {
        if (id) byId.delete(id);
        id = String(value);
        el.attrs.id = id;
        if (id) byId.set(id, el);
      },
      get textContent() {
        return textContent;
      },
      set textContent(value) {
        textContent = String(value);
      },
      /**
       * @param {string} name
       * @param {string} value
       */
      setAttribute(name, value) {
        el.attrs[name] = String(value);
        if (name === 'id') el.id = String(value);
      },
      /**
       * @param {string} name
       */
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(el.attrs, name) ? el.attrs[name] : null;
      },
      /**
       * @param {string} name
       */
      removeAttribute(name) {
        delete el.attrs[name];
      },
      /**
       * @param {...any} nodes
       */
      append(...nodes) {
        el.children.push(...nodes);
      },
      /**
       * @param {...any} nodes
       */
      replaceChildren(...nodes) {
        el.children = [...nodes];
      },
      /**
       * @param {string} type
       * @param {(...args: any[]) => void} fn
       */
      addEventListener(type, fn) {
        if (!el.listeners[type]) el.listeners[type] = [];
        el.listeners[type].push(fn);
      },
      click() {
        /** @type {{ prevented: boolean, preventDefault(): void }} */
        const event = {
          prevented: false,
          preventDefault() {
            event.prevented = true;
          },
        };
        for (const fn of el.listeners.click ?? []) fn(event);
        return event;
      },
    };
    if (tag === 'button') el.type = 'button';
    return el;
  }

  return {
    createElement,
    /**
     * @param {string} id
     */
    getElementById(id) {
      return byId.get(id) ?? null;
    },
  };
}

/**
 * @param {any} root
 * @returns {any[]}
 */
function walk(root) {
  /** @type {any[]} */
  const out = [];
  /** @param {any} node */
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    out.push(node);
    for (const child of node.children ?? []) visit(child);
  }
  visit(root);
  return out;
}

/**
 * @returns {Record<string, any>}
 */
function emptyProject() {
  return {
    folderId: 'lesson',
    scenes: [
      { id: 'scn_001', name: 'Opening', layers: [] },
      { id: 'scn_002', name: 'Closing', layers: [] },
    ],
  };
}

/**
 * @returns {Record<string, any>}
 */
function filledProject() {
  return {
    folderId: 'lesson',
    scenes: [
      {
        id: 'scn_001',
        name: 'Opening',
        layers: [
          { id: 'lyr_02-title', name: '02-title', stackIndex: 0 },
          { id: 'lyr_note', name: 'note', stackIndex: 1 },
          { id: 'lyr_01-mark', name: '01-mark', stackIndex: 2 },
        ],
      },
      { id: 'scn_002', name: 'Closing', layers: [] },
    ],
  };
}

test('Uploads is live in Compose while Assets, Text, and AI stay Later', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const compose = html.slice(
    html.indexOf('id="mode-panel-compose"'),
    html.indexOf('id="mode-panel-animate"'),
  );
  const uploads = compose.match(/<button type="button" id="compose-tab-uploads" class="compose-dock-tab">([\s\S]*?)<\/button>/);
  assert.ok(uploads);
  assert.equal(/Later/.test(uploads[1]), false);
  assert.match(compose, /id="compose-uploads-panel"/);
  assert.match(compose, /id="compose-uploads-choose"/);
  assert.match(compose, /id="compose-uploads-psd-input"[^>]*accept="\.psd/);
  assert.match(compose, /id="compose-uploads-cancel"/);
  assert.match(compose, /id="compose-uploads-group-list"/);
  assert.match(compose, /id="compose-uploads-status"[^>]*aria-live="polite"/);
  assert.match(compose, /id="compose-layers-panel"/);
  assert.equal([...COMPOSE_LATER_TAB_IDS].includes('compose-tab-uploads'), false);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/compose-uploads\.js'/);
  assert.match(js, /bindComposeDockTabs/);
  assert.match(js, /uploadComposePsd/);
  assert.match(js, /postComposePsdImport/);
});

test('dock tabs switch Layers and Uploads panels without navigating', () => {
  const doc = composeDocument();
  const layersTab = doc.createElement('button');
  layersTab.id = 'compose-tab-layers';
  layersTab.setAttribute('aria-current', 'true');
  const uploadsTab = doc.createElement('button');
  uploadsTab.id = 'compose-tab-uploads';
  const layersPanel = doc.createElement('div');
  layersPanel.id = 'compose-layers-panel';
  const uploadsPanel = doc.createElement('div');
  uploadsPanel.id = 'compose-uploads-panel';
  uploadsPanel.hidden = true;

  /** @type {string[]} */
  const changes = [];
  bindComposeDockTabs(doc, (tab) => changes.push(tab));

  uploadsTab.click();
  assert.equal(activateComposeDockTab(doc, 'uploads').navigated, false);
  assert.equal(layersTab.getAttribute('aria-current'), null);
  assert.equal(uploadsTab.getAttribute('aria-current'), 'true');
  assert.equal(layersPanel.hidden, true);
  assert.equal(uploadsPanel.hidden, false);
  assert.deepEqual(changes, ['uploads']);

  layersTab.click();
  assert.equal(layersTab.getAttribute('aria-current'), 'true');
  assert.equal(uploadsTab.getAttribute('aria-current'), null);
  assert.equal(layersPanel.hidden, false);
  assert.equal(uploadsPanel.hidden, true);
  assert.deepEqual(changes, ['uploads', 'layers']);
});

test('picker → groups → import → refresh keeps the PSD for a second scene', async () => {
  const empty = emptyProject();
  /** @type {string[]} */
  const calls = [];
  /** @type {number[]} */
  const progress = [];

  const uploaded = await uploadComposePsd(
    async (request) => {
      calls.push(`upload:${request.url}`);
      assert.equal(request.headers['Content-Type'], 'application/octet-stream');
      request.onProgress?.(0.4);
      request.onProgress?.(1);
      return {
        ok: true,
        status: 201,
        async json() {
          return {
            ok: true,
            uploadId: 'a'.repeat(64),
            duplicate: false,
            bytes: 12,
            groups: [
              { name: 'Opening', layerCount: 3, numberedLayers: 2 },
              { name: 'Closing', layerCount: 1, numberedLayers: 1 },
            ],
          };
        },
      };
    },
    'lesson',
    new Uint8Array([1, 2, 3]),
    'studio-two-groups.psd',
    {
      onProgress(ratio) {
        progress.push(ratio);
      },
    },
  );
  assert.equal(uploaded.ok, true);
  if (!uploaded.ok) return;
  assert.deepEqual(progress, [0.4, 1]);
  assert.equal(uploaded.session.uploadId, 'a'.repeat(64));
  assert.equal(uploaded.session.fileName, 'studio-two-groups.psd');
  assert.equal(composeGroupSummaryLabel(uploaded.session.groups[0]), 'Opening · 3 layers · 2 numbered layers');

  const doc = composeDocument();
  const list = doc.createElement('ul');
  const sessionLabel = doc.createElement('p');
  /** @type {string[]} */
  const imports = [];
  renderComposeUploadGroups(
    doc,
    list,
    sessionLabel,
    uploaded.session,
    empty,
    'scn_001',
    {
      onImport(group) {
        imports.push(group);
      },
    },
  );
  assert.match(sessionLabel.textContent, /studio-two-groups\.psd/);
  const firstImport = walk(list).find((el) => el.id === 'compose-uploads-import-first');
  assert.ok(firstImport);
  assert.equal(firstImport.disabled, false);
  firstImport.click();
  assert.deepEqual(imports, ['Opening']);

  const afterOpening = filledProject();
  const imported = await postComposePsdImport(
    async (path, init) => {
      calls.push(`import:${path}:${String(init?.body)}`);
      assert.match(String(init?.body), /"group":"Opening"/);
      assert.match(String(init?.body), /"sceneId":"scn_001"/);
      assert.match(String(init?.body), new RegExp(`"uploadId":"${'a'.repeat(64)}"`));
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        async json() {
          return { ok: true, project: afterOpening };
        },
      };
    },
    'lesson',
    {
      sceneId: 'scn_001',
      uploadId: uploaded.session.uploadId,
      group: 'Opening',
    },
    empty,
  );
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  assert.equal(imported.project, afterOpening);
  assert.equal(composeSceneIsEmpty(imported.project, 'scn_001'), false);
  assert.equal(composeSceneIsEmpty(imported.project, 'scn_002'), true);

  // Same session / uploadId is reused for the second empty scene.
  const second = await postComposePsdImport(
    async (path, init) => {
      calls.push(`import2:${path}`);
      assert.match(String(init?.body), /"group":"Closing"/);
      assert.match(String(init?.body), /"sceneId":"scn_002"/);
      assert.match(String(init?.body), new RegExp(`"uploadId":"${'a'.repeat(64)}"`));
      const next = structuredClone(afterOpening);
      next.scenes[1].layers = [{ id: 'lyr_01-end', name: '01-end', stackIndex: 0 }];
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        async json() {
          return { ok: true, project: next };
        },
      };
    },
    'lesson',
    {
      sceneId: 'scn_002',
      uploadId: uploaded.session.uploadId,
      group: 'Closing',
    },
    afterOpening,
  );
  assert.equal(second.ok, true);
  assert.equal(calls.filter((row) => row.startsWith('upload:')).length, 1);
  assert.equal(calls.some((row) => row.startsWith('import:')), true);
  assert.equal(calls.some((row) => row.startsWith('import2:')), true);
});

test('Import stays disabled on a non-empty scene and explains why', () => {
  const project = filledProject();
  assert.equal(
    composeImportDisabledReason(project, 'scn_001'),
    'Import a PSD group into an empty scene. This scene already has layers.',
  );
  assert.equal(composeImportDisabledReason(project, 'scn_002'), '');

  const session = composePsdSessionFromUpload(
    {
      ok: true,
      uploadId: 'b'.repeat(64),
      bytes: 8,
      groups: [{ name: 'Opening', layerCount: 3, numberedLayers: 2 }],
    },
    'scene.psd',
  );
  assert.ok(session);

  const doc = composeDocument();
  const list = doc.createElement('ul');
  const sessionLabel = doc.createElement('p');
  /** @type {string[]} */
  const imports = [];
  renderComposeUploadGroups(doc, list, sessionLabel, session, project, 'scn_001', {
    onImport(group) {
      imports.push(group);
    },
  });
  const button = walk(list).find((el) => el.className === 'compose-uploads-import');
  assert.ok(button);
  assert.equal(button.disabled, true);
  assert.equal(button.getAttribute('aria-describedby'), 'compose-uploads-import-reason');
  const reason = walk(list).find((el) => el.id === 'compose-uploads-import-reason');
  assert.ok(reason);
  assert.match(reason.textContent, /already has layers/);
  button.click();
  assert.deepEqual(imports, []);
});

test('cancel mid-upload reports cancelled and leaves the project untouched', async () => {
  const controller = new AbortController();
  const resultPromise = uploadComposePsd(
    async (request) => {
      assert.ok(request.signal);
      request.onProgress?.(0.2);
      controller.abort();
      const error = /** @type {Error & { code?: string }} */ (new Error('Upload cancelled.'));
      error.code = 'upload.cancelled';
      throw error;
    },
    'lesson',
    new Uint8Array([9, 9, 9]),
    'cut.psd',
    { signal: controller.signal },
  );
  const result = await resultPromise;
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.cancelled, true);
  assert.equal(result.projectUnchanged, true);
  assert.equal(result.message, 'Upload cancelled.');
});

test('a refused upload or import shows the named server message', async () => {
  const refusedUpload = await uploadComposePsd(
    async () => ({
      ok: false,
      status: 400,
      async json() {
        return {
          ok: false,
          errors: [{ code: 'psd.signature', message: 'The file is not a Photoshop document.' }],
        };
      },
    }),
    'lesson',
    new Uint8Array([0]),
    'bad.psd',
  );
  assert.equal(refusedUpload.ok, false);
  if (refusedUpload.ok) return;
  assert.equal(refusedUpload.projectUnchanged, true);
  assert.equal(refusedUpload.message, 'The file is not a Photoshop document.');

  const before = emptyProject();
  const refusedImport = await postComposePsdImport(
    async () => ({
      ok: false,
      status: 400,
      headers: new Headers({ 'content-type': 'application/json' }),
      async json() {
        return {
          ok: false,
          errors: [{
            code: 'scene.not-empty',
            message: 'Import a PSD group into an empty scene. This scene already has layers.',
          }],
        };
      },
    }),
    'lesson',
    { sceneId: 'scn_001', uploadId: 'c'.repeat(64), group: 'Opening' },
    before,
  );
  assert.equal(refusedImport.ok, false);
  assert.equal(refusedImport.project, before);
  assert.equal(
    refusedImport.message,
    'Import a PSD group into an empty scene. This scene already has layers.',
  );
});

test('status and progress helpers are labelled for the Uploads panel', () => {
  const status = { textContent: '', hidden: true };
  setComposeUploadStatus(status, 'The file is not a Photoshop document.');
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, 'The file is not a Photoshop document.');
  setComposeUploadStatus(status, '');
  assert.equal(status.hidden, true);
  assert.equal(composeUploadProgressLabel(0), 'Uploading PSD…');
  assert.equal(composeUploadProgressLabel(0.42), 'Uploading PSD… 42%');
});
