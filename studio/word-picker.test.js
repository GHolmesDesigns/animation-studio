
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWordPicker, wordPickerPosition, wordPickerUnavailable } from './word-picker.js';
import { openingWordRows } from './opening-word-list.js';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.attrs = {}; this.events = {}; this.scrollTop = 0; }
  setAttribute(key, value) { this.attrs[key] = value; }
  removeAttribute(key) { delete this.attrs[key]; }
  append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
  replaceChildren(...children) { this.children = children; }
  addEventListener(key, fn) { this.events[key] = fn; }
  focus() {}
  getBoundingClientRect() {
    const top = this.parent?.className === 'word-picker-words'
      ? 100 + this.parent.children.indexOf(this) * 24 - this.parent.scrollTop : 100;
    return { top, bottom: top + 24 };
  }
}
const doc = { createElement: (tag) => new Element(tag) };
const view = { narration: { sha256: 'fixture', words: [
  { index: 0, text: 'Hello,', startTicks: 0 },
  { index: 1, text: 'world!', startTicks: 600 },
  { index: 2, text: 'Again.', startTicks: 1200 },
  { index: 3, text: 'Next', startTicks: 1800 },
  { index: 4, text: 'words', startTicks: 2400 },
  { index: 5, text: 'start', startTicks: 3000 },
] }, scenes: [
  { id: 'a', name: 'Scene 1', cueTicks: 0, phrase: null },
  { id: 'b', name: 'Scene 2', cueTicks: 1800, phrase: null },
] };
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('changing scenes clears the selected word message without seeking or saving', async () => {
  const root = new Element('div'), seeks = [], saves = [];
  const picker = createWordPicker(doc, root, {
    onSeek: (frame) => seeks.push(frame),
    resolve: async () => ({ ok: true, phrase: 'Hello, world! Again.' }),
    onChoose: async (...args) => { saves.push(args); return { ok: true }; },
    onClosing: async () => ({ ok: true }),
    bounds: async (id) => ({ ok: true, afterIndex: id === 'a' ? -1 : 1, previousName: id === 'a' ? null : 'Scene 1' }),
  });
  picker.render(view, { sceneId: 'a', layerId: null });
  await flush();
  picker.select(0);
  await flush();
  assert.match(root.children[0].children[3].textContent, /Selected/);
  picker.render(view, { sceneId: 'b', layerId: null });
  await flush();
  assert.doesNotMatch(root.children[0].children[3].textContent, /Selected/);
  assert.deepEqual(seeks, [0]);
  assert.deepEqual(saves, []);
});

test('scene selection reveals the first word at its start and explains unavailable words before a click', async () => {
  const root = new Element('div'), seeks = [], saves = [];
  const picker = createWordPicker(doc, root, {
    onSeek: (frame) => seeks.push(frame),
    resolve: async () => ({ ok: true, phrase: 'Next words start' }),
    onChoose: async (...args) => { saves.push(args); return { ok: true }; },
    onClosing: async () => ({ ok: true }),
    bounds: async (id) => ({ ok: true, afterIndex: id === 'a' ? -1 : 1, previousName: id === 'a' ? null : 'Scene 1' }),
  });
  picker.render(view, { sceneId: 'b', layerId: null });
  await flush();
  const [summary, availability, list, note] = root.children[0].children;
  assert.equal(list.children[3].attrs['aria-current'], 'true');
  assert.equal(list.scrollTop, 69, 'The suggested word is brought into the list viewport');
  assert.equal(list.children[0].attrs['aria-disabled'], 'true');
  assert.match(list.children[0].attrs['aria-label'], /unavailable.*Scene 1/);
  assert.match(availability.textContent, /Scene 1/);
  assert.equal(list.children[3].attrs['aria-disabled'], 'false');
  list.children[0].events.focus();
  assert.match(note.textContent, /Scene 1/);
  list.children[0].events.click();
  assert.deepEqual(seeks, []);
  assert.deepEqual(saves, []);
  assert.equal(list.children[3].attrs['aria-pressed'], 'false', 'A suggestion does not select or save');
  list.children[3].events.click();
  await flush();
  assert.match(note.textContent, /Selected “Next”/);
  assert.deepEqual(seeks, [90]);
  assert.deepEqual(saves, []);
  list.children[0].events.click();
  assert.equal(list.children[3].attrs['aria-pressed'], 'false', 'An unavailable word clears the old selection');
  assert.equal(root.children[0].children[4].disabled, true, 'The old choice cannot be saved accidentally');
});

test('the position uses the next spoken word and preserves punctuation through a save', () => {
  assert.equal(wordPickerPosition(view.narration.words, 601), 2);
  assert.equal(wordPickerPosition(view.narration.words, 600), 1);
  assert.equal(wordPickerPosition(view.narration.words, 4000), null);
  assert.match(wordPickerUnavailable(0, 0, 6, { ok: true, afterIndex: 1, previousName: 'Scene 1' }), /Scene 1/);
  assert.match(wordPickerUnavailable(4, 4, 6, { ok: true, afterIndex: -1 }), /Too few/);
  const word = view.narration.words[0].text;
  const saved = openingWordRows([{ id: 'a', name: 'Scene 1', phrase: word + ' world! Again.' }]);
  assert.equal(saved[0].word, word, 'The saved opening displays the same punctuation as the picker');
});

test('an old boundary response cannot enable words in a newly selected scene', async () => {
  let finish;
  const root = new Element('div');
  const picker = createWordPicker(doc, root, {
    onSeek() {}, resolve: async () => ({ ok: true }), onChoose: async () => ({ ok: true }),
    onClosing: async () => ({ ok: true }),
    bounds: (id) => id === 'a' ? new Promise((resolve) => { finish = resolve; })
      : Promise.resolve({ ok: false, message: 'Choose Scene 1 first.' }),
  });
  picker.render(view, { sceneId: 'a', layerId: null });
  picker.render(view, { sceneId: 'b', layerId: null });
  await flush();
  finish({ ok: true, afterIndex: -1 });
  await flush();
  assert.equal(root.children[0].children[2].children[3].attrs['aria-disabled'], 'true');
  assert.match(root.children[0].children[1].textContent, /Scene 1/);
});

test('scene selection reopens the picker while unrelated renders preserve a manual collapse', async () => {
  const root = new Element('div');
  const picker = createWordPicker(doc, root, {
    onSeek() {}, resolve: async () => ({ ok: true }), onChoose: async () => ({ ok: true }),
    onClosing: async () => ({ ok: true }), bounds: async () => ({ ok: true, afterIndex: -1 }),
  });
  picker.render(view, { sceneId: 'a', layerId: null });
  await flush();
  const details = root.children[0];
  details.open = false;
  picker.render(view, { sceneId: 'a', layerId: null });
  assert.equal(details.open, false, 'An unrelated render respects the manual collapse');
  picker.revealScene();
  assert.equal(details.open, true, 'Reselecting the same scene reveals the word list');
  details.open = false;
  picker.render(view, { sceneId: 'b', layerId: null });
  await flush();
  assert.equal(details.open, true, 'Selecting another scene reveals its opening word');
  assert.equal(details.children[2].children[3].attrs['aria-current'], 'true');
});

test('a changed preceding phrase rechecks a selected word before allowing a save', async () => {
  const root = new Element('div');
  let allowed = true, checks = 0;
  const picker = createWordPicker(doc, root, {
    onSeek() {}, resolve: async () => { checks++; return allowed ? { ok: true, phrase: 'Next words start' }
      : { ok: false, message: 'Check the previous scene.' }; },
    onChoose: async () => ({ ok: true }), onClosing: async () => ({ ok: true }),
    bounds: async () => ({ ok: true, afterIndex: -1 }),
  });
  picker.render(view, { sceneId: 'b', layerId: null });
  await flush();
  picker.select(3);
  await flush();
  assert.equal(root.children[0].children[4].disabled, false);
  allowed = false;
  const changed = { ...view, scenes: view.scenes.map((scene) => scene.id === 'a' ? { ...scene, phrase: 'Changed words here' } : scene) };
  picker.render(changed, { sceneId: 'b', layerId: null });
  await flush();
  assert.equal(checks, 2);
  assert.equal(root.children[0].children[4].disabled, true);
  assert.match(root.children[0].children[3].textContent, /previous scene/);
});
test('a saved opening stays marked after selecting another scene and undo restores the start mark', async () => {
  const root = new Element('div');
  const saved = { ...view, scenes: view.scenes.map(s => s.id === 'b' ? { ...s, phrase: 'words start again' } : s) };
  const before = structuredClone(saved);
  const picker = createWordPicker(doc, root, {
    onSeek() {}, resolve: async () => ({ ok: true }), onChoose: async () => ({ ok: true }),
    onClosing: async () => ({ ok: true }),
    bounds: async (id) => ({ ok: true, afterIndex: -1, savedWordIndex: id === 'b' ? 4 : null }),
  });
  picker.render(saved, { sceneId: 'b', layerId: null });
  await flush();
  picker.render(saved, { sceneId: 'a', layerId: null });
  await flush();
  picker.render(saved, { sceneId: 'b', layerId: null });
  await flush();
  const list = root.children[0].children[2];
  assert.equal(list.children[4].attrs['aria-current'], 'true', 'The saved word is marked');
  assert.match(list.children[4].attrs['aria-label'], /Saved opening word/);
  assert.equal(list.children[3].attrs['aria-current'], undefined, 'The current-start word is unmarked');
  assert.match(root.children[0].children[3].textContent, /words.*0:04.00.*match to narration/i);
  assert.deepEqual(saved, before, 'Selection must not change the saved project');
  picker.render(view, { sceneId: 'b', layerId: null });
  await flush();
  assert.equal(list.children[4].attrs['aria-current'], undefined, 'Undo removes the saved mark');
  assert.equal(list.children[3].attrs['aria-current'], 'true');
});
test('a valid scene choice names the next missing opening before it is saved', async () => {
  const root = new Element('div'), saves = [];
  const picker = createWordPicker(doc, root, {
    onSeek() {}, resolve: async () => ({ ok: true, phrase: 'Hello world Again.' }),
    onChoose: async (...args) => { saves.push(args); return { ok: true }; },
    onClosing: async () => ({ ok: true }), bounds: async () => ({ ok: true, afterIndex: -1 }),
  });
  picker.render(view, { sceneId: 'a', layerId: null });
  await flush();
  picker.select(0);
  await flush();
  assert.match(root.children[0].children[4].textContent, /Save & next.*Scene 2/);
  assert.deepEqual(saves, [], 'Choosing a word alone must not save');
});
test('a refused save stays on the scene and a late save cannot change a new selection', async () => {
  const root = new Element('div');
  let finish, calls = 0;
  const picker = createWordPicker(doc, root, {
    onSeek() {}, resolve: async () => ({ ok: true, phrase: 'Hello world Again.' }),
    onChoose: async () => { calls++; return await new Promise((resolve) => { finish = resolve; }); },
    onClosing: async () => ({ ok: true }), bounds: async () => ({ ok: true, afterIndex: -1 }),
  });
  picker.render(view, { sceneId: 'a', layerId: null }); await flush();
  picker.select(0); await flush();
  const pending = root.children[0].children[4].events.click();
  assert.equal(calls, 1);
  picker.render(view, { sceneId: 'b', layerId: null }); await flush();
  picker.select(3); await flush();
  finish({ ok: false, message: 'Save refused.' }); await pending;
  assert.match(root.children[0].children[3].textContent, /Selected “Next”/);
  assert.equal(root.children[0].children[4].disabled, false, 'An old save cannot disable the new scene');
  const refused = root.children[0].children[4].events.click();
  finish({ ok: false, message: 'Save refused.' }); await refused;
  assert.match(root.children[0].children[3].textContent, /Save refused.*Check the saved opening.*Reload the project/);
  assert.equal(calls, 2);
});

test('a blocked scene offers a direct link to the earlier scene', async () => {
  const root = new Element('div'), selected = [];
  const picker = createWordPicker(doc, root, {
    onSeek() {}, resolve: async () => ({ ok: true }), onChoose: async () => ({ ok: true }),
    onClosing: async () => ({ ok: true }), onSelectScene: (id) => selected.push(id),
    bounds: async () => ({ ok: false, message: 'Choose a starting word for Scene 1 first.', blockedSceneId: 'a' }),
  });
  picker.render(view, { sceneId: 'b', layerId: null }); await flush();
  const availability = root.children[0].children[1], link = availability.children.at(-1);
  assert.match(availability.textContent, /Scene 1 first/);
  assert.equal(link.textContent, 'Go to Scene 1');
  link.events.click();
  assert.deepEqual(selected, ['a']);
});

test('a layer-word refusal keeps its layer-specific message', async () => {
  const root = new Element('div');
  const picker = createWordPicker(doc, root, {
    onSeek() {}, resolve: async () => ({ ok: true }),
    onChoose: async () => ({ ok: false, message: 'Layer word could not be saved.' }),
    onClosing: async () => ({ ok: true }), bounds: async () => ({ ok: true }),
  });
  picker.render(view, { sceneId: 'a', layerId: 'layer' }); await flush();
  picker.select(0); await flush();
  await root.children[0].children[4].events.click();
  assert.match(root.children[0].children[3].textContent, /Layer word could not be saved/);
  assert.doesNotMatch(root.children[0].children[3].textContent, /opening|Reload/);
});
