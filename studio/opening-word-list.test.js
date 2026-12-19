import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openingWordRows, closingSceneId, createOpeningWordList } from './opening-word-list.js';

const scenes = [
  { id: 'a', name: 'Scene 1', phrase: 'Amber marks the' },
  { id: 'b', name: 'Scene 2', phrase: null },
  { id: 'c', name: 'Scene 3', phrase: null },
  { id: 'd', name: 'Scene 4', phrase: null },
];

test('saved words, the next choice, blocked rows and a closing scene are explained before selection', () => {
  const rows = openingWordRows(scenes, 'd');
  assert.deepEqual(rows.map(({ word, next, blocked }) => ({ word, next, blocked })), [
    { word: 'Amber', next: false, blocked: '' },
    { word: 'Choose a word', next: true, blocked: '' },
    { word: 'Choose a word', next: false, blocked: 'Choose Scene 2 first' },
    { word: 'No words (closing scene)', next: false, blocked: 'Choose Scene 2 first' },
  ]);
  const changed = scenes.map((scene) => scene.id === 'b' ? { ...scene, phrase: 'Violet marks the' } : scene);
  assert.equal(openingWordRows(changed)[2].next, true);
  assert.equal(openingWordRows(changed)[3].blocked, 'Choose Scene 3 first');
  assert.equal(scenes[1].phrase, null, 'Computing rows must not write the project');
});

test('selecting a row only requests scene selection and displays the saved word', () => {
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.attributes = {}; this.events = {}; }
    setAttribute(k, v) { this.attributes[k] = v; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    addEventListener(k, fn) { this.events[k] = fn; }
  }
  const doc = { createElement: (tag) => new Element(tag) };
  const root = new Element('div'), selected = [], original = structuredClone(scenes);
  const list = createOpeningWordList(doc, root, (id) => selected.push(id));
  list.render(scenes, 'a');
  const buttons = root.children[0].children.map((li) => li.children[0]);
  assert.equal(buttons[0].children[1].textContent, 'Amber');
  assert.equal(buttons[1].attributes['aria-current'], 'step');
  assert.equal(buttons[2].children[2].textContent, 'Choose Scene 2 first');
  buttons[2].events.click();
  assert.deepEqual(selected, ['c']);
  assert.deepEqual(scenes, original);
});

test('the last spoken scene needs a word until it is marked closing or starts after speech', () => {
  const view = { scenes: [{ id: 'a', phrase: 'Amber marks the', cueTicks: 0 },
    { id: 'b', phrase: null, cueTicks: 600 }], narration: { words: [
      { text: 'spoken', endTicks: 900 }, { text: '[MUSIC]', endTicks: 2000 }
    ] } };
  assert.equal(closingSceneId(view), null);
  assert.equal(openingWordRows(view.scenes)[1].next, true);
  assert.equal(closingSceneId(view, 'b'), 'b');
  view.scenes[1].cueTicks = 890;
  assert.equal(closingSceneId(view), 'b', 'Frame rounding after speech is allowed');
  view.scenes[1].phrase = 'spoken words here';
  assert.equal(closingSceneId(view, 'b'), null, 'A saved word takes precedence');
});
test('scene entries expose their number and selected state for direct navigation', () => {
  class Element {
    constructor() { this.children = []; this.dataset = {}; this.attributes = {}; }
    setAttribute(k, v) { this.attributes[k] = v; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    addEventListener() {}
  }
  const doc = { createElement: () => new Element() };
  const root = new Element();
  createOpeningWordList(doc, root, () => {}).render(scenes.map((scene, index) => ({ ...scene, name: ['Amber', 'Violet', 'Silver', 'Copper'][index] })), 'c');
  const buttons = root.children[0].children.map((li) => li.children[0]);
  assert.equal(buttons[2].children[0].textContent, '3. Silver');
  assert.equal(buttons[2].attributes['aria-pressed'], 'true');
});
