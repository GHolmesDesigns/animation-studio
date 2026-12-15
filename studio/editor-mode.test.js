import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyEditorMode,
  DEFAULT_EDITOR_MODE,
  editorModeHref,
  parseEditorMode,
} from './editor-mode.js';
import { renderObjectTiming } from './object-timing.js';
import { renderSceneTimingList, sceneTimingView } from './scene-timing.js';
import { renderTimeline } from './timeline.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * A small document stand-in so the shell can be rendered without a browser.
 * @returns {any}
 */
function shellDocument() {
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
      className: '',
      value: '',
      hidden: false,
      type: '',
      min: '',
      max: '',
      step: '',
      style: /** @type {Record<string, string>} */ ({}),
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
      addEventListener() {},
    };
    return el;
  }

  const doc = {
    createElement,
    /**
     * @param {string} id
     */
    getElementById(id) {
      return byId.get(id) ?? null;
    },
  };

  for (const mode of ['compose', 'animate', 'deliver']) {
    const panel = createElement('section');
    panel.id = `mode-panel-${mode}`;
    const tab = createElement('a');
    tab.id = `mode-${mode}`;
    panel.setAttribute('data-mode', mode);
  }

  const sceneList = createElement('ul');
  sceneList.id = 'scene-list';
  const objectTiming = createElement('div');
  objectTiming.id = 'object-timing';
  const timeline = createElement('div');
  timeline.id = 'timeline';
  const cue = createElement('input');
  cue.id = 'scene-cue-scn_a';
  const exportStatus = createElement('p');
  exportStatus.id = 'export-status';
  doc.getElementById('mode-panel-animate').append(sceneList, objectTiming, timeline, cue);
  doc.getElementById('mode-panel-deliver').append(exportStatus);

  return doc;
}

/**
 * @param {any} el
 * @param {any[]} [acc]
 */
function walk(el, acc = []) {
  acc.push(el);
  for (const child of el.children ?? []) walk(child, acc);
  return acc;
}

/**
 * @param {string} html
 * @param {string} startMarker
 * @param {string} endMarker
 */
function sliceBetween(html, startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker);
  assert.ok(start !== -1 && end > start, `${startMarker} before ${endMarker}`);
  return html.slice(start, end);
}

test('reloading or opening a direct link restores Compose, Animate, and Deliver', () => {
  assert.equal(parseEditorMode('/projects/lesson?mode=compose'), 'compose');
  assert.equal(parseEditorMode('/projects/lesson?mode=animate'), 'animate');
  assert.equal(parseEditorMode('/projects/lesson?mode=deliver'), 'deliver');
  assert.equal(parseEditorMode('/projects/lesson?mode=COMPOSE'), 'compose');
  assert.equal(parseEditorMode('?mode=deliver'), 'deliver');
  assert.equal(parseEditorMode('/projects/lesson?mode=deliver#main'), 'deliver');
  assert.equal(parseEditorMode('/projects/lesson'), DEFAULT_EDITOR_MODE);
  assert.equal(parseEditorMode('/projects/lesson?mode='), 'animate');
  assert.equal(parseEditorMode('/projects/lesson?mode=preview'), 'animate');
  assert.equal(parseEditorMode('/projects/lesson?mode=undo'), 'animate');
  assert.equal(parseEditorMode(''), 'animate');

  for (const mode of ['compose', 'animate', 'deliver']) {
    const href = editorModeHref('/projects/lesson', mode);
    assert.equal(href, `/projects/lesson?mode=${mode}`);
    assert.equal(parseEditorMode(href), mode);
  }
  assert.equal(
    editorModeHref('/projects/lesson?mode=compose&x=1', 'deliver'),
    '/projects/lesson?mode=deliver&x=1',
  );
  assert.equal(editorModeHref('/projects/lesson?mode=compose', 'undo'), '/projects/lesson?mode=animate');

  const doc = shellDocument();
  for (const mode of ['compose', 'animate', 'deliver']) {
    assert.equal(applyEditorMode(doc, editorModeHref(`/projects/lesson`, mode)), mode);
    for (const name of ['compose', 'animate', 'deliver']) {
      assert.equal(doc.getElementById(`mode-panel-${name}`).hidden, name !== mode);
      const current = doc.getElementById(`mode-${name}`).getAttribute('aria-current');
      assert.equal(current, name === mode ? 'page' : null);
    }
  }
  applyEditorMode(doc, '/projects/lesson');
  assert.equal(doc.getElementById('mode-panel-animate').hidden, false);
  assert.equal(doc.getElementById('mode-animate').getAttribute('aria-current'), 'page');
  applyEditorMode(doc, '/projects/lesson?mode=not-a-mode');
  assert.equal(doc.getElementById('mode-panel-animate').hidden, false);
  assert.equal(doc.getElementById('mode-panel-compose').hidden, true);
  assert.equal(doc.getElementById('mode-animate').getAttribute('aria-current'), 'page');
  assert.equal(doc.getElementById('mode-compose').getAttribute('aria-current'), null);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const css = readFileSync(join(ROOT, 'studio', 'studio.css'), 'utf8');
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(html, /<a href="\/" id="back-link"/);
  assert.match(html, /<span class="wordmark"><strong>Animation<\/strong> Studio<\/span>/);
  assert.match(html, /id="project-name"/);
  assert.match(html, /id="project-error"/);
  assert.match(html, /id="mode-nav"[^>]*aria-label="Editor"/);
  assert.match(html, /<a id="mode-compose" class="mode-tab" href="\?mode=compose"/);
  assert.match(html, /<a id="mode-animate" class="mode-tab" href="\?mode=animate"[^>]*aria-current="page"/);
  assert.match(html, /<a id="mode-deliver" class="mode-tab" href="\?mode=deliver"/);
  assert.equal(/<div[^>]*id="mode-(compose|animate|deliver)"/.test(html), false);
  assert.match(html, /class="skip-link"/);
  assert.match(css, /a:focus-visible/);
  assert.match(css, /\.mode-tab\[aria-current="page"\]/);
  assert.match(js, /from '\.\/editor-mode\.js'/);
  assert.match(js, /applyEditorMode\(document, window\.location\.search\)/);
  const routeStart = js.indexOf('async function route()');
  const routeBody = js.slice(routeStart, js.indexOf('btnStepBack.addEventListener', routeStart));
  const guardAt = routeBody.indexOf('currentProjectId === id && projectView && !projectView.hasAttribute(\'hidden\')');
  const loadAt = routeBody.lastIndexOf('await loadProject(id)');
  assert.ok(guardAt !== -1 && loadAt !== -1 && guardAt < loadAt);
});

test('switching modes keeps timing fields and export progress', () => {
  const doc = shellDocument();
  const cue = doc.getElementById('scene-cue-scn_a');
  const exportStatus = doc.getElementById('export-status');
  cue.value = '12';
  exportStatus.textContent = 'Encoding frame 3 of 40…';
  applyEditorMode(doc, 'compose');
  applyEditorMode(doc, 'deliver');
  assert.equal(doc.getElementById('mode-panel-animate').hidden, true);
  assert.equal(doc.getElementById('mode-panel-deliver').hidden, false);
  applyEditorMode(doc, 'animate');
  assert.equal(cue.value, '12');
  assert.equal(exportStatus.textContent, 'Encoding frame 3 of 40…');
  assert.equal(doc.getElementById('scene-list').children.length, 0);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const body = js.slice(js.indexOf('function selectEditorMode'), js.indexOf('async function loadHome'));
  assert.match(body, /applyEditorMode\(document, mode\)/);
  assert.match(body, /history\.pushState/);
  assert.match(body, /if \(selected !== 'animate'\) stopPlayback\(\)/);
  assert.match(body, /showComposeCuePreview/);
  assert.equal(/\bloadProject\b/.test(body), false);
  assert.equal(/currentFrame\s*=/.test(body), false);
  assert.equal(/exportAbort/.test(body), false);
  assert.equal(/replaceChildren/.test(body), false);
});

test('Compose lists scenes, layers, preview, and read-only facts without canvas editing', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const compose = sliceBetween(html, 'id="mode-panel-compose"', 'id="mode-panel-animate"');
  assert.match(compose, /id="compose-scene-list"/);
  assert.match(compose, /id="compose-scene-empty"/);
  assert.match(compose, /id="compose-preview-frame"/);
  assert.match(compose, /id="compose-dock"/);
  assert.match(compose, /id="compose-layer-list"/);
  assert.match(compose, /id="compose-tab-layers"/);
  assert.match(compose, /id="compose-facts"/);
  assert.equal(/Compose comes later/.test(compose), false);
  assert.equal(/canvas/i.test(compose), false);
  assert.equal(/inspector/i.test(compose), false);
  assert.equal(/Arrange|Style/.test(compose), false);
  assert.equal(/\bundo\b/i.test(compose), false);
  assert.equal(/\bredo\b/i.test(compose), false);
  assert.equal(/aspect/i.test(compose), false);
  assert.equal(/<canvas/i.test(compose), false);
  assert.equal(/btn-play|btn-pause|id="scrub"/i.test(compose), false);
  assert.match(compose, /id="compose-scene-add"/);
  assert.match(compose, /Add scene/);
  assert.equal(/\breorder\b/i.test(compose), false);
  assert.equal(/\bhide\b/i.test(compose), false);
  assert.equal(/\block\b/i.test(compose), false);
  assert.equal(/\brename\b/i.test(compose), false);
  const composeInputs = [...compose.matchAll(/<input\b[^>]*>/gi)].map((match) => match[0]);
  assert.equal(composeInputs.length, 1);
  assert.match(composeInputs[0], /id="compose-uploads-psd-input"/);
  assert.match(composeInputs[0], /type="file"/);
  assert.match(composeInputs[0], /accept="\.psd/);
  assert.match(compose, /id="compose-tab-uploads"/);
  assert.match(compose, /id="compose-uploads-panel"/);

  const modeModule = readFileSync(join(ROOT, 'studio', 'editor-mode.js'), 'utf8');
  assert.equal(/canvas|inspector|\bundo\b|\bredo\b|aspect|layer/i.test(modeModule), false);
});

/**
 * Inner HTML of the element with `id`, using balanced tags of the same name.
 * @param {string} html
 * @param {string} id
 */
function innerHtmlById(html, id) {
  const open = new RegExp(`<([a-zA-Z0-9-]+)([^>]*\\sid="${id}"[^>]*)>`).exec(html);
  assert.ok(open, `element #${id}`);
  const tag = open[1];
  const start = open.index + open[0].length;
  const token = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  token.lastIndex = start;
  let depth = 1;
  let match;
  while ((match = token.exec(html))) {
    depth += match[1] === '/' ? -1 : 1;
    if (depth === 0) return html.slice(start, match.index);
  }
  assert.fail(`unclosed #${id}`);
}

test('Animate lays out a scrub preview stage and one timing surface', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const css = readFileSync(join(ROOT, 'studio', 'studio.css'), 'utf8');
  const panel = innerHtmlById(html, 'mode-panel-animate');
  const preview = innerHtmlById(panel, 'animate-preview');
  const surface = innerHtmlById(panel, 'timing-surface');

  assert.ok(panel.indexOf('id="animate-preview"') < panel.indexOf('id="timing-surface"'));
  assert.match(preview, /class="preview-stage"/);
  for (const id of ['preview-frame', 'btn-step-back', 'btn-play', 'btn-step-forward', 'scrub', 'frame-readout', 'preview-sound-status']) {
    assert.match(preview, new RegExp(`id="${id}"`));
    assert.equal(surface.includes(`id="${id}"`), false, `${id} stays in the preview stage`);
  }
  for (const id of ['timeline', 'timeline-heading', 'scene-list', 'scene-timing-heading', 'object-timing', 'object-timing-heading']) {
    assert.equal(surface.includes(`id="${id}"`), true, `${id} is inside the timing surface`);
    assert.equal(preview.includes(`id="${id}"`), false, `${id} is not part of the preview stage`);
  }
  const outsideSurface = panel.replace(surface, '');
  assert.equal(outsideSurface.includes('id="scene-list"'), false);
  assert.equal(outsideSurface.includes('id="object-timing"'), false);
  assert.equal(outsideSurface.includes('class="scene-timing-block"'), false);
  assert.equal(outsideSurface.includes('class="object-timing-block"'), false);
  assert.equal(outsideSurface.includes('id="timeline"'), false);
  assert.match(surface, /class="timing-forms"[\s\S]*class="scene-timing-block"[\s\S]*class="object-timing-block"/);

  assert.match(css, /\.animate-preview\s*\{[^}]*align-items:\s*center/);
  assert.match(css, /\.timing-surface\s*\{[^}]*border-top:\s*1px solid var\(--rule\)/);
  assert.match(css, /\.timing-forms\s*\{[^}]*display:\s*grid/);
  assert.match(css, /\.timing-forms\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*minmax\(0,\s*1fr\)/);
});

test('preview stays reachable in Animate and export stays reachable in Deliver', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const animate = sliceBetween(html, 'id="mode-panel-animate"', 'id="mode-panel-deliver"');
  const deliver = sliceBetween(html, 'id="mode-panel-deliver"', 'id="view-proposal"');
  for (const id of ['preview-frame', 'btn-step-back', 'btn-play', 'btn-step-forward', 'scrub', 'timeline', 'scene-list', 'object-timing']) {
    assert.match(animate, new RegExp(`id="${id}"`));
    assert.equal(new RegExp(`id="${id}"`).test(deliver), false, `${id} belongs in Animate`);
  }
  for (const id of ['btn-export', 'btn-export-cancel', 'export-progress', 'export-progress-bar', 'export-status', 'export-result']) {
    assert.match(deliver, new RegExp(`id="${id}"`));
    assert.equal(new RegExp(`id="${id}"`).test(animate), false, `${id} belongs in Deliver`);
  }

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /getElementById\('btn-play'\)/);
  assert.equal(/id="btn-pause"/.test(animate), false, 'one button toggles Play and Pause');
  assert.match(js, /btnPlay\.textContent = playing \? 'Pause' : 'Play'/);
  assert.match(js, /isPlaybackShortcut\(event\)/);
  assert.match(js, /getElementById\('btn-step-back'\)/);
  assert.match(js, /getElementById\('btn-step-forward'\)/);
  assert.match(js, /getElementById\('scrub'\)/);
  assert.match(js, /getElementById\('btn-export'\)/);
  assert.match(js, /getElementById\('btn-export-cancel'\)/);
  assert.match(js, /btnPlay\.addEventListener\('click'/);
  assert.match(js, /btnExport\.addEventListener\('click'/);
  assert.match(js, /selectEditorMode\(tab\.getAttribute\('data-editor-mode'\)/);
});

test('a project with no scenes still opens in the editor shell', () => {
  const doc = shellDocument();
  const view = sceneTimingView({
    folderId: 'empty',
    name: 'Empty',
    sceneCount: 0,
    durationFrames: 0,
    durationTicks: 0,
    narration: { status: 'missing' },
    scenes: [],
  });
  assert.equal(view.scenes.length, 0);
  assert.doesNotThrow(() => {
    applyEditorMode(doc, 'animate');
    renderSceneTimingList(doc, doc.getElementById('scene-list'), view, {
      onSave() {},
      onJump() {},
    });
    renderObjectTiming(doc, doc.getElementById('object-timing'), view, null, {
      onSave() {},
      onSelectScene() {},
    });
    renderTimeline(doc, doc.getElementById('timeline'), view, null, 0, {
      onSeek() {},
      onSelectScene() {},
      onEdit() {},
      onReject() {},
    });
  });
  const text = walk(doc.getElementById('mode-panel-animate')).map((el) => el.textContent).join('\n');
  assert.match(text, /This project has no scenes/);
  assert.equal(doc.getElementById('mode-panel-animate').hidden, false);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /setSceneTimingStatus\(view\.scenes\.length === 0 \? 'This project has no scenes\.' : ''\)/);
});
