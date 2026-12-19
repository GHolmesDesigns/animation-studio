import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneNavigationState, createSceneNavigation } from './scene-navigation.js';

test('scene navigation stops at boundaries and forgets scenes on project switch', () => {
  const scenes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(sceneNavigationState(scenes, 'a'), { index: 0, count: 3, previousId: null, nextId: 'b' });
  assert.deepEqual(sceneNavigationState(scenes, 'b'), { index: 1, count: 3, previousId: 'a', nextId: 'c' });
  assert.deepEqual(sceneNavigationState(scenes, 'c'), { index: 2, count: 3, previousId: 'b', nextId: null });
  assert.deepEqual(sceneNavigationState([], 'c'), { index: -1, count: 0, previousId: null, nextId: null });
  assert.deepEqual(sceneNavigationState([{ id: 'd' }], 'c'), { index: -1, count: 1, previousId: null, nextId: null });
});

test('controls select exactly one adjacent scene and retain boundary context', () => {
  class Element {
    constructor() { this.attributes = {}; this.events = {}; this.textContent = ''; }
    setAttribute(key, value) { this.attributes[key] = value; }
    addEventListener(key, fn) { this.events[key] = fn; }
  }
  const previous = new Element(), next = new Element(), position = new Element();
  const doc = { getElementById: (id) => ({ 'previous-scene': previous, 'next-scene': next,
    'scene-navigation-position': position })[id] };
  const scenes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const selected = [];
  const navigation = createSceneNavigation(doc, (id) => { selected.push(id); navigation.render(scenes, id); });
  navigation.render(scenes, 'a');
  assert.equal(previous.attributes['aria-disabled'], 'true');
  assert.match(position.textContent, /first scene/);
  previous.events.click();
  next.events.click();
  next.events.click();
  next.events.click();
  assert.deepEqual(selected, ['b', 'c']);
  assert.equal(next.attributes['aria-disabled'], 'true');
  assert.match(position.textContent, /last scene/);
  previous.events.click();
  assert.deepEqual(selected, ['b', 'c', 'b']);
  navigation.render([], null);
  previous.events.click();
  next.events.click();
  assert.deepEqual(selected, ['b', 'c', 'b']);
  assert.equal(position.textContent, 'No scene selected');
  assert.deepEqual(scenes, [{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
});
