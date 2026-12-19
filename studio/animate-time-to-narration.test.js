import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  animateTimeToNarrationErrorMessage,
  formatProposalObjectRow,
  formatProposalSceneCue,
  nearestPhrasePositions,
  overwrittenHandSetNames,
  phrasesReadyForTiming,
  postAnimateTimeToNarration,
  projectNarrationWordCount,
  readScenePhrasesFromDom,
  refusedTimingSceneId,
  renderAnimateTimeToNarration,
  renderAnimateTimeToNarrationResult,
  setAnimateTimeToNarrationStatus,
  timeToNarrationDisabledReason,
  timeToNarrationReadiness,
  timeToNarrationChangedStatus,
  timeToNarrationRefusalStatus,
  timeToNarrationProgressLabel,
} from './animate-time-to-narration.js';
import { renderSceneTimingList, sceneTimingView, TICKS_PER_FRAME } from './scene-timing.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('a cut proposal shows the timing before an explicit acceptance sends scene IDs', async () => {
  const cuts = [{ sceneId: 'scn_next', cueTicks: 820, firstDrawTicks: 820, wordStartTicks: 810, previousEndTicks: 805, wipeTicks: 300 }];
  const proposalId = 'a'.repeat(64);
  const doc = timeDocument();
  /** @type {string[][]} */
  const accepted = [];
  renderAnimateTimeToNarrationResult(doc, doc.resultRoot, {
    project: { scenes: [{ id: 'scn_next', name: 'Next' }] },
    refusal: { message: 'No gap', cutProposal: cuts, cutProposalId: proposalId },
  }, (ids, id) => { assert.equal(id, proposalId); accepted.push(ids); });
  const elements = walk(doc.resultRoot);
  const text = elements.map((element) => element.textContent).join(' ');
  assert.match(text, /Next cuts in at 0:01.37/);
  assert.match(text, /First drawing starts at 0:01.37 for the word at 0:01.35/);
  assert.match(text, /0.5 s of incoming wipe is removed/);
  assert.deepEqual(accepted, []);
  const button = elements.find((element) => element.textContent === 'Use cuts and match');
  assert.ok(button);
  assert.equal(button.disabled, true);
  const checkbox = elements.find((element) => element.type === 'checkbox');
  assert.ok(checkbox);
  checkbox.checked = true;
  checkbox.dispatch('change');
  assert.equal(button.disabled, false);
  button.click();
  assert.deepEqual(accepted, [['scn_next']]);
  const result = await postAnimateTimeToNarration(async (_path, init) => {
    assert.deepEqual(JSON.parse(String(init?.body)).cutSceneIds, ['scn_next']);
    assert.equal(JSON.parse(String(init?.body)).cutProposalId, proposalId);
    return ndjsonResponse([JSON.stringify({ type: 'error', errors: [{ code: 'cue.drawing-no-gap', message: 'Gap' }], cutProposal: cuts })]);
  }, 'lesson', [{ sceneId: 'scn_next', phrase: 'Next scene starts' }], undefined, ['scn_next'], proposalId);
  assert.equal(result.ok, false);
  if (!result.ok) assert.deepEqual(result.cutProposal, cuts);
});

/**
 * @returns {any}
 */
function timeDocument() {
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
      checked: false,
      value: '',
      type: '',
      scope: '',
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
      /**
       * @param {string} type
       */
      dispatch(type) {
        for (const fn of el.listeners[type] ?? []) fn();
      },
    };
    return el;
  }

  const root = createElement('div');
  root.id = 'animate-time-to-narration-controls';
  const resultRoot = createElement('div');
  resultRoot.id = 'animate-time-to-narration-result';
  const sceneList = createElement('ul');
  sceneList.id = 'scene-list';
  return {
    createElement,
    root,
    resultRoot,
    sceneList,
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

function sampleProject(options = {}) {
  const words = options.words === undefined
    ? [
      { index: 0, text: 'hello', startTicks: 0 },
      { index: 1, text: 'world', startTicks: 200 },
      { index: 2, text: 'again', startTicks: 400 },
    ]
    : options.words;
  return {
    folderId: 'lesson',
    name: 'Week one',
    durationFrames: 40,
    durationTicks: 800,
    narration: {
      status: words.length > 0 ? 'present' : 'missing',
      words,
    },
    scenes: [
      {
        id: 'scn_open',
        name: 'Open',
        order: 0,
        cueTicks: 0,
        holdTicks: 0,
        phrase: options.openPhrase ?? 'hello world again',
        objectCues: [
          { layerId: 'lyr_mark', name: 'Mark', cueTicks: 0, anchor: null },
        ],
      },
      {
        id: 'scn_close',
        name: 'Close',
        order: 1,
        cueTicks: 20 * TICKS_PER_FRAME,
        holdTicks: 0,
        phrase: Object.prototype.hasOwnProperty.call(options, 'closePhrase')
          ? options.closePhrase
          : 'hello world again',
        objectCues: [],
      },
    ],
  };
}

test('Animate mounts Time to narration inside the controls', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const surfaceStart = html.indexOf('id="animate-controls-content"');
  const surfaceEnd = html.indexOf('id="animate-preview"');
  assert.ok(surfaceStart > 0);
  assert.ok(surfaceEnd > surfaceStart);
  const surface = html.slice(surfaceStart, surfaceEnd);
  assert.match(surface, /id="animate-time-to-narration-block"/);
  assert.match(surface, /id="animate-time-to-narration-heading"/);
  assert.match(surface, /id="animate-time-to-narration-status"[^>]*aria-live="polite"/);
  assert.match(surface, /id="animate-time-to-narration-progress"[^>]*aria-live="polite"/);
  assert.match(surface, /id="animate-time-to-narration-controls"/);
  assert.match(surface, /id="animate-time-to-narration-result"[^>]*aria-live="polite"/);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/animate-time-to-narration\.js'/);
  assert.match(js, /postAnimateTimeToNarration/);
  assert.match(js, /renderAnimateTimeToNarration/);
  assert.match(js, /onTimeToNarration/);
  assert.match(js, /onPhraseChange/);
});

test('Time to narration is disabled without words or with an empty phrase', () => {
  const withWords = sampleProject();
  const ready = [
    { sceneId: 'scn_open', phrase: 'hello world again' },
    { sceneId: 'scn_close', phrase: null },
  ];
  assert.equal(phrasesReadyForTiming(ready), true);
  assert.equal(timeToNarrationDisabledReason(withWords, ready), '');

  assert.match(
    timeToNarrationDisabledReason(sampleProject({ words: [] }), ready),
    /Add narration words/,
  );
  assert.match(
    timeToNarrationDisabledReason(withWords, [
      { sceneId: 'scn_open', phrase: '' },
      { sceneId: 'scn_close', phrase: null },
    ]),
    /Choose a starting word for Open/,
  );

  const doc = timeDocument();
  /** @type {number} */
  let runs = 0;
  renderAnimateTimeToNarration(doc, doc.root, withWords, [
    { sceneId: 'scn_open', phrase: '' },
    { sceneId: 'scn_close', phrase: 'hello world again' },
  ], {
    onTime() {
      runs += 1;
    },
  });
  const button = walk(doc.root).find((el) => el.id === 'animate-time-to-narration');
  assert.ok(button);
  assert.equal(button.disabled, true);
  assert.equal(button.getAttribute('aria-describedby'), 'animate-time-to-narration-reason');
  button.click();
  assert.equal(runs, 0);

  const enabled = timeDocument();
  renderAnimateTimeToNarration(enabled, enabled.root, withWords, ready, {
    onTime() {
      runs += 1;
    },
  });
  const open = walk(enabled.root).find((el) => el.id === 'animate-time-to-narration');
  assert.ok(open);
  assert.equal(open.disabled, false);
  open.click();
  assert.equal(runs, 1);
});

test('scene timing panel fills saved phrases and offers closing no-words on the last scene', () => {
  const doc = timeDocument();
  const view = sceneTimingView(sampleProject({
    openPhrase: 'hello world again',
    closePhrase: null,
  }));
  /** @type {Array<{ sceneId: string, phrase: string | null }>} */
  const changes = [];
  renderSceneTimingList(doc, doc.sceneList, view, {
    onSave() {},
    onJump() {},
    onPhraseChange(detail) {
      changes.push(detail);
    },
  });
  const openPhrase = doc.getElementById('scene-phrase-scn_open');
  const closePhrase = doc.getElementById('scene-phrase-scn_close');
  const closing = doc.getElementById('scene-phrase-closing-scn_close');
  assert.ok(openPhrase);
  assert.ok(closePhrase);
  assert.ok(closing);
  assert.equal(openPhrase.value, 'hello world again');
  assert.equal(openPhrase.getAttribute('aria-describedby'), 'scene-timing-error-scn_open');
  assert.equal(closing.checked, true);
  assert.equal(closePhrase.disabled, true);
  assert.equal(doc.getElementById('scene-phrase-closing-scn_open'), null);

  closing.checked = false;
  closing.dispatch('change');
  assert.equal(closePhrase.disabled, false);
  assert.deepEqual(changes.at(-1), { sceneId: 'scn_close', phrase: '' });

  assert.deepEqual(
    readScenePhrasesFromDom(doc, view.scenes),
    [
      { sceneId: 'scn_open', phrase: 'hello world again' },
      { sceneId: 'scn_close', phrase: '' },
    ],
  );
  closing.checked = true;
  closing.dispatch('change');
  assert.deepEqual(
    readScenePhrasesFromDom(doc, view.scenes),
    [
      { sceneId: 'scn_open', phrase: 'hello world again' },
      { sceneId: 'scn_close', phrase: null },
    ],
  );
});

test('success refresh returns the timed project, proposal table, and replaced hand-set names', async () => {
  const before = sampleProject();
  before.scenes[0].cueTicks = 0;
  const after = sampleProject();
  after.scenes[0].cueTicks = 0;
  after.scenes[1].cueTicks = 396 * TICKS_PER_FRAME;
  after.scenes[0].phrase = 'hello world again';
  after.scenes[1].phrase = null;
  const proposal = {
    scenes: [
      {
        id: 'scn_open',
        cue: { ticks: 0, frame: 0, step: 'first-scene', set: 'rule' },
        openingWord: { index: 0, text: 'hello' },
        objects: [
          { layer: 'Mark', word: 0, text: 'hello', set: 'rule' },
        ],
      },
      {
        id: 'scn_close',
        cue: { ticks: 396 * TICKS_PER_FRAME, frame: 396, step: 'after-narration', set: 'rule' },
        openingWord: null,
        objects: [],
      },
    ],
  };
  const overwrittenHandSet = [
    {
      sceneId: 'scn_open',
      layerId: 'lyr_mark',
      name: 'Mark',
      before: { cueTicks: 40, wordIndex: null, drawDurationTicks: null },
      after: { cueTicks: 0, wordIndex: 0, drawDurationTicks: null },
    },
  ];

  /** @type {string[]} */
  const steps = [];
  const fetchImpl = async (path, init) => {
    assert.equal(path, '/api/projects/lesson/time-to-narration');
    assert.equal(init?.method, 'POST');
    assert.equal(/** @type {Record<string, string>} */ (init?.headers)?.['Content-Type'], 'application/json');
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.scenes, [
      { sceneId: 'scn_open', phrase: 'hello world again' },
      { sceneId: 'scn_close', phrase: null },
    ]);
    return ndjsonResponse([
      JSON.stringify({ type: 'progress', step: 'propose', scene: null }),
      JSON.stringify({ type: 'progress', step: 'fit', scene: 'scn_open' }),
      JSON.stringify({
        type: 'done',
        ok: true,
        project: after,
        proposal,
        overwrittenHandSet,
      }),
    ]);
  };

  const result = await postAnimateTimeToNarration(
    fetchImpl,
    'lesson',
    [
      { sceneId: 'scn_open', phrase: 'hello world again' },
      { sceneId: 'scn_close', phrase: null },
    ],
    (progress) => {
      steps.push(timeToNarrationProgressLabel(progress.step, progress.scene));
    },
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.project.scenes.map((scene) => scene.cueTicks), after.scenes.map((scene) => scene.cueTicks));
  assert.deepEqual(steps, [
    'Proposing starts and layer words…',
    'Fitting scene drawing into its narration window (scn_open)…',
  ]);
  assert.equal(projectNarrationWordCount(before), 3);
  assert.deepEqual(overwrittenHandSetNames(result.overwrittenHandSet), ['Mark (scn_open)']);
  assert.deepEqual(formatProposalSceneCue(proposal.scenes[0]), {
    id: 'scn_open',
    time: '0:00.00',
    setBy: 'First scene',
    openingText: 'word 0 “hello”',
  });
  assert.deepEqual(formatProposalObjectRow(proposal.scenes[0].objects[0], 'scn_open'), {
    sceneId: 'scn_open',
    name: 'Mark',
    word: 'word 0 “hello”',
    setBy: 'rule',
  });

  const doc = timeDocument();
  renderAnimateTimeToNarrationResult(doc, doc.resultRoot, {
    project: result.project,
    proposal: result.proposal,
    overwrittenHandSet: result.overwrittenHandSet,
  });
  const text = walk(doc.resultRoot).map((el) => el.textContent).join(' ');
  assert.match(text, /2 scenes matched/);
  assert.match(text, /Show details/);
  assert.equal(walk(doc.resultRoot).find((el) => el.tagName === 'details')?.open ?? false, false);
  assert.match(text, /Open/);
  assert.match(text, /Mark/);
  assert.match(text, /Hand-set timing replaced for Mark \(Open\)/);
  assert.match(text, /Mark \(Open\)/);
});

test('phrase-not-found shows the scene and the three nearest positions', async () => {
  const candidates = [
    { index: 4, text: 'bought', matchedWords: 2, of: 5, firstWordMatches: true, beforeSearch: false },
    { index: 11, text: 'So', matchedWords: 1, of: 5, firstWordMatches: true, beforeSearch: false },
    { index: 18, text: 'way', matchedWords: 1, of: 5, firstWordMatches: false, beforeSearch: false },
  ];
  const message = 'Scene scn_close: the phrase "So we bought our way out" is not in the narration. Best positions: word 4 "bought" (2 of 5 words in place); word 11 "So" (1 of 5 words in place); word 18 "way" (1 of 5 words in place).';
  const fetchImpl = async () => ndjsonResponse([
    JSON.stringify({
      type: 'error',
      ok: false,
      errors: [{
        code: 'phrase.not-found',
        path: '/scenes/1/phrase',
        message,
        candidates,
      }],
      stoppedAt: { step: 'propose', scene: null },
    }),
  ]);

  const result = await postAnimateTimeToNarration(
    fetchImpl,
    'lesson',
    [
      { sceneId: 'scn_open', phrase: 'hello world again' },
      { sceneId: 'scn_close', phrase: 'So we bought our way out' },
    ],
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.refused, true);
  assert.equal(result.code, 'phrase.not-found');
  assert.equal(result.sceneId, 'scn_close');
  assert.equal(result.message, message);
  assert.deepEqual(
    nearestPhrasePositions(result.candidates),
    [
      'word 4 “bought” (2 of 5 words)',
      'word 11 “So” (1 of 5 words)',
      'word 18 “way” (1 of 5 words)',
    ],
  );
  assert.equal(refusedTimingSceneId({
    errors: [{ message }],
    stoppedAt: { scene: null },
  }), 'scn_close');

  const doc = timeDocument();
  const beforeCues = sampleProject().scenes.map((scene) => scene.cueTicks);
  renderAnimateTimeToNarrationResult(doc, doc.resultRoot, {
    project: sampleProject(),
    refusal: {
      message: result.message,
      code: result.code,
      sceneId: result.sceneId,
      candidates: result.candidates,
    },
  });
  const text = walk(doc.resultRoot).map((el) => el.textContent).join(' ');
  assert.match(text, /Timing refused/);
  assert.match(text, /scn_close/);
  assert.match(text, /Nearest positions for Close/);
  assert.match(text, /word 4 “bought”/);
  assert.match(text, /word 11 “So”/);
  assert.match(text, /word 18 “way”/);
  assert.deepEqual(sampleProject().scenes.map((scene) => scene.cueTicks), beforeCues);
});

test('too-dense refusal names the scene and does not supply a project', async () => {
  const message = 'Scene scn_open needs more than 80% of its narration window to draw.';
  const fetchImpl = async () => ndjsonResponse([
    JSON.stringify({
      type: 'error',
      ok: false,
      errors: [{
        code: 'duration.too-dense',
        path: '/scenes/0',
        message,
      }],
      stoppedAt: { step: 'fit', scene: 'scn_open' },
    }),
  ]);
  const result = await postAnimateTimeToNarration(
    fetchImpl,
    'lesson',
    [{ sceneId: 'scn_open', phrase: 'hello world again' }],
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.code, 'duration.too-dense');
  assert.equal(result.sceneId, 'scn_open');
  assert.equal(result.message, message);
  assert.equal(result.project, undefined);
  assert.equal(
    animateTimeToNarrationErrorMessage({
      errors: [{ message }],
      stoppedAt: { scene: 'scn_open' },
    }),
    message,
  );

  const doc = timeDocument();
  renderAnimateTimeToNarrationResult(doc, doc.resultRoot, {
    refusal: {
      message: result.message,
      code: result.code,
      sceneId: result.sceneId,
    },
  });
  const text = walk(doc.resultRoot).map((el) => el.textContent).join(' ');
  assert.match(text, /scn_open/);
  assert.match(text, /80%/);
});

test('status helper clears and shows timing messages', () => {
  const status = { textContent: 'x', hidden: false };
  setAnimateTimeToNarrationStatus(status, '');
  assert.equal(status.textContent, '');
  assert.equal(status.hidden, false, 'The live region stays mounted when empty');
  setAnimateTimeToNarrationStatus(status, 'Timed the project to its narration.');
  assert.equal(status.textContent, 'Timed the project to its narration.');
  assert.equal(status.hidden, false);
});

test('the results table marks a picked word "picked" and a word from the rule "rule" (C154)', () => {
  const proposal = {
    scenes: [{
      id: 'scn_004',
      cue: { frame: 396, step: 'lead' },
      openingWord: { index: 17, text: 'So' },
      objects: [
        { layer: 'Desk', word: 19, text: 'built', set: 'plan' },
        { layer: 'Laptop', word: 17, text: 'So', set: 'rule' },
      ],
    }],
  };
  assert.equal(formatProposalObjectRow(proposal.scenes[0].objects[0], 'scn_004').setBy, 'picked');
  assert.equal(formatProposalObjectRow(proposal.scenes[0].objects[1], 'scn_004').setBy, 'rule');

  const doc = timeDocument();
  renderAnimateTimeToNarrationResult(doc, doc.resultRoot, { proposal, overwrittenHandSet: [] });
  const cells = walk(doc.resultRoot).filter((el) => el.tagName === 'TD' || el.textContent === 'picked' || el.textContent === 'rule');
  const text = cells.map((el) => el.textContent);
  assert.ok(text.includes('picked'), 'the picked row says picked');
  assert.ok(text.includes('rule'), 'the rule row says rule');
  assert.ok(!text.includes('plan'), 'no row says plan');
});


test('missing openings are named for the user and refused paths select the corresponding scene', () => {
  const project = sampleProject();
  project.scenes.push({ ...project.scenes[1], id: 'scn_middle', name: 'Middle' });
  const scenes = [
    { sceneId: 'scn_open', phrase: '' },
    { sceneId: 'scn_middle', phrase: null },
    { sceneId: 'scn_close', phrase: null },
  ];
  assert.equal(timeToNarrationDisabledReason(project, scenes), 'Choose a starting word for Open and Middle.');
  assert.equal(refusedTimingSceneId({ errors: [{ path: '/scenes/1/phrase' }] }, scenes), 'scn_middle');
  assert.equal(refusedTimingSceneId({ stoppedAt: { scene: 'scn_close' } }, scenes), 'scn_close');
  assert.equal(refusedTimingSceneId({ errors: [{ path: '/scenes/9/phrase' }] }, scenes), null);
});

test('a near-miss offer names the change and sends its identifier only after a click', async () => {
  const doc = timeDocument();
  const id = 'b'.repeat(64);
  const nearMissProposal = { kind: 'scene-start', sceneId: 'scn_first', layerId: 'lyr_a',
    nextSceneId: 'scn_next', beforeTicks: 1200, afterTicks: 1220, neededTicks: 500, availableTicks: 499 };
  const accepted = [];
  renderAnimateTimeToNarrationResult(doc, doc.resultRoot, {
    project: { scenes: [{ id: 'scn_next', name: 'Next scene' }] },
    refusal: { message: 'First scene: First drawing needs 0.833 s and 0.832 s is available.',
      nearMissProposal, nearMissId: id },
  }, undefined, (value) => accepted.push(value));
  const elements = walk(doc.resultRoot);
  assert.match(elements.map((element) => element.textContent).join(' '), /0.833 s.*0.832 s/);
  assert.match(elements.map((element) => element.textContent).join(' '), /Next scene would start one frame later/);
  assert.deepEqual(accepted, []);
  const button = elements.find((element) => element.textContent === 'Start Next scene one frame later and match');
  assert.ok(button);
  button.click();
  assert.deepEqual(accepted, [id]);
  const result = await postAnimateTimeToNarration(async (_path, init) => {
    assert.equal(JSON.parse(String(init?.body)).nearMissId, id);
    return ndjsonResponse([JSON.stringify({ type: 'error', errors: [{ code: 'anchor.too-short', message: 'Short' }],
      nearMissProposal, nearMissId: id })]);
  }, 'lesson', [{ sceneId: 'scn_first', phrase: 'First scene starts' }], undefined, undefined, undefined, id);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.deepEqual(result.nearMissProposal, nearMissProposal);
    assert.equal(result.nearMissId, id);
  }
});

test('an in-progress match explains why the button is unavailable', () => {
  const doc = timeDocument();
  renderAnimateTimeToNarration(doc, doc.root, sampleProject(), [
    { sceneId: 'scn_open', phrase: 'hello world again' },
    { sceneId: 'scn_close', phrase: null },
  ], { busy: true });
  const button = walk(doc.root).find((el) => el.id === 'animate-time-to-narration');
  const reason = walk(doc.root).find((el) => el.id === 'animate-time-to-narration-reason');
  assert.equal(button.disabled, true);
  assert.equal(button.getAttribute('aria-describedby'), 'animate-time-to-narration-reason');
  assert.match(reason?.textContent ?? '', /matching.*progress/i);
});

test('the adjacent result names saved scene and layer changes or confirms no timing changed', () => {
  const status = { textContent: '', hidden: false };
  setAnimateTimeToNarrationStatus(status, timeToNarrationChangedStatus([]));
  assert.equal(status.textContent, 'No timing changed.');
  setAnimateTimeToNarrationStatus(status, timeToNarrationChangedStatus([
    { field: 'scene-cue', sceneId: 'a', raw: '' },
    { field: 'layer-cue', sceneId: 'a', layerId: 'line', raw: '' },
  ]));
  assert.equal(status.textContent, '1 scene and 1 layer updated.');
  assert.equal(status.hidden, false);
});

test('a refused match and a cut offer identify that nothing was saved beside the action', () => {
  const status = { textContent: '', hidden: false };
  for (const refusal of [
    { message: 'The opening word was not found.' },
    { message: 'The incoming wipe cannot fit.', cutProposal: [{ sceneId: 'scn_next', cueTicks: 820, firstDrawTicks: 820, wordStartTicks: 810, previousEndTicks: 805 }], cutProposalId: 'a'.repeat(64) },
  ]) {
    const doc = timeDocument();
    renderAnimateTimeToNarrationResult(doc, doc.resultRoot, { project: { scenes: [{ id: 'scn_next', name: 'Next' }] }, refusal });
    setAnimateTimeToNarrationStatus(status, timeToNarrationRefusalStatus({ ...refusal, code: refusal.cutProposal ? 'cue.drawing-no-gap' : 'phrase.not-found' }));
    assert.match(status.textContent, /Timing refused.*Nothing has been saved/);
    assert.ok(walk(doc.resultRoot).some(el => el.textContent === 'Timing refused'));
    assert.ok(walk(doc.resultRoot).some(el => el.textContent.includes(refusal.cutProposal ? 'incoming wipe' : 'opening word')));
  }
});

test('match progress and status are adjacent to the action and announced', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const line = html.split('class="narration-match-line"')[1]?.split('id="animate-time-to-narration-result"')[0] ?? '';
  assert.match(line, /animate-time-to-narration-controls/);
  assert.match(line, /animate-time-to-narration-progress[^>]*aria-live="polite"/);
  assert.match(line, /animate-time-to-narration-status[^>]*aria-live="polite"/);
});

test('each refused match explains its reason and next action beside Match', () => {
  const cases = [
    [{ code: 'cue.drawing-no-gap', cutProposal: [{ sceneId: 'next' }], cutProposalId: 'a'.repeat(64) }, /wipe.*pen lift.*cannot fit/i, /select.*cuts.*use cuts and match/i],
    [{ code: 'cue.drawing-no-gap', nearMissProposal: { kind: 'scene-start' }, nearMissId: 'b'.repeat(64) }, /one frame/i, /review.*delay/i],
    [{ code: 'phrase.not-found', message: 'Opening phrase not found.' }, /phrase.*not found/i, /choose.*phrase.*match again/i],
    [{ code: 'phrase.out-of-order', message: 'Phrase out of order.' }, /out of order/i, /narration order.*match again/i],
    [{ code: 'transition.not-available', message: 'The cut proposal changed.' }, /cut proposal changed/i, /match again/i],
  ];
  for (const [refusal, reason, next] of cases) {
    const text = timeToNarrationRefusalStatus(refusal);
    assert.match(text, reason);
    assert.match(text, next);
    assert.match(text, /Nothing has been saved/);
  }
});

test('save failures and missing streams never claim that nothing was saved', async () => {
  for (const code of ['time.failed', 'history.unreadable', 'project.unwritable']) {
    const result = await postAnimateTimeToNarration(async () => ndjsonResponse([
      JSON.stringify({ type: 'error', errors: [{ code, message: 'Write failed' }] }),
    ]), 'lesson', []);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.uncertain, true, code);
      assert.match(timeToNarrationRefusalStatus(result), /reload.*check.*saved/i);
      assert.doesNotMatch(timeToNarrationRefusalStatus(result), /Nothing has been saved/);
    }
  }
  const missing = await postAnimateTimeToNarration(async () => new Response(null, { status: 200 }), 'lesson', []);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.uncertain, true);
});

test('waiting for pending timing edits is distinguishable from matching', () => {
  assert.match(timeToNarrationProgressLabel('waiting-for-edits', null), /waiting.*timing edits/i);
  assert.match(timeToNarrationProgressLabel(undefined, null), /matching to narration/i);
});

test('ready matching tells the editor what to do next without starting a match', () => {
  const doc = timeDocument();
  let matches = 0;
  renderAnimateTimeToNarration(doc, doc.root, sampleProject(), [
    { sceneId: 'scn_next', phrase: 'Next scene starts' },
  ], { onTime: () => { matches += 1; } });
  const elements = walk(doc.root);
  const prompt = elements.find((element) => element.id === 'animate-time-to-narration-next');
  assert.ok(prompt, 'ready matching must show the next step');
  assert.match(prompt.textContent, /match scene starts and layer words to narration/i);
  assert.equal(matches, 0, 'showing the prompt must not change timing');
  const action = elements.find((element) => element.id === 'animate-time-to-narration');
  assert.ok(action);
  assert.match(action.getAttribute('aria-describedby'), /animate-time-to-narration-next/);
  action.click();
  assert.equal(matches, 1);
});

test('readiness names the scene to fix and never treats an unsaved opening as ready', () => {
  const project = sampleProject();
  const missing = [{ sceneId: 'scn_open', phrase: '' }, { sceneId: 'scn_close', phrase: null }];
  assert.deepEqual(timeToNarrationReadiness(project, missing), {
    reason: 'Choose a starting word for Open.', sceneId: 'scn_open',
  });
  const ready = [{ sceneId: 'scn_open', phrase: 'hello world' }, { sceneId: 'scn_close', phrase: null }];
  assert.deepEqual(timeToNarrationReadiness(project, ready), { reason: '', sceneId: null });
  assert.match(timeToNarrationReadiness(project, ready, { sceneId: 'scn_open', saving: true }).reason, /finish saving/);
  assert.match(timeToNarrationReadiness(project, ready, { sceneId: 'scn_open', saving: false }).reason, /Save or discard/);
  assert.match(timeToNarrationReadiness(project, ready, { sceneId: 'scn_open', saving: false, uncertain: true }).reason, /reload the project/i);
  assert.match(timeToNarrationReadiness(sampleProject({ words: [] }), ready).reason, /Add narration words/);
  const doc = timeDocument();
  const selected = [];
  let matched = false;
  renderAnimateTimeToNarration(doc, doc.root, project, missing, {
    onSelectScene: (id) => selected.push(id), onTime: () => { matched = true; },
  });
  const elements = walk(doc.root);
  const link = elements.find((node) => node.id === 'animate-time-to-narration-scene');
  const action = elements.find((node) => node.id === 'animate-time-to-narration');
  assert.ok(link);
  assert.equal(link.textContent, 'Go to Open');
  assert.equal(action.disabled, true);
  link.click();
  assert.deepEqual(selected, ['scn_open']);
  assert.equal(matched, false);
});