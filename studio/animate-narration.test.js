import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  anchoredObjectRows,
  animateNarrationErrorMessage,
  narrationDoneStatus,
  narrationProgressLabel,
  narrationWordCount,
  postAnimateNarration,
  postAnimateNarrationWords,
  projectHasNarration,
  renderAnimateNarration,
  replaceNarrationDisabledReason,
  setAnimateNarrationStatus,
  transcriptionNeedsWordsFile,
} from './animate-narration.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @returns {any}
 */
function narrationDocument() {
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
      /**
       * @param {string} [type]
       */
      click(type = 'click') {
        for (const fn of el.listeners[type] ?? []) fn();
      },
    };
    return el;
  }

  const root = createElement('div');
  root.id = 'animate-narration-controls';
  return {
    createElement,
    root,
    getElementById(id) {
      return byId.get(id) ?? null;
    },
  };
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
 * @param {string[]} lines
 */
function ndjsonResponse(lines, status = 200) {
  const text = `${lines.join('\n')}\n`;
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        if (String(name).toLowerCase() === 'content-type') {
          return 'application/x-ndjson; charset=utf-8';
        }
        return null;
      },
    },
    body: {
      getReader() {
        return {
          async read() {
            if (offset >= bytes.length) return { done: true, value: undefined };
            const value = bytes.slice(offset);
            offset = bytes.length;
            return { done: false, value };
          },
        };
      },
    },
    async json() {
      throw new Error('NDJSON responses are not JSON');
    },
  };
}

/**
 * @param {unknown} body
 * @param {number} [status]
 */
function jsonResponse(body, status = 400) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        if (String(name).toLowerCase() === 'content-type') return 'application/json';
        return null;
      },
    },
    body: null,
    async json() {
      return body;
    },
  };
}

function sampleProjectWithoutNarration() {
  return {
    folderId: 'lesson',
    name: 'Week one',
    narration: { status: 'missing', words: [] },
    scenes: [
      {
        id: 'scn_open',
        name: 'Open',
        objectCues: [
          { layerId: 'lyr_mark', name: 'Mark', cueTicks: 0, anchor: null },
        ],
      },
    ],
  };
}

function sampleProjectWithWords() {
  return {
    folderId: 'lesson',
    name: 'Week one',
    narration: {
      status: 'present',
      file: 'audio/narration.wav',
      durationTicks: 1200,
      words: [
        { index: 0, text: 'hello', startTicks: 0 },
        { index: 1, text: 'world', startTicks: 200 },
      ],
    },
    scenes: [
      {
        id: 'scn_open',
        name: 'Open',
        objectCues: [
          { layerId: 'lyr_mark', name: 'Mark', cueTicks: 0, anchor: null },
        ],
      },
    ],
  };
}

function sampleProjectWithAnchor() {
  const project = sampleProjectWithWords();
  project.scenes[0].objectCues[0].anchor = { wordIndex: 1 };
  return project;
}

test('Animate narration shell is labelled inside the controls', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const surfaceStart = html.indexOf('id="animate-controls-content"');
  const surfaceEnd = html.indexOf('id="animate-preview"');
  assert.ok(surfaceStart > 0);
  assert.ok(surfaceEnd > surfaceStart);
  const surface = html.slice(surfaceStart, surfaceEnd);
  assert.match(surface, /id="animate-narration"/);
  assert.match(surface, /id="animate-narration-heading"/);
  assert.match(surface, /id="animate-narration-status"[^>]*aria-live="polite"/);
  assert.match(surface, /id="animate-narration-controls"/);
  assert.match(surface, /id="animate-narration-wav-input"[^>]*type="file"/);
  assert.match(surface, /id="animate-narration-words-input"[^>]*type="file"/);
  assert.match(surface, /accept="[^"]*\.wav[^"]*\.mp3[^"]*audio\/mpeg[^"]*"/);
  assert.match(surface, /aria-labelledby="animate-narration-heading"/);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/animate-narration\.js'/);
  assert.match(js, /postAnimateNarration/);
  assert.match(js, /renderAnimateNarration/);
  assert.match(js, /onNarrationWavChosen/);
});

test('a project with no narration shows Add narration', () => {
  const doc = narrationDocument();
  /** @type {number} */
  let picks = 0;
  renderAnimateNarration(doc, doc.root, sampleProjectWithoutNarration(), {
    onPickWav() {
      picks += 1;
    },
  });
  const buttons = walk(doc.root).filter((el) => el.tag === 'button');
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].textContent, 'Add narration');
  assert.equal(buttons[0].getAttribute('aria-label'), 'Add narration');
  assert.equal(buttons[0].disabled, false);
  buttons[0].click();
  assert.equal(picks, 1);
  assert.equal(projectHasNarration(sampleProjectWithoutNarration()), false);
});

test('Replace narration is disabled while any object is anchored', () => {
  const project = sampleProjectWithAnchor();
  const anchors = anchoredObjectRows(project);
  assert.equal(anchors.length, 1);
  assert.match(replaceNarrationDisabledReason(anchors), /Mark \(word 1\)/);

  const doc = narrationDocument();
  /** @type {number} */
  let picks = 0;
  renderAnimateNarration(doc, doc.root, project, {
    onPickWav() {
      picks += 1;
    },
  });
  const replace = walk(doc.root).find((el) => el.id === 'animate-narration-replace');
  assert.ok(replace);
  assert.equal(replace.disabled, true);
  assert.equal(replace.getAttribute('aria-describedby'), 'animate-narration-replace-reason');
  const reason = walk(doc.root).find((el) => el.id === 'animate-narration-replace-reason');
  assert.ok(reason);
  assert.match(reason.textContent, /Cannot replace the narration while 1 layer starts on words/);
  replace.click();
  assert.equal(picks, 0);

  const enabled = narrationDocument();
  renderAnimateNarration(enabled, enabled.root, sampleProjectWithWords(), {
    onPickWav() {
      picks += 1;
    },
  });
  const open = walk(enabled.root).find((el) => el.id === 'animate-narration-replace');
  assert.ok(open);
  assert.equal(open.disabled, false);
  open.click();
  assert.equal(picks, 1);
});

test('upload progress, refresh, and word count follow a successful NDJSON stream', async () => {
  const before = sampleProjectWithoutNarration();
  const after = sampleProjectWithWords();
  /** @type {string[]} */
  const steps = [];
  const fetchImpl = async (path, init) => {
    assert.equal(path, '/api/projects/lesson/narration');
    assert.equal(init?.method, 'POST');
    assert.equal(/** @type {Record<string, string>} */ (init?.headers)?.['Content-Type'], 'audio/wav');
    return ndjsonResponse([
      JSON.stringify({ type: 'progress', step: 'saved', durationTicks: 1200 }),
      JSON.stringify({ type: 'progress', step: 'transcribing' }),
      JSON.stringify({
        type: 'done',
        ok: true,
        transcription: { ok: true, wordCount: 2 },
        project: after,
      }),
    ]);
  };

  const result = await postAnimateNarration(fetchImpl, 'lesson', new Uint8Array([1, 2, 3]), (progress) => {
    steps.push(narrationProgressLabel(progress.step));
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.project, after);
  assert.deepEqual(steps, [
    'Narration saved. Transcribing…',
    'Transcribing words…',
  ]);
  assert.equal(narrationWordCount(result.project), 2);
  assert.equal(narrationDoneStatus(result.project, result.transcription), 'Added 2 words.');
  assert.equal(projectHasNarration(before), false);
  assert.equal(projectHasNarration(result.project), true);
});

test('a refused file returns the server message and does not supply a project', async () => {
  const fetchImpl = async () => jsonResponse({
    ok: false,
    errors: [{
      code: 'narration.unsupported',
      message: 'Narration must be a PCM WAV file.',
    }],
  }, 400);

  const result = await postAnimateNarration(fetchImpl, 'lesson', new Uint8Array([1]));
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.refused, true);
  assert.equal(result.message, 'Narration must be a PCM WAV file.');
  assert.equal(result.project, undefined);
  assert.equal(
    animateNarrationErrorMessage({
      errors: [{ message: 'Narration must be a PCM WAV file.' }],
    }),
    'Narration must be a PCM WAV file.',
  );
});

test('model-missing keeps narration and offers a words-file path', async () => {
  const project = {
    ...sampleProjectWithWords(),
    narration: {
      status: 'present',
      file: 'audio/narration.wav',
      durationTicks: 1200,
      words: [],
    },
  };
  const fetchImpl = async () => ndjsonResponse([
    JSON.stringify({ type: 'progress', step: 'saved' }),
    JSON.stringify({ type: 'progress', step: 'transcribing' }),
    JSON.stringify({
      type: 'done',
      ok: true,
      transcription: {
        ok: false,
        errors: [{
          code: 'model.missing',
          message: 'WHISPER_MODEL is not set. Set it to the whisper.cpp model file, outside the repository.',
        }],
      },
      project,
    }),
  ]);

  const result = await postAnimateNarration(fetchImpl, 'lesson', new Uint8Array([9]));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(transcriptionNeedsWordsFile(result.transcription), true);
  assert.match(
    narrationDoneStatus(result.project, result.transcription),
    /WHISPER_MODEL is not set.*Load a words file instead/,
  );

  const doc = narrationDocument();
  /** @type {number} */
  let wordPicks = 0;
  renderAnimateNarration(doc, doc.root, project, {
    offerWordsFile: true,
    onPickWords() {
      wordPicks += 1;
    },
  });
  const words = walk(doc.root).find((el) => el.id === 'animate-narration-words');
  assert.ok(words);
  assert.equal(words.textContent, 'Load words file');
  words.click();
  assert.equal(wordPicks, 1);

  const wordsFetch = async (path, init) => {
    assert.equal(path, '/api/projects/lesson/narration/words');
    assert.equal(init?.method, 'POST');
    return jsonResponse({
      ok: true,
      wordCount: 2,
      project: sampleProjectWithWords(),
    }, 200);
  };
  const loaded = await postAnimateNarrationWords(wordsFetch, 'lesson', '{"words":[]}');
  assert.equal(loaded.ok, true);
  if (!loaded.ok) return;
  assert.equal(loaded.wordCount, 2);
  assert.equal(narrationWordCount(loaded.project), 2);
});

test('status helper clears and shows narration messages', () => {
  const status = { textContent: 'x', hidden: false };
  setAnimateNarrationStatus(status, '');
  assert.equal(status.textContent, '');
  assert.equal(status.hidden, true);
  setAnimateNarrationStatus(status, 'Added 2 words.');
  assert.equal(status.textContent, 'Added 2 words.');
  assert.equal(status.hidden, false);
});
