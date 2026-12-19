import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneTimingView } from './scene-timing.js';
import { createTimingReceipt, matchedTimingChanges, timingChangeMessage, timingFieldId } from './timing-receipt.js';

function fixture() {
  return sceneTimingView({
    durationTicks: 6000, durationFrames: 300,
    narration: { words: [{ index: 2, text: 'Opening', startTicks: 1200 }] },
    scenes: [{ id: 's', name: 'Scene 3', cueTicks: 600, durationTicks: 5400, holdTicks: 300,
      layers: [{ id: 'l', name: 'Layer 3', stackIndex: 0 }],
      objectCues: [{ layerId: 'l', cueTicks: 1200, drawDurationTicks: 600, anchor: { wordIndex: 2 } }] }],
  });
}

function dom() {
  function element(tag) {
    const listeners = {};
    const node = {
      tag, children: [], attrs: {}, textContent: '', className: '', disabled: false, parent: null,
      get classList() { return { contains: (name) => this.className.split(' ').includes(name) }; },
      setAttribute(key, value) { this.attrs[key] = value; },
      addEventListener(type, listener) { (listeners[type] ??= []).push(listener); },
      append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } },
      insertBefore(child, before) {
        child.parent = this;
        const index = this.children.indexOf(before);
        if (index < 0) this.children.push(child);
        else this.children.splice(index, 0, child);
      },
      after(child) {
        const index = this.parent.children.indexOf(this);
        child.parent = this.parent;
        this.parent.children.splice(index + 1, 0, child);
      },
      remove() {
        if (!this.parent) return;
        const index = this.parent.children.indexOf(this);
        if (index >= 0) this.parent.children.splice(index, 1);
        this.parent = null;
      },
      click() { return Promise.all((listeners.click ?? []).map((listener) => listener())); },
    };
    return node;
  }
  const announcement = element('p');
  const root = element('div');
  const field = element('div');
  field.className = 'selected-item-field';
  field.append(element('label'), element('input'));
  root.append(field);
  return {
    root, field, announcement,
    doc: { createElement: element, getElementById: (id) => id === 'timing-announcement' ? announcement : null },
  };
}

test('saved timing messages name the item and its stored time or link', () => {
  const view = fixture();
  const edit = (field, layerId) => ({ field, sceneId: 's', layerId, raw: '' });
  assert.equal(timingChangeMessage(view, edit('scene-cue')), 'Scene 3 now starts at 0:01.00.');
  assert.equal(timingChangeMessage(view, edit('scene-hold')), 'Scene 3 now pauses for 0.5 s at the end.');
  assert.equal(timingChangeMessage(view, edit('layer-cue', 'l')), 'Layer 3 now starts at 0:03.00.');
  assert.equal(timingChangeMessage(view, edit('layer-duration', 'l')), 'Layer 3 drawing time is 1 s.');
  assert.equal(timingChangeMessage(view, edit('layer-anchor', 'l')), 'Layer 3 is now linked to Opening at 0:02.00.');
  assert.equal(timingChangeMessage(view, edit('phrase')), '');
  assert.equal(timingFieldId(edit('layer-cue', 'l')), 'selected-layer-cue-s-l-field');
});

test('a receipt is announced beside its field, replaces the prior receipt, and invokes Undo once', async () => {
  const { doc, root, field, announcement } = dom();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let calls = 0;
  let current;
  const receipt = createTimingReceipt(doc, async (isCurrent) => {
    calls += 1;
    current = isCurrent;
    await gate;
  });
  receipt.show(field, 'Layer 3 now starts at 0:03.00.');
  const first = field.children[1];
  const undo = first.children[1];
  assert.equal(announcement.textContent, 'Layer 3 now starts at 0:03.00. Undo available.');
  assert.equal(undo.attrs['aria-label'], 'Undo: Layer 3 now starts at 0:03.00.');
  const pending = undo.click();
  assert.equal(undo.disabled, true);
  await undo.click();
  assert.equal(calls, 1);
  assert.equal(current(), true);
  receipt.show(field, 'Layer 3 now starts at 0:04.00.');
  assert.equal(current(), false);
  assert.equal(first.parent, null);
  assert.equal(field.children.length, 3);
  release();
  await pending;
  receipt.clear();
  assert.equal(field.children.length, 2);
  assert.equal(announcement.textContent, '');
  assert.equal(root.children.length, 1);
});

test('a receipt can follow a status and an empty message leaves no Undo offer', () => {
  const { doc, root, field, announcement } = dom();
  const receipt = createTimingReceipt(doc, () => {});
  const status = doc.createElement('p');
  root.append(status);
  receipt.show(status, 'Scene 3 now starts at 0:01.00.');
  assert.equal(root.children[2].className, 'timing-receipt');
  receipt.show(field, '');
  assert.equal(root.children.length, 2);
  assert.equal(announcement.textContent, '');
});

test('matching reports a changed layer even when the scene starts are unchanged', () => {
  const before = fixture();
  const after = structuredClone(before);
  after.scenes[0].objectCues[0].cueTicks += 20;
  assert.deepEqual(matchedTimingChanges(before, after), [
    { field: 'layer-cue', sceneId: 's', layerId: 'l', raw: '' },
  ]);
  assert.deepEqual(matchedTimingChanges(before, before), []);
});

test('matching distinguishes scene changes, layer duration, and word links', () => {
  const before = fixture();
  const after = structuredClone(before);
  after.scenes[0].cueTicks += 20;
  after.scenes[0].objectCues[0].drawDurationTicks += 20;
  assert.deepEqual(matchedTimingChanges(before, after).map((edit) => edit.field), ['scene-cue', 'layer-duration']);
  after.scenes[0].cueTicks = before.scenes[0].cueTicks;
  after.scenes[0].objectCues[0].drawDurationTicks = before.scenes[0].objectCues[0].drawDurationTicks;
  after.scenes[0].objectCues[0].anchor.wordIndex = 3;
  assert.deepEqual(matchedTimingChanges(before, after).map((edit) => edit.field), ['layer-anchor']);
});

test('a history notice replaces the saved receipt and announces the actual step', () => {
  const { doc, field, announcement } = dom();
  const receipt = createTimingReceipt(doc, () => {});
  receipt.show(field, 'Scene 3 now starts at 0:01.00.');
  receipt.showNotice(field, 'Undone: Set scene start');
  assert.equal(field.children.length, 3);
  assert.equal(field.children[1].className, 'history-receipt');
  assert.equal(field.children[1].textContent, 'Undone: Set scene start');
  assert.equal(announcement.textContent, 'Undone: Set scene start');
  receipt.clear();
  assert.equal(field.children.length, 2);
  assert.equal(announcement.textContent, '');
});

test('only the history notice clears when work resumes, and a saved receipt retains its anchor', () => {
  const { doc, field, announcement } = dom();
  field.id = 'timing-field';
  const receipt = createTimingReceipt(doc, () => {});
  receipt.show(field, 'Scene 3 now starts at 0:01.00.');
  receipt.clearNotice();
  assert.equal(receipt.savedTargetId(), 'timing-field');
  assert.equal(field.children[1].className, 'timing-receipt');
  receipt.showNotice(field, 'Undone: Set scene start');
  receipt.clearNotice();
  assert.equal(field.children.length, 2);
  assert.equal(announcement.textContent, '');
  assert.equal(receipt.savedTargetId(), '');
});
