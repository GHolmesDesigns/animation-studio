// Run the seven editor timing tasks in a disposable Chrome profile.
// Exit 1 for any invisible control, incorrect saved result or stale known failure.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createStudioServer } from '../src/studio/http.js';
import { createEditorTaskFixture, SCENE_IDS, SCENE_NAMES, SCENE_TICKS } from './editor-task-fixture.mjs';
import { openTaskBrowser, until } from './editor-task-browser.mjs';
import { classifyEditorTask } from './editor-task-results.mjs';
import { checkMatchedSceneTiming, playbackAdvanced } from './editor-task-timing.mjs';
import { layerFinishedFrame, sceneFinishedBoundaryFrame, sceneTimingView } from '../studio/scene-timing.js';
import { formatMoment } from '../studio/time.js';
import { ProjectSession } from '../src/project/index.js';
import { objectsScene } from '../src/project/testing/pen-wait-scenes.js';

// Remove a task only when its controls become visible without scrolling.
const KNOWN_VISIBILITY_FAILURES = new Set([]);

function fingerprint(root) {
  const files = {};
  function visit(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else files[relative(root, path).replaceAll('\\', '/')] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  }
  visit(root);
  return files;
}

const root = mkdtempSync(join(tmpdir(), 'studio-editor-tasks-'));
// Keep the studio preview cache and browser temporary files under this run.
process.env.TEMP = root; process.env.TMP = root; process.env.TMPDIR = root;
let studio, browser;
const results = [];
let fixtureUnchanged = false;
try {
  const originalRoot = join(root, 'fixture');
  const { project: original, audioKind } = createEditorTaskFixture(originalRoot);
  const before = fingerprint(originalRoot);
  const projects = join(root, 'projects');
  mkdirSync(projects);
  process.env.STUDIO_PROJECTS_DIR = projects;
  const copy = join(projects, 'check');
  cpSync(original, copy, { recursive: true });
  const boundaryArt = join(root, 'boundary-art');
  mkdirSync(boundaryArt);
  const boundaryScene = objectsScene(boundaryArt, [{ id: 'lyr_a', name: 'Line', ticks: 300 }],
    { sceneId: 'scn_a', name: 'Boundary scene' });
  const boundarySession = new ProjectSession();
  assert.equal(boundarySession.create('boundary', 'Boundary', [{ scene: boundaryScene, cueTicks: 0 }]).ok, true);
  const boundaryEnd = boundarySession.project.scenes[0].timeline.durationFrames;
  const boundaryDir = join(projects, 'boundary');
  assert.equal(boundarySession.save(boundaryDir).ok, true);
  const boundaryBefore = fingerprint(boundaryDir);
  const disk = () => JSON.parse(readFileSync(join(copy, 'project.json'), 'utf8'));
  const readWhen = async (predicate, description) => until(() => {
    let project;
    try { project = disk(); } catch { return false; }
    return predicate(project) ? project : false;
  }, description);

  studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir: projects,
    proposalsDir: join(root, 'proposals'), handDir: join(root, 'no-hand'), handPath: null,
    speech: { env: {}, runFilter: () => { throw Error('Provider calls are disabled.'); } } });
  const { port } = await studio.listen();
  const base = 'http://127.0.0.1:' + port;
  browser = await openTaskBrowser(root, base);
  // Hold preview responses during the history test to exercise edits made
  // while a restored picture is still being prepared.
  await browser.send('Page.addScriptToEvaluateOnNewDocument', { source:
    "(() => { const original=window.fetch.bind(window); let release; " +
    "const gate=new Promise(resolve => { release=resolve; }); " +
    "window.holdTaskPreview=false; window.heldTaskPreviews=0; " +
    "window.matchRequests=0; window.holdTaskMatch=false; window.holdTaskUndo=false; window.holdTaskPanelSave=false; window.completedTaskPanelSaves=0; " +
    "window.releaseTaskMatch=()=>{window.holdTaskMatch=false;window.matchRelease?.();}; " +
    "window.releaseTaskUndo=()=>{window.holdTaskUndo=false;window.undoRelease?.();}; " +
    "window.releaseTaskPreview=()=>{window.holdTaskPreview=false;release();}; " +
    "window.fetch=async (...args)=>{if(window.holdTaskPreview && /\\/preview\\?/.test(String(args[0]))) {" +
    "window.heldTaskPreviews++;await gate;} const path=String(args[0]); " +
    "if(path.endsWith('/time-to-narration')){window.matchRequests++;if(window.holdTaskMatch)await new Promise(r=>window.matchRelease=r);} " +
    "if(path.endsWith('/history/undo')&&window.holdTaskUndo)await new Promise(r=>window.undoRelease=r); " +
    "if(path.endsWith('/timing/timeline-drag')&&window.holdTaskPanelSave)await new Promise(r=>window.panelSaveRelease=r); " +
    "if(path.endsWith('/timing/scene-phrase')&&window.guidedMode==='refuse')return new Response(JSON.stringify({ok:false,errors:[{message:'Synthetic refusal.'}]}),{status:409}); " +
    "if(window.timingProbe&&path.includes('/timing/')&&args[1]?.method==='POST'){window.timingPosts=(window.timingPosts||0)+1;if(window.timingMode==='refuse')return new Response(JSON.stringify({ok:false,errors:[{message:'Synthetic timing refusal.'}]}),{status:409,headers:{'content-type':'application/json'}});const response=await original(...args);if(window.timingMode==='hold')await new Promise(r=>window.timingRelease=r);if(window.timingMode==='uncertain')throw Error('Synthetic connection lost.');return response;} " +
    "const response=await original(...args);if(path.endsWith('/time-to-narration')&&window.uncertainTaskMatch){await response.arrayBuffer();throw Error('Synthetic connection lost.');}if(path.endsWith('/history/redo')&&window.holdTaskRedo)await new Promise(r=>window.redoRelease=r);if(path.endsWith('/timing/scene-phrase')&&window.guidedMode==='uncertain')throw Error('Synthetic connection lost.');if(path.endsWith('/timing/scene-phrase')&&window.guidedMode==='hold'){await new Promise(r=>window.releaseGuided=()=>{window.guidedMode='';r()});window.guidedFinished=true;}if(path.endsWith('/timing/timeline-drag'))window.completedTaskPanelSaves++;return response;}; })();"
  });
  await browser.navigate(base + '/projects/check?mode=animate');
  const evaluate = browser.evaluate;
  await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 8 && !!document.querySelector('[data-word-index=\"0\"]')"), 'editor fixture');
  await until(() => evaluate("document.querySelector('#preview-frame')?.naturalWidth > 0"), 'preview');

  let task;
  function selectorCode(selector) { return 'document.querySelector(' + JSON.stringify(selector) + ')'; }
  async function control(selector, action) {
    const entry = await evaluate('(() => {const e=' + selectorCode(selector) + ';return e ? {' +
      'label:e.getAttribute("aria-label") || (e.labels?.[0]?.textContent) || e.textContent?.trim() || e.id,' +
      'disabled:!!e.disabled, visibility:window.measureTaskVisibility(' + JSON.stringify(selector) + ')} : null})()');
    if (!entry) throw Error('Missing control ' + selector);
    task.controls.push({ selector, action, label: entry.label, ...entry.visibility });
    if (entry.disabled && action !== 'read') throw Error('Disabled control ' + selector);
    return entry.visibility;
  }
  async function click(selector, focus = false) {
    const visibility = await control(selector, focus ? 'focus' : 'click');
    task.clicks++;
    if (visibility.visible) {
      const { left, right, top, bottom } = visibility.rect;
      const point = { x: (left + right) / 2, y: (top + bottom) / 2 };
      await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    } else {
      // Continue the diagnostic without scrolling. This is never counted as a visible interaction.
      task.diagnosticClicks++;
      await evaluate(selectorCode(selector) + (focus ? '.focus({preventScroll:true})' : '.click()'));
    }
  }
  async function key(key, code, virtualKey, modifiers = 0, text) {
    task.keys.push((modifiers === 2 ? 'Ctrl+' : '') + key);
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: virtualKey,
      modifiers, ...(text === undefined ? {} : { text, unmodifiedText: text }) });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: virtualKey, modifiers });
  }
  async function edit(selector, value) {
    await click(selector, true);
    await key('a', 'KeyA', 65, 2);
    for (const ch of value) {
      if (ch === '.') await key('.', 'Period', 190, 0, '.');
      else await key(ch, 'Digit' + ch, ch.charCodeAt(0), 0, ch);
    }
    await key('Enter', 'Enter', 13, 0, '\r');
  }
  async function selectScene(index) {
    await click('#timeline-scene-' + SCENE_IDS[index]);
    await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === " + JSON.stringify(SCENE_NAMES[index])),
      'selection of ' + SCENE_NAMES[index]);
  }
  async function checkPicture(selector, frame, sceneId, projectId = 'check') {
    const time = formatMoment(frame * 20);
    await until(() => evaluate('(() => { const image = document.querySelector(' + JSON.stringify(selector) + ');'
      + 'return !!image && !image.hidden && image.naturalWidth > 0 && image.alt.endsWith(' + JSON.stringify(time) + ')'
      + ' && document.querySelector("#preview-updating")?.hidden; })()'), 'picture at ' + time);
    const same = await evaluate('(async () => {'
      + 'const shown = document.querySelector(' + JSON.stringify(selector) + ');'
      + 'const response = await fetch("/api/projects/' + projectId + '/preview?frame=' + frame + '&format=png&scene=' + encodeURIComponent(sceneId) + '");'
      + 'if (!response.ok) return false; const expected = await createImageBitmap(await response.blob());'
      + 'const pixels = (image) => { const canvas = document.createElement("canvas");'
      + 'canvas.width = image.naturalWidth || image.width; canvas.height = image.naturalHeight || image.height;'
      + 'const ctx = canvas.getContext("2d"); ctx.drawImage(image, 0, 0);'
      + 'return ctx.getImageData(0, 0, canvas.width, canvas.height).data; };'
      + 'const a = pixels(shown), b = pixels(expected); expected.close();'
      + 'return a.length === b.length && a.every((v, i) => v === b[i]); })()');
    assert.equal(same, true, selector + ' must match the selected scene picture at ' + time);
    return { frame, time, pixelsMatch: same };
  }
  async function run(id, name, action) {
    task = { id, name, controls: [], clicks: 0, diagnosticClicks: 0, keys: [], saved: null, error: null };
    const start = performance.now();
    try { task.saved = await action(); } catch (error) { task.error = error instanceof Error ? error.message : String(error); }
    task.elapsedMs = Math.round(performance.now() - start);
    task.visibilityFailures = task.controls.filter((item) => !item.visible).length;
    Object.assign(task, classifyEditorTask(task, KNOWN_VISIBILITY_FAILURES));
    results.push(task);
  }

  await browser.navigate(base + '/projects/boundary?mode=animate');
  await until(() => evaluate('!!document.querySelector("#selected-layer-lyr_a")'), 'boundary layer');
  await evaluate('document.querySelector("#selected-layer-lyr_a").click()');
  await until(() => evaluate('Number(document.querySelector("#scrub").value) === ' + boundaryEnd
    + ' && document.querySelector("#preview-scene-status").textContent.includes("Completed scene inspection")'), 'completed boundary');
  const boundaryPicture = await checkPicture('#preview-frame', boundaryEnd, 'scn_a', 'boundary');
  await evaluate('document.querySelector("#btn-step-back").click()');
  await until(() => evaluate('Number(document.querySelector("#scrub").value) === ' + (boundaryEnd - 1)
    + ' && document.querySelector("#preview-scene-status").hidden'), 'step back to video');
  await checkPicture('#preview-frame', boundaryEnd - 1, 'scn_a', 'boundary');
  await evaluate('document.querySelector("#selected-layer-lyr_a").click()');
  await until(() => evaluate('Number(document.querySelector("#scrub").value) === ' + boundaryEnd), 'boundary again');
  await evaluate('document.querySelector("#btn-play").click()');
  await until(() => evaluate('document.querySelector("#preview-scene-status").hidden'
    + ' && Number(document.querySelector("#scrub").value) < ' + boundaryEnd), 'play returns to video');
  assert.deepEqual(fingerprint(boundaryDir), boundaryBefore, 'Boundary inspection must not write project files');
  await browser.navigate(base + '/projects/check?mode=animate');
  await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 8"), 'walkthrough restored');

  // Check the transport's accessibility tree and read-only keyboard/playback behavior.
  const readoutBefore = fingerprint(copy);
  const readoutHistory = async () => (await (await fetch(base + '/api/projects/check/history')).json()).undoCount;
  const readoutUndo = await readoutHistory();
  const ax = await browser.send('Accessibility.getFullAXTree');
  const names = ax.nodes.map((node) => node.name?.value ?? '');
  assert.ok(names.some((name) => name.includes('Current time:')), 'Current time is exposed to accessibility tools');
  assert.ok(names.some((name) => name.includes('Video length:')), 'Video length is exposed to accessibility tools');
  assert.equal(await evaluate("document.querySelector('#frame-readout').getAttribute('aria-live')"), 'off');
  await evaluate("document.querySelector('#btn-step-forward').focus()");
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate("document.activeElement?.id"), 'scrub', 'Keyboard reaches the time control');
  assert.equal(await evaluate("document.activeElement?.matches(':focus-visible')"), true, 'Keyboard focus is visible');
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  await until(() => evaluate("document.querySelector('#current-time-value').textContent !== '0:00.00'"), 'keyboard time change');
  await evaluate("document.querySelector('#btn-play').click()");
  await until(() => evaluate("document.querySelector('#btn-play').textContent === 'Pause'"), 'read-only playback');
  await evaluate("document.querySelector('#btn-play').click()");
  assert.deepEqual(fingerprint(copy), readoutBefore, 'Viewing and playback leave saved files unchanged');
  assert.equal(await readoutHistory(), readoutUndo, 'Viewing and playback leave history unchanged');
  await browser.navigate(base + '/projects/check?mode=animate');
  await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 8 && document.querySelector('#current-time-value')?.textContent === '0:00.00'"), 'readout reset');

  // Scene navigation uses selection only, including when opening words are missing.
  const navigationBefore = fingerprint(copy);
  const navigationHistory = async (id) => (await (await fetch(base + '/api/projects/' + id + '/history')).json()).undoCount;
  const navigationUndo = await navigationHistory('check');
  assert.equal(disk().scenes[0].phrase, null, 'The first opening is initially missing');
  assert.equal(await evaluate("document.querySelector('#previous-scene').getAttribute('aria-disabled')"), 'true');
  assert.match(await evaluate("document.querySelector('#scene-navigation-position').textContent"), /Scene 1.*first scene/);
  assert.equal((await evaluate("window.measureTaskVisibility('#scene-navigation-position')")).visible, true, 'Boundary context is visible');
  await evaluate("document.querySelector('#next-scene').focus()");
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === 'Violet'"), 'next scene');
  assert.equal(await evaluate("document.activeElement?.id"), 'next-scene', 'Navigation keeps keyboard focus');
  assert.equal(await evaluate("document.activeElement?.matches(':focus-visible')"), true, 'Keyboard focus is visible');
  // Real pointer clicks at one fixed point must advance through successive scenes.
  const nextPoint = await evaluate("(() => {const r=document.querySelector('#next-scene').getBoundingClientRect();" +
    "return {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2};})()");
  for (let i = 2; i < SCENE_NAMES.length; i++) {
    const hit = await evaluate("document.elementFromPoint(" + nextPoint.x + ',' + nextPoint.y + ")?.id");
    assert.equal(hit, 'next-scene', 'Next remains under the pointer after each selection');
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...nextPoint, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...nextPoint, button: 'left', clickCount: 1 });
    await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === " + JSON.stringify(SCENE_NAMES[i])), 'pointer next scene');
  }
  await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === 'Scarlet'"), 'last scene');
  assert.equal(await evaluate("document.querySelector('#next-scene').getAttribute('aria-disabled')"), 'true');
  assert.match(await evaluate("document.querySelector('#scene-navigation-position').textContent"), /Scene 8.*last scene/);
  assert.equal((await evaluate("window.measureTaskVisibility('#scene-navigation-position')")).visible, true, 'Boundary context is visible');
  assert.equal(await evaluate("document.querySelector('#timeline-scene-scn_008').getAttribute('aria-pressed')"), 'true');
  await until(() => evaluate("Number(document.querySelector('#scrub').value) === " + (disk().scenes[7].cueTicks / 20)), 'last scene preview');
  await evaluate("document.querySelector('#previous-scene').click()");
  await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === 'Purple'"), 'previous scene');
  await evaluate("document.querySelector('#opening-word-list').style.maxHeight='60px'; document.querySelector('.opening-word-row[data-scene-id=scn_008]').click()");
  await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === 'Scarlet'"), 'direct scene with missing openings');
  assert.equal(await evaluate("(() => {const r=document.querySelector('#opening-word-list').getBoundingClientRect();" +
    "const b=document.querySelector('.opening-word-row[aria-pressed=true]').getBoundingClientRect();return b.top >= r.top && b.bottom <= r.bottom;})()"), true, 'Selected entry is scrolled into view');
  await evaluate("document.querySelector('#opening-word-list').style.maxHeight=''");
  assert.deepEqual(fingerprint(copy), navigationBefore, 'Navigation leaves project files unchanged');
  assert.equal(await navigationHistory('check'), navigationUndo, 'Navigation leaves history unchanged');
  await browser.navigate(base + '/projects/boundary?mode=animate');
  await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === 'Boundary scene'"), 'single scene project');
  assert.equal(await evaluate("document.querySelector('#previous-scene').getAttribute('aria-disabled')"), 'true');
  assert.equal(await evaluate("document.querySelector('#next-scene').getAttribute('aria-disabled')"), 'true');
  assert.deepEqual(fingerprint(boundaryDir), boundaryBefore, 'Project switch leaves other project unchanged');
  await browser.navigate(base + '/projects/check?mode=animate');
  await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 8"), 'navigation reset');
  assert.deepEqual(fingerprint(copy), navigationBefore, 'Switching back leaves project unchanged');
  assert.equal(await navigationHistory('check'), navigationUndo, 'Switching projects leaves history unchanged');


  await run('C219', 'Save and continue through opening words', async () => {
    const guided = join(projects, 'guided-check');
    cpSync(original, guided, { recursive: true });
    const guidedFile = join(guided, 'project.json');
    const guidedDisk = () => JSON.parse(readFileSync(guidedFile, 'utf8'));
    const history = () => navigationHistory('guided-check');
    const initial = fingerprint(guided);
    const initialUndo = await history();
    await browser.navigate(base + '/projects/guided-check?mode=animate');
    const selected = (name) => evaluate("document.querySelector('.selected-scene-title')?.textContent === " + JSON.stringify(name));
    const chooseScene = async (i) => {
      await evaluate("document.querySelector('.opening-word-row[data-scene-id=" + SCENE_IDS[i] + "]').click()");
      await until(() => selected(SCENE_NAMES[i]), 'guided scene ' + i);
    };
    const wordSelector = (index) => '[data-word-index="' + index + '"]';
    const pointer = async (selector) => {
      task.clicks++;
      await evaluate(selectorCode(selector) + ".scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})");
      const point = await evaluate("(() => {const r=" + selectorCode(selector) + ".getBoundingClientRect();return {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2};})()");
      await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    };
    const keyboard = async (selector) => {
      task.keys.push('Tab', 'Shift+Tab', 'Enter');
      await evaluate(selectorCode(selector) + '.focus()');
      await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 });
      await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 });
      assert.equal(await evaluate(selectorCode(selector) + " === document.activeElement && document.activeElement.matches(':focus-visible')"), true, 'Keyboard focus is visible');
      await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    };
    const chooseWord = async (index, viaKeyboard = false) => {
      await until(() => evaluate(selectorCode(wordSelector(index)) + "?.getAttribute('aria-disabled') === 'false'"), 'available guided word');
      await (viaKeyboard ? keyboard : pointer)(wordSelector(index));
      await until(() => evaluate("!document.querySelector('.word-picker-action')?.disabled"), 'guided action for word ' + index);
    };
    const actionText = () => evaluate("document.querySelector('.word-picker-action').textContent");
    const save = () => evaluate("document.querySelector('.word-picker-action').click()");
    await until(() => selected(SCENE_NAMES[0]), 'guided project');
    assert.match(await evaluate("document.querySelector('.word-picker-availability').textContent"), /Amber.*No opening saved/);
    await chooseScene(2);
    await until(() => evaluate("!document.querySelector('.word-picker-previous')?.hidden"), 'earlier scene link');
    assert.match(await evaluate("document.querySelector('.word-picker-previous').textContent"), /Amber/);
    await evaluate("document.querySelector('.word-picker-previous').click()");
    await until(() => selected(SCENE_NAMES[0]), 'earlier scene link selects first');
    await chooseWord(0);
    assert.match(await actionText(), /Save & next: Violet/);
    assert.deepEqual(fingerprint(guided), initial, 'Word selection must not save');
    assert.equal(await history(), initialUndo);
    await evaluate("window.guidedMode='refuse'");
    await keyboard('.word-picker-action');
    await until(() => evaluate("/Check the saved opening/.test(document.querySelector('.word-picker-note').textContent)"), 'refusal explanation');
    assert.equal(await evaluate("document.activeElement?.dataset.wordIndex"), '0', 'Refused save returns focus to the chosen word');
    assert.equal(await selected(SCENE_NAMES[0]), true, 'Refusal stays on the scene');
    assert.deepEqual(fingerprint(guided), initial, 'Refusal does not write');
    assert.equal(await history(), initialUndo);
    await evaluate("window.guidedMode='';");
    await chooseWord(0, true);
    await keyboard('.word-picker-action');
    await until(() => selected(SCENE_NAMES[1]), 'successful save advances');
    await until(() => evaluate("document.activeElement?.matches('.word-picker summary') && document.activeElement.getAttribute('aria-label')?.includes('Violet')"), 'focus on the next scene picker');
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    task.keys.push('Tab');
    assert.equal(await evaluate("document.activeElement?.dataset.wordIndex"), '4', 'Tab reaches Violet’s narration words');
    assert.equal(await evaluate("document.activeElement?.matches(':focus-visible')"), true, 'Next word focus is visible');
    assert.match(guidedDisk().scenes[0].phrase, /^Amber/);
    assert.equal(await history(), initialUndo + 1, 'One save creates one Undo step');
    await browser.navigate(base + '/projects/guided-check?mode=animate');
    await until(() => selected(SCENE_NAMES[0]), 'reopened guided project');
    await until(() => evaluate(selectorCode(wordSelector(0)) + "?.getAttribute('aria-label')?.includes('Saved opening word')"), 'reopened saved word');
    assert.match(await evaluate("document.querySelector('.word-picker-availability').textContent"), /Saved opening: “Amber”/);
    const savedBytes = fingerprint(guided);
    await chooseWord(0, true);
    await pointer('.word-picker-action');
    await until(() => selected(SCENE_NAMES[1]), 'repeated saved opening advances');
    assert.deepEqual(fingerprint(guided), savedBytes, 'Repeating the saved word does not write');
    assert.equal(await history(), initialUndo + 1, 'Repeating does not add an Undo step');
    await chooseScene(1);
    await chooseWord(4);
    await evaluate("window.guidedMode='hold'");
    await save();
    await until(() => evaluate("typeof window.releaseGuided === 'function'"), 'held save response');
    await chooseScene(2);
    await evaluate("document.querySelector('#btn-step-forward').focus()");
    await evaluate("window.releaseGuided()");
    await until(() => evaluate("window.guidedFinished === true"), 'released save response');
    await evaluate("new Promise(r=>setTimeout(r,0))");
    assert.equal(await selected(SCENE_NAMES[2]), true, 'Late save must not redirect after scene switch');
    assert.equal(await evaluate("document.activeElement?.id"), 'btn-step-forward', 'Late save must not steal focus');
    assert.match(guidedDisk().scenes[1].phrase, /^Violet/);
    assert.equal(await history(), initialUndo + 2, 'Late successful save creates only one step');
    for (let i = 2; i < 7; i++) {
      await chooseScene(i);
      await chooseWord(i * 4, i % 2 === 0);
      assert.equal(await actionText(), 'Save & next: ' + SCENE_NAMES[i + 1]);
      await pointer('.word-picker-action');
      await until(() => selected(SCENE_NAMES[i + 1]), 'guided progression ' + i);
      assert.match(guidedDisk().scenes[i].phrase, new RegExp('^' + SCENE_NAMES[i]));
    }
    await chooseScene(7);
    await chooseWord(28);
    assert.equal(await actionText(), 'Save opening word', 'Final missing opening has no next destination');
    await save();
    await until(() => guidedDisk().scenes[7].phrase?.startsWith('Scarlet'), 'final opening save');
    await until(() => selected(SCENE_NAMES[7]), 'final scene remains selected');
    await until(() => evaluate("document.querySelector('.word-picker-availability').textContent.includes('Saved opening: “Scarlet”')"), 'final saved opening shown');
    assert.equal(await history(), initialUndo + 8);
    await chooseScene(0);
    await chooseWord(3);
    await evaluate("window.guidedFinished=false;window.releaseGuided=null;window.guidedMode='hold'");
    await save();
    await until(() => evaluate("typeof window.releaseGuided === 'function'"), 'held save before project switch');
    await evaluate("history.pushState({},'', '/projects/boundary?mode=animate');window.dispatchEvent(new PopStateEvent('popstate'))");
    await until(() => evaluate("document.querySelector('#project-name')?.textContent === 'Boundary'"), 'switched project');
    await evaluate("window.releaseGuided()");
    await until(() => evaluate("window.guidedFinished === true"), 'released old project save');
    await evaluate("new Promise(r=>setTimeout(r,0))");
    assert.equal(await selected('Boundary scene'), true, 'Late save must not redirect a different project');
    assert.deepEqual(fingerprint(boundaryDir), boundaryBefore, 'The new project remains unchanged');
    assert.equal(await history(), initialUndo + 9, 'Old project saves only once');
    await browser.navigate(base + '/projects/guided-check?mode=animate');
    await until(() => selected(SCENE_NAMES[0]), 'return to guided project');
    await chooseScene(7);
    await until(() => evaluate("!document.querySelector('.word-picker-closing')?.hidden"), 'closing action');
    await pointer('.word-picker-closing');
    await until(() => guidedDisk().scenes[7].phrase === null, 'closing without words');
    await until(() => evaluate("document.querySelector('.word-picker-availability').textContent.includes('Closing scene')"), 'closing scene shown');
    assert.equal(await history(), initialUndo + 10, 'Closing adds one Undo step');
    assert.equal(await selected(SCENE_NAMES[7]), true);
    const uncertain = join(projects, 'guided-uncertain');
    cpSync(original, uncertain, { recursive: true });
    await browser.navigate(base + '/projects/guided-uncertain?mode=animate');
    await until(() => selected(SCENE_NAMES[0]), 'uncertain save project');
    const uncertainUndo = await navigationHistory('guided-uncertain');
    await chooseWord(0);
    await evaluate("window.guidedMode='uncertain'");
    await save();
    await until(() => evaluate("/Check the saved opening/.test(document.querySelector('.word-picker-note').textContent)"), 'uncertain save explanation');
    assert.equal(await selected(SCENE_NAMES[0]), true, 'An uncertain save stays on the current scene');
    assert.match(await evaluate("document.querySelector('.word-picker-note').textContent"), /Reload the project/, 'Uncertain saves explain how to verify');
    assert.match(JSON.parse(readFileSync(join(uncertain, 'project.json'), 'utf8')).scenes[0].phrase, /^Amber/);
    assert.equal(await navigationHistory('guided-uncertain'), uncertainUndo + 1, 'An uncertain response may have saved once');
    await browser.navigate(base + '/projects/guided-uncertain?mode=animate');
    await until(() => evaluate(selectorCode(wordSelector(0)) + "?.getAttribute('aria-label')?.includes('Saved opening word')"), 'uncertain save after reopen');
    return { refusedUnchanged: true, savedAndAdvanced: true, repeatedWithoutWrite: true, keyboardAndPointer: true, reopened: true,
      lateSceneAndProjectResponsesIgnored: true, finalStayed: true, closingSaved: true, uncertainStayed: true, undoSteps: 10 };
  });
  await browser.navigate(base + '/projects/check?mode=animate');
  await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 8"), 'guided check reset');


  await run('C220', 'Identify and save pending timing values', async () => {
    const timingDir = join(projects, 'timing-check');
    cpSync(original, timingDir, { recursive: true });
    const file = join(timingDir, 'project.json');
    const savedBytes = () => readFileSync(file);
    const history = () => navigationHistory('timing-check');
    const initial = fingerprint(timingDir), initialBytes = savedBytes(), initialUndo = await history();
    await browser.navigate(base + '/projects/timing-check?mode=animate');
    await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === 'Amber'"), 'timing project');
    await evaluate('window.timingProbe=true;window.timingPosts=0;window.timingMode=""');
    const status = (selector) => selector + '-pending';
    const error = (selector) => selector + '-error';
    const value = (selector) => evaluate(selectorCode(selector) + '.value');
    const text = (selector) => evaluate(selectorCode(selector) + '?.textContent');
    const focus = async (selector) => {
      await evaluate(selectorCode(selector) + ".scrollIntoView({block:'center'});"
        + selectorCode(selector) + '.focus()');
      assert.equal(await evaluate(selectorCode(selector) + ' === document.activeElement'), true, 'Timing field is focused');
    };
    const type = async (selector, raw) => {
      await focus(selector);
      await key('a', 'KeyA', 65, 2);
      for (const ch of raw) {
        if (ch === '.') await key('.', 'Period', 190, 0, '.');
        else if (/\d/.test(ch)) await key(ch, 'Digit' + ch, ch.charCodeAt(0), 0, ch);
        else await key(ch, 'Key' + ch.toUpperCase(), ch.toUpperCase().charCodeAt(0), 0, ch);
      }
    };
    const enter = () => key('Enter', 'Enter', 13, 0, '\r');
    const escape = () => key('Escape', 'Escape', 27);
    const cue = '#selected-scene-cue-scn_001-', pause = '#selected-scene-hold-scn_001-';
    const checkPending = async (selector) => {
      const region = await evaluate("(() => {const i=" + selectorCode(selector) + ",s=" + selectorCode(status(selector))
        + ";return {role:s?.getAttribute('role'),live:s?.getAttribute('aria-live'),linked:i.getAttribute('aria-describedby')?.includes(s?.id),text:s?.textContent};})()");
      assert.equal(region.role, 'status');
      assert.equal(region.live, 'polite');
      assert.equal(region.linked, true);
      assert.match(region.text, /Unsaved timing.*Enter.*leave.*save/);
      assert.equal((await evaluate("window.measureTaskVisibility(" + JSON.stringify(status(selector)) + ")"))?.visible, true, 'Pending feedback is visible beside the field');
    };
    await type(cue, '2.04'); await checkPending(cue);
    await escape();
    assert.equal(await value(cue), '0:00.00');
    assert.equal(await text(status(cue)), '');
    await type(pause, '1.04'); await checkPending(pause); await escape();
    assert.equal(await text(status(pause)), '');
    assert.deepEqual(fingerprint(timingDir), initial, 'Typing and Escape leave all saved bytes alone');
    assert.equal(await history(), initialUndo);

    await evaluate("document.querySelector('#selected-layer-lyr_first').click()");
    const layer = '#selected-layer-cue-scn_001-lyr_first';
    await until(() => evaluate("!!document.querySelector(" + JSON.stringify(layer) + ")"), 'layer timing field');
    const duration = '#selected-layer-duration-scn_001-lyr_first';
    const savedDuration = await value(duration);
    await type(duration, '2.04'); await checkPending(duration); await escape();
    assert.equal(await value(duration), savedDuration, 'Escape restores the layer duration');
    assert.deepEqual(fingerprint(timingDir), initial, 'Layer draft and Escape do not write');
    assert.equal(await history(), initialUndo);
    await type(layer, '0.52'); await checkPending(layer);
    await evaluate("window.timingMode='hold'");
    await enter();
    // Leaving after Enter must not submit a second write while the response is held.
    await evaluate("document.querySelector('#btn-step-forward').focus()");
    await until(() => evaluate("typeof window.timingRelease === 'function'"), 'held timing response');
    assert.match(await text(status(layer)), /Saving timing/);
    assert.equal(await evaluate('window.timingPosts'), 1);
    assert.equal(await history(), initialUndo + 1, 'Held response has one saved step');
    assert.notDeepEqual(savedBytes(), initialBytes, 'The held response follows a real save');
    await evaluate("window.timingMode='';window.timingRelease()");
    await until(() => evaluate(selectorCode(layer) + ".value === '0:00.53' && " + selectorCode(status(layer)) + ".textContent === ''"), 'snapped layer value');
    const afterLayer = fingerprint(timingDir), layerBytes = savedBytes();
    assert.equal(await history(), initialUndo + 1);
    await type(layer, '0.75');
    await checkPending(layer);
    await key('z', 'KeyZ', 90, 2);
    assert.notEqual(await value(layer), '0.75', 'Native text Undo changes the typed value');
    assert.deepEqual(fingerprint(timingDir), afterLayer, 'Text Undo leaves the saved layer unchanged');
    assert.equal(await history(), initialUndo + 1, 'Text Undo leaves project history unchanged');
    await escape();
    assert.equal(await value(layer), '0:00.53');
    await type(layer, 'bad'); await enter();
    await until(() => evaluate(selectorCode(error(layer)) + ".textContent.includes('Enter a time')"), 'invalid timing feedback');
    assert.equal(await text(status(layer)), '');
    assert.deepEqual(savedBytes(), layerBytes, 'Invalid input does not write');
    assert.equal(await history(), initialUndo + 1);
    await escape();
    await evaluate("window.timingMode='refuse'");
    await type(layer, '1.20'); await enter();
    await until(() => evaluate(selectorCode(error(layer)) + ".textContent.includes('Synthetic timing refusal')"), 'refused timing feedback');
    assert.equal(await text(status(layer)), '');
    assert.deepEqual(fingerprint(timingDir), afterLayer, 'Refusal leaves saved files unchanged');
    assert.equal(await history(), initialUndo + 1);
    await escape();
    await evaluate("window.timingMode='uncertain'");
    await type(layer, '0.80'); await enter();
    await until(() => evaluate(selectorCode(error(layer)) + ".textContent.includes('Reload the project to check the saved timing')"), 'uncertain timing feedback');
    assert.equal(await text(status(layer)), '');
    assert.equal(await history(), initialUndo + 2, 'A lost response may have saved exactly once');
    assert.notDeepEqual(savedBytes(), layerBytes);
    await browser.navigate(base + '/projects/timing-check?mode=animate');
    await until(() => evaluate("document.querySelector('#selected-layer-lyr_first') !== null"), 'reopened timing project');
    await evaluate("document.querySelector('#selected-layer-lyr_first').click()");
    await until(() => evaluate(selectorCode(layer) + "?.value === '0:00.80'"), 'saved value after uncertain response');
    await evaluate("document.querySelector('.opening-word-row[data-scene-id=scn_008]').click()");
    const lastPause = '#selected-scene-hold-scn_008-';
    await until(() => evaluate("!!" + selectorCode(lastPause)), 'last scene pause');
    await evaluate('window.timingProbe=true;window.timingPosts=0;window.timingMode=""');
    await type(lastPause, '1.04'); await checkPending(lastPause);
    await evaluate("document.querySelector('#btn-step-forward').focus()");
    await until(() => evaluate(selectorCode(lastPause) + ".value === '1.03 s' && " + selectorCode(status(lastPause)) + ".textContent === ''"), 'pause saved on blur');
    assert.equal(await evaluate('window.timingPosts'), 1, 'Blur saves the pause once');
    assert.equal(await history(), initialUndo + 3);
    await click('#history-undo');
    await until(() => evaluate("document.querySelector('#timing-announcement')?.textContent.startsWith('Undone: ')"), 'project Undo rendered');
    assert.equal(await history(), initialUndo + 2);
    await evaluate("document.querySelector('.opening-word-row[data-scene-id=scn_002]').click()");
    const secondCue = '#selected-scene-cue-scn_002-';
    await until(() => evaluate("!!" + selectorCode(secondCue)), 'second scene start');
    await type(secondCue, '6.04'); await checkPending(secondCue);
    await enter();
    await until(() => evaluate(selectorCode(secondCue) + ".value === '0:06.03' && " + selectorCode(status(secondCue)) + ".textContent === ''"), 'snapped scene start');
    const finalProject = JSON.parse(savedBytes().toString('utf8'));
    assert.equal(finalProject.scenes[1].cueTicks, 3620, 'Scene start is stored on the nearest frame');
    assert.equal(await history(), initialUndo + 3, 'Scene start adds one Undo step');
    assert.equal(await evaluate('window.timingPosts'), 2);
    return { pendingAnnounced: true, enterBlurOnce: true, snapped: true, textUndoScoped: true, escapeRestored: true,
      invalidAndRefusedUnchanged: true, uncertainReopened: true, blurSavedPause: true, projectUndoSeparate: true,
      sceneStartSaved: true, layerDurationDraftRestored: true };
  });
  await browser.navigate(base + '/projects/check?mode=animate');
  await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 8"), 'timing check reset');

  let beforeDrawing;
  let beforeDrawingBytes;
  let beforeLayerName;
  let historyWidths;
  await run(1, 'Say how long the video is', async () => {
    await control('#frame-readout', 'read');
    await control('#video-length', 'read');
    const text = await evaluate("document.querySelector('#frame-readout').textContent");
    const length = await evaluate("document.querySelector('#video-length').textContent");
    const project = disk();
    const ticks = Math.max(...project.scenes.map((scene) => scene.cueTicks + scene.timing.durationTicks));
    assert.equal(ticks, SCENE_IDS.length * SCENE_TICKS);
    assert.match(text, /^Current time: 0:00\.00$/);
    assert.equal(length, 'Video length: 0:48.00');
    return { readout: text, length, durationTicks: ticks };
  });

  await run(2, 'Choose where each scene starts', async () => {
    let wordListCapacity;
    for (let i = 0; i < SCENE_IDS.length; i++) {
      if (i === 4) {
        await click('.word-picker summary');
        assert.equal(await evaluate("document.querySelector('.word-picker').open"), false, 'The picker is collapsed');
        assert.equal(await evaluate("document.querySelector('[data-word-index=\"16\"]').checkVisibility()"), false,
          'The opening word is hidden while collapsed');
      }
      if (i === 2 && process.env.EDITOR_TASK_SCREENSHOT) {
        const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(process.env.EDITOR_TASK_SCREENSHOT, Buffer.from(shot.data, 'base64'));
      }
      const beforeSelect = readFileSync(join(copy, 'project.json'));
      const beforeTree = fingerprint(copy);
      await click('.opening-word-row[data-scene-id="' + SCENE_IDS[i] + '"]');
      await until(() => evaluate("document.querySelector('.selected-scene-title')?.textContent === " + JSON.stringify(SCENE_NAMES[i])),
        'selection of ' + SCENE_NAMES[i]);
      assert.deepEqual(readFileSync(join(copy, 'project.json')), beforeSelect, 'Selecting a scene must not write');
      assert.deepEqual(fingerprint(copy), beforeTree, 'Selecting a scene must leave all project files unchanged');
      await until(() => evaluate("Number(document.querySelector('#scrub').value) === " + (disk().scenes[i].cueTicks / 20)),
        'playhead at selected scene start');
      const opening = '[data-word-index="' + (i * 4) + '"]';
      await until(() => evaluate("document.querySelector(" + JSON.stringify(opening) + ")?.getAttribute('aria-current') === 'true'"
        + " && document.querySelector(" + JSON.stringify(opening) + ")?.getAttribute('aria-disabled') === 'false'"),
        'suggested opening word for ' + SCENE_NAMES[i]);
      if (i === 4) {
        wordListCapacity = await evaluate(`(() => {
          const list = document.querySelector('.word-picker-words'), style = getComputedStyle(list);
          const row = Math.max(...[...list.querySelectorAll('button')].map(b => b.getBoundingClientRect().height));
          const gap = parseFloat(style.rowGap) || 0, padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
          return { height: list.clientHeight, row, gap, padding, fullRows: Math.floor((list.clientHeight - padding + gap) / (row + gap)) };
        })()`);
        assert.ok(wordListCapacity.fullRows >= 8, 'The word list fits at least eight full rows when room permits');
      }
      const visibleOpening = await control(opening, 'read');
      assert.equal(visibleOpening.visible, true, 'The suggested word must be visible without scrolling');
      if (i > 0) {
        const previous = '[data-word-index="' + ((i - 1) * 4) + '"]';
        const unavailable = await evaluate("(() => {const b=document.querySelector(" + JSON.stringify(previous)
          + ");return [b.getAttribute('aria-disabled'),b.getAttribute('aria-label')];})()");
        assert.equal(unavailable[0], 'true', 'The previous opening must be marked unavailable');
        assert.match(unavailable[1], /previous scene/);
      }
      assert.doesNotMatch(await evaluate("document.querySelector('.word-picker-note').textContent"), /Selected/,
        'Changing scenes clears the previous word message');
      assert.deepEqual(fingerprint(copy), beforeTree, 'Revealing and marking words must not write');
      await click('[data-word-index="' + (i * 4) + '"]');
      await until(() => evaluate("!!document.querySelector('.word-picker-action:not(:disabled)')"), 'valid word choice');
      await click('.word-picker-action');
      await readWhen((p) => p.scenes[i].phrase?.startsWith(SCENE_NAMES[i]), 'saved opening for ' + SCENE_NAMES[i]);
      await until(() => evaluate("!document.querySelector('.word-picker-action')?.disabled || !document.querySelector('.word-picker-words [aria-pressed=true]')"),
        'word choice completion');
      const afterSave = fingerprint(copy);
      await click('.opening-word-row[data-scene-id="' + SCENE_IDS[i] + '"]');
      await until(() => evaluate("document.querySelector(" + JSON.stringify(opening)
        + ")?.getAttribute('aria-label')?.includes('Saved opening word')"
        + " && document.querySelector(" + JSON.stringify(opening) + ")?.getAttribute('aria-current') === 'true'"),
        'saved opening mark after reselecting ' + SCENE_NAMES[i]);
      assert.match(await evaluate("document.querySelector('.word-picker-note').textContent"), /match to narration/);
      assert.deepEqual(fingerprint(copy), afterSave, 'Reselecting the saved opening must not write');
    }
    const phrases = disk().scenes.map((scene) => scene.phrase);
    assert.ok(phrases.every((phrase, i) => phrase?.startsWith(SCENE_NAMES[i])));
    return { phrases, wordListCapacity };
  });

  await run('C221', 'Show the next step for narration matching', async () => {
    const missing = join(projects, 'match-missing');
    const ready = join(projects, 'match-ready');
    const uncertain = join(projects, 'match-uncertain');
    cpSync(original, missing, { recursive: true });
    cpSync(copy, ready, { recursive: true });
    cpSync(copy, uncertain, { recursive: true });
    const file = (dir) => join(dir, 'project.json');
    const history = (id) => navigationHistory(id);
    const reveal = async (selector) => {
      await evaluate(selectorCode(selector) + ".scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})");
      assert.equal((await control(selector, 'read')).visible, true, selector + ' must be visible');
    };
    const press = async (selector) => {
      await reveal(selector);
      await click(selector, true);
      await key('Enter', 'Enter', 13);
    };
    const status = '#animate-time-to-narration-status';
    const prompt = '#animate-time-to-narration-next';
    const link = '#animate-time-to-narration-scene';
    const action = '#animate-time-to-narration';
    await browser.navigate(base + '/projects/match-missing?mode=animate');
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-scene')?.textContent === 'Go to Amber'"), 'missing opening link');
    const missingBefore = fingerprint(missing), missingHistory = await history('match-missing');
    assert.match(await evaluate("document.querySelector('#animate-time-to-narration-reason').textContent"), /starting word for Amber/);
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration').disabled"), true);
    await press(link);
    await until(() => evaluate("document.activeElement?.id === 'selected-scene-scn_001'"), 'keyboard focus on missing scene');
    assert.deepEqual(fingerprint(missing), missingBefore, 'Following the link does not write');
    assert.equal(await history('match-missing'), missingHistory);
    const noNarrationBefore = fingerprint(boundaryDir), noNarrationHistory = await history('boundary');
    await browser.navigate(base + '/projects/boundary?mode=animate');
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-reason')?.textContent.includes('Add narration words')"), 'no narration reason');
    assert.equal(await evaluate("!!document.querySelector('#animate-time-to-narration-scene')"), false);
    assert.deepEqual(fingerprint(boundaryDir), noNarrationBefore);
    assert.equal(await history('boundary'), noNarrationHistory);

    await browser.navigate(base + '/projects/match-ready?mode=animate');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-next')"), 'ready prompt');
    const initial = fingerprint(ready), initialBytes = readFileSync(file(ready)), initialHistory = await history('match-ready');
    await reveal(prompt);
    assert.match(await evaluate("document.querySelector('#animate-time-to-narration-next').textContent"), /match scene starts and layer words to narration/i);
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration').getAttribute('aria-describedby')"), 'animate-time-to-narration-next');
    await reveal('.typed-opening-words summary');
    await click('.typed-opening-words summary');
    const phrase = '#selected-phrase-scn_001-';
    await reveal(phrase);
    await click(phrase, true);
    await key('a', 'KeyA', 65, 2);
    await browser.send('Input.insertText', { text: 'Amber marks the scene' });
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-reason')?.textContent.includes('Save or discard')"), 'unsaved opening explanation');
    assert.deepEqual(fingerprint(ready), initial, 'Typing an opening does not write');
    assert.equal(await history('match-ready'), initialHistory);
    await evaluate("window.guidedMode='hold'");
    await reveal(link);
    const linkPoint = await evaluate("(() => {const r=document.querySelector('#animate-time-to-narration-scene').getBoundingClientRect();return {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2};})()");
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...linkPoint, button: 'left', clickCount: 1 });
    await until(() => evaluate("typeof window.releaseGuided === 'function'"), 'held opening response from blur');
    assert.equal(await evaluate("document.elementFromPoint(" + linkPoint.x + "," + linkPoint.y + ")?.id"), 'animate-time-to-narration-scene', 'The scene link stays under the pointer while saving');
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...linkPoint, button: 'left', clickCount: 1 });
    await until(() => evaluate("document.activeElement?.id === 'selected-scene-scn_001'"), 'scene link works while the opening saves');
    assert.match(await evaluate("document.querySelector('#animate-time-to-narration-reason').textContent"), /finish saving/);
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration').disabled"), true);
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-scene').textContent"), 'Go to Amber');
    assert.equal(await history('match-ready'), initialHistory + 1, 'Held opening saved once');
    assert.notDeepEqual(readFileSync(file(ready)), initialBytes);
    await evaluate('window.releaseGuided()');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-next')"), 'saved opening restores readiness');
    const beforeMatch = readFileSync(file(ready)), beforeMatchHistory = await history('match-ready');
    await evaluate('window.holdTaskMatch=true');
    await press(action);
    await until(() => evaluate("typeof window.matchRelease === 'function'"), 'held match');
    assert.match(await evaluate("document.querySelector('#animate-time-to-narration-progress').textContent"), /Matching/);
    assert.equal((await control('#animate-time-to-narration-progress', 'read')).visible, true);
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-progress').getAttribute('aria-live')"), 'polite');
    await evaluate('window.releaseTaskMatch()');
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-status')?.textContent.includes('updated.')"), 'saved match result');
    await reveal(status);
    assert.equal(await history('match-ready'), beforeMatchHistory + 1);
    assert.notDeepEqual(readFileSync(file(ready)), beforeMatch);
    const matchHistory = await (await fetch(base + '/api/projects/match-ready/history')).json();
    assert.ok(matchHistory.undoLabel);
    await press('#history-undo');
    await until(() => readFileSync(file(ready)).equals(beforeMatch), 'match Undo restored exact bytes');
    await until(() => evaluate("document.querySelector('#timing-announcement')?.textContent === " + JSON.stringify('Undone: ' + matchHistory.undoLabel)), 'named match Undo');
    assert.equal(await history('match-ready'), beforeMatchHistory);

    const cutFixture = createEditorTaskFixture(join(root, 'c221-cut-fixture'), { sceneCount: 6, shortGap: true });
    const cut = join(projects, 'match-cut');
    cpSync(cutFixture.project, cut, { recursive: true });
    const cutBefore = fingerprint(cut), cutHistory = await history('match-cut'), cutBytes = readFileSync(file(cut));
    await browser.navigate(base + '/projects/match-cut?mode=animate');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-next')"), 'cut ready prompt');
    await press(action);
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-result input[type=checkbox]')"), 'explicit cut offer');
    assert.match(await evaluate("document.querySelector('#animate-time-to-narration-status').textContent"), /Select the proposed cuts/);
    assert.equal((await control(status, 'read')).visible, true);
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-result button')?.disabled"), true);
    assert.deepEqual(fingerprint(cut), cutBefore, 'Refused match leaves all files unchanged');
    assert.equal(await history('match-cut'), cutHistory);
    const check = '#animate-time-to-narration-result input[type=checkbox]';
    const accept = '#animate-time-to-narration-result button';
    await reveal(check);
    await click(check);
    assert.equal(await evaluate(selectorCode(accept) + '.disabled'), false);
    assert.deepEqual(fingerprint(cut), cutBefore, 'Selecting a cut alone does not save');
    assert.equal(await history('match-cut'), cutHistory);
    await press(accept);
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-status')?.textContent.includes('updated.')"), 'accepted cut saved');
    assert.equal(await history('match-cut'), cutHistory + 1);
    const cutProject = JSON.parse(readFileSync(file(cut), 'utf8'));
    assert.equal(cutProject.scenes[1].transitionIn, 'cut');
    const cutLabel = (await (await fetch(base + '/api/projects/match-cut/history')).json()).undoLabel;
    await press('#history-undo');
    await until(() => readFileSync(file(cut)).equals(cutBytes), 'cut Undo restored bytes');
    await until(() => evaluate("document.querySelector('#timing-announcement')?.textContent === " + JSON.stringify('Undone: ' + cutLabel)), 'cut Undo receipt');
    assert.equal(await history('match-cut'), cutHistory);

    await browser.navigate(base + '/projects/match-uncertain?mode=animate');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-next')"), 'uncertain match ready');
    const uncertainBytes = readFileSync(file(uncertain)), uncertainHistory = await history('match-uncertain');
    await evaluate('window.uncertainTaskMatch=true');
    await press(action);
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-status')?.textContent.includes('Reload the project')"), 'uncertain result feedback');
    assert.notDeepEqual(readFileSync(file(uncertain)), uncertainBytes, 'A lost response may follow a save');
    assert.equal(await history('match-uncertain'), uncertainHistory + 1);
    assert.equal(await evaluate("!!document.querySelector('.animate-time-to-narration-summary')"), false, 'No unconfirmed success is shown');
    await browser.navigate(base + '/projects/match-uncertain?mode=animate');
    await until(() => evaluate("!document.querySelector('#history-undo')?.disabled"), 'reopened saved history');

    // A lost opening response may follow a real save. Escape cannot make the
    // old browser value authoritative or allow Match to overwrite the new bytes.
    const lostOpening = join(projects, 'match-opening-uncertain');
    cpSync(copy, lostOpening, { recursive: true });
    await browser.navigate(base + '/projects/match-opening-uncertain?mode=animate');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-next')"), 'opening uncertainty ready');
    const lostBefore = readFileSync(file(lostOpening)), lostHistory = await history('match-opening-uncertain');
    await reveal('.typed-opening-words summary');
    await click('.typed-opening-words summary');
    await reveal(phrase);
    await click(phrase, true);
    await key('a', 'KeyA', 65, 2);
    await browser.send('Input.insertText', { text: 'Amber marks the scene' });
    await evaluate("window.guidedMode='uncertain'");
    await key('Enter', 'Enter', 13);
    await until(() => evaluate("document.querySelector('#selected-phrase-scn_001-')?.getAttribute('aria-invalid') === 'true'"), 'lost opening response');
    const savedOpening = readFileSync(file(lostOpening));
    assert.notDeepEqual(savedOpening, lostBefore, 'The opening may be saved despite a lost response');
    assert.equal(JSON.parse(savedOpening).scenes[0].phrase, 'Amber marks the scene');
    assert.equal(await history('match-opening-uncertain'), lostHistory + 1);
    await key('Escape', 'Escape', 27);
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration').disabled"), true,
      'Escape must leave Match blocked until the opening is reconciled');
    assert.match(await evaluate("document.querySelector('#animate-time-to-narration-reason')?.textContent || ''"), /reload/i);
    assert.deepEqual(readFileSync(file(lostOpening)), savedOpening, 'Escape leaves the saved opening unchanged');
    assert.equal(await history('match-opening-uncertain'), lostHistory + 1);
    const requests = await evaluate('window.matchRequests');
    await evaluate("document.querySelector('#animate-time-to-narration').click()");
    assert.equal(await evaluate('window.matchRequests'), requests, 'An uncertain opening cannot start a match');
    assert.deepEqual(readFileSync(file(lostOpening)), savedOpening);
    await press('#animate-time-to-narration-reload');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-next')"), 'reloaded opening reconciled');
    assert.equal(await evaluate("document.querySelector('#selected-phrase-scn_001-')?.value"), 'Amber marks the scene');
    assert.deepEqual(readFileSync(file(lostOpening)), savedOpening);
    assert.equal(await history('match-opening-uncertain'), lostHistory + 1);
    return { missingSceneLinkKeyboard: true, noNarration: true, pendingOpeningBlocked: true, promptVisible: true,
      uncertainOpeningRequiresReload: true,
      progressAndResultVisible: true, matchUndoRestoredBytes: true, explicitCutRequiredAndUndone: true, uncertainReopened: true };
  });
  await run(3, 'Match to narration', async () => {
    // Match must explain the wait while a real panel save is still in flight.
    const waitingCopy = join(projects, 'waiting-match');
    cpSync(copy, waitingCopy, { recursive: true });
    await browser.navigate(base + '/projects/waiting-match?mode=animate');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration') && !document.querySelector('#animate-time-to-narration').disabled"), 'waiting match control');
    await selectScene(7);
    const waitingProject = join(waitingCopy, 'project.json');
    const waitingBefore = JSON.parse(readFileSync(waitingProject, 'utf8'));
    const waitingHold = waitingBefore.scenes[7].holdTicks;
    await evaluate('window.holdTaskPanelSave=true');
    await edit('#selected-scene-hold-scn_008-', ((waitingHold + 600) / 600).toFixed(2));
    await until(() => evaluate("typeof window.panelSaveRelease === 'function'"), 'held panel save');
    try {
      await click('#animate-time-to-narration');
      const state = await evaluate("(() => { const button=document.querySelector('#animate-time-to-narration'); const progress=document.querySelector('#animate-time-to-narration-progress'); return { disabled:button.disabled, progress:progress.textContent, live:progress.getAttribute('aria-live') }; })()");
      assert.equal(state.disabled, true, 'Match must be disabled while waiting for a pending timing save');
      assert.match(state.progress, /waiting.*timing edits/i, 'The pending save must be explained beside Match');
      assert.equal(state.live, 'polite', 'The wait must be announced');
      assert.equal((await control('#animate-time-to-narration-progress', 'read')).visible, true, 'The wait must be visible beside Match');
      const rect = (await control('#animate-time-to-narration', 'read')).rect;
      const point = { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 };
      await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      assert.equal(await evaluate('window.matchRequests'), 0, 'Repeated clicks must wait for the pending save');
      assert.deepEqual(JSON.parse(readFileSync(waitingProject, 'utf8')), waitingBefore, 'The held save has not reached disk');
      await evaluate('window.holdTaskMatch=true');
    } finally {
      await evaluate('window.holdTaskPanelSave=false;window.panelSaveRelease?.()');
    }
    await until(() => evaluate("typeof window.matchRelease === 'function'"), 'match after panel save');
    assert.equal(await evaluate('window.matchRequests'), 1, 'Only one match starts');
    assert.match(await evaluate("document.querySelector('#animate-time-to-narration-progress').textContent"), /matching to narration/i);
    assert.equal(JSON.parse(readFileSync(waitingProject, 'utf8')).scenes[7].holdTicks, waitingHold + 600, 'The panel save finishes before matching');
    await evaluate('window.releaseTaskMatch()');
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-status')?.textContent.includes('updated.')"), 'match after pending save result');
    assert.equal((await control('#animate-time-to-narration-status', 'read')).visible, true, 'The eventual result remains visible');
    // Changing projects while the save is held must abandon the old match.
    const switchingCopy = join(projects, 'switching-match');
    cpSync(copy, switchingCopy, { recursive: true });
    const switchingProject = join(switchingCopy, 'project.json');
    await browser.navigate(base + '/projects/switching-match?mode=animate');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration') && !document.querySelector('#animate-time-to-narration').disabled"), 'switching match control');
    await selectScene(7);
    const switchingHold = JSON.parse(readFileSync(switchingProject, 'utf8')).scenes[7].holdTicks;
    await evaluate('window.holdTaskPanelSave=true');
    await edit('#selected-scene-hold-scn_008-', ((switchingHold + 600) / 600).toFixed(2));
    await until(() => evaluate("typeof window.panelSaveRelease === 'function'"), 'held save before project switch');
    try {
      await click('#animate-time-to-narration');
      await until(() => evaluate("document.querySelector('#animate-time-to-narration-progress')?.textContent.includes('Waiting for timing edits')"), 'wait before project switch');
      await evaluate("history.pushState({},'', '/projects/boundary?mode=animate');window.dispatchEvent(new PopStateEvent('popstate'))");
      await until(() => evaluate("document.querySelector('#project-name')?.textContent === 'Boundary'"), 'new project');
    } finally {
      await evaluate('window.holdTaskPanelSave=false;window.panelSaveRelease?.()');
    }
    await until(() => evaluate('window.completedTaskPanelSaves === 1'), 'old panel save completed');
    await until(() => {
      try { return JSON.parse(readFileSync(switchingProject, 'utf8')).scenes[7].holdTicks === switchingHold + 600; }
      catch { return false; }
    }, 'old project saved its edit');
    await delay(200);
    assert.equal(await evaluate('window.matchRequests'), 0, 'Switching projects must not start the abandoned match');
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-progress').textContent"), '', 'The new project has no stale progress');
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-status').textContent"), '', 'The new project has no stale result');
    // A six-scene project with a short speech gap must offer a cut without saving.
    const cutFixture = createEditorTaskFixture(join(root, 'cut-fixture'), { sceneCount: 6, shortGap: true });
    const cutCopy = join(projects, 'cut');
    cpSync(cutFixture.project, cutCopy, { recursive: true });
    const cutBefore = fingerprint(cutCopy);
    await browser.navigate(base + '/projects/cut?mode=animate');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration') && !document.querySelector('#animate-time-to-narration').disabled"), 'six-scene match control');
    await evaluate('window.holdTaskMatch=true');
    await click('#animate-time-to-narration');
    await until(() => evaluate("typeof window.matchRelease === 'function'"), 'held match');
    assert.equal((await control('#animate-time-to-narration-progress', 'read')).visible, true, 'Progress must be visible beside Match');
    await evaluate('window.releaseTaskMatch()');
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-status')?.textContent.includes('Nothing has been saved.')"), 'cut refusal');
    assert.equal((await control('#animate-time-to-narration-status', 'read')).visible, true, 'Refusal must be visible beside Match');
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-result h3')?.textContent"), 'Timing refused');
    assert.deepEqual(fingerprint(cutCopy), cutBefore, 'A refused match must leave the project untouched');
    await click('.opening-word-row[data-scene-id="scn_003"]');
    assert.equal((await control('#animate-time-to-narration-status', 'read')).visible, true, 'Selecting a scene must keep the refusal visible');
    assert.deepEqual(fingerprint(cutCopy), cutBefore, 'Selecting a scene must leave the project untouched');
    await browser.navigate(base + '/projects/check?mode=animate');
    await until(() => evaluate("!!document.querySelector('#animate-time-to-narration') && !document.querySelector('#animate-time-to-narration').disabled"), 'original match control');
    const before = disk();
    await click('#animate-time-to-narration');
    await until(() => evaluate("!!document.querySelector('.animate-time-to-narration-summary')"), 'match summary');
    assert.equal((await control('#animate-time-to-narration-status', 'read')).visible, true, 'Success must be visible beside Match');
    assert.match(await evaluate("document.querySelector('#animate-time-to-narration-status').textContent"), /updated\./);
    const matchedBytes = readFileSync(join(copy, 'project.json'));
    const successStatus = await evaluate("document.querySelector('#animate-time-to-narration-status').textContent");
    await selectScene(7);
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-status').textContent"), successStatus, 'Selecting a scene preserves the match result');
    await click('#selected-scene-hold-scn_008-', true);
    await key('a', 'KeyA', 65, 2);
    await key('x', 'KeyX', 88, 0, 'x');
    await key('Enter', 'Enter', 13, 0, '\r');
    await until(() => evaluate("document.querySelector('#selected-scene-hold-scn_008-')?.getAttribute('aria-invalid') === 'true'"), 'refused pause');
    assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-status').textContent"), successStatus, 'A refused edit preserves the match result');
    assert.deepEqual(readFileSync(join(copy, 'project.json')), matchedBytes, 'A refused edit leaves the matched project unchanged');
    await key('Escape', 'Escape', 27);
    const hold = disk().scenes[7].holdTicks;
    await edit('#selected-scene-hold-scn_008-', ((hold + 600) / 600).toFixed(2));
    await readWhen((p) => p.scenes[7].holdTicks === hold + 600, 'saved pause after match');
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-status').textContent === ''"), 'match status cleared by saved edit');
    await click('#history-undo');
    await until(() => readFileSync(join(copy, 'project.json')).equals(matchedBytes), 'Undo restored matched project');
    const beforeUndo = matchedBytes;
    await evaluate('window.holdTaskUndo=true');
    await click('#history-undo');
    await until(() => evaluate("typeof window.undoRelease === 'function'"), 'held Undo');
    const requests = await evaluate('window.matchRequests');
    await click('#animate-time-to-narration');
    await until(() => evaluate("document.querySelector('#animate-time-to-narration-status')?.textContent.includes('Wait for Undo')"), 'Undo explanation');
    assert.equal(await evaluate('window.matchRequests'), requests, 'An ignored click must not start a match');
    assert.deepEqual(readFileSync(join(copy, 'project.json')), beforeUndo, 'An ignored click must not write');
    await evaluate('window.releaseTaskUndo()');
    await until(() => evaluate("!document.querySelector('#history-redo')?.disabled"), 'Undo completed');
    // The server can save Redo before the browser receives it and rebuilds the timeline.
    // Hold that response to verify the next pointer action waits for the rendered receipt.
    await evaluate('window.holdTaskRedo=true;window.redoRelease=null');
    let redoLabel;
    try {
      await click('#history-redo');
      await until(() => readFileSync(join(copy, 'project.json')).equals(matchedBytes), 'Redo restored match');
      await until(() => evaluate("typeof window.redoRelease === 'function'"), 'held Redo response');
      redoLabel = (await (await fetch(base + '/api/projects/check/history')).json()).undoLabel;
      assert.ok(redoLabel, 'Redone match has a named history step');
      assert.equal(await evaluate("document.querySelector('#timing-announcement')?.textContent.startsWith('Redone: ')"), false,
        'Persisted bytes can precede the rendered Redo receipt');
    } finally {
      await evaluate('window.holdTaskRedo=false;window.redoRelease?.()');
    }
    const redoMessage = 'Redone: ' + redoLabel;
    await until(() => evaluate("(() => {const expected=" + JSON.stringify(redoMessage)
      + ";const receipt=document.querySelector('.history-receipt');const selector=receipt?'.history-receipt':'#history-status';"
      + "const status=document.querySelector(selector);return status?.textContent===expected && "
      + "document.querySelector('#timing-announcement')?.textContent===expected && window.measureTaskVisibility(selector)?.visible;})()"),
      'visible Redone receipt before the next task');
    // The matcher starts each later scene 21 frames before its opening word.
    const expectedStarts = SCENE_IDS.map((_, i) => i ? i * SCENE_TICKS - 420 : 0);
    return { ...checkMatchedSceneTiming(disk(), expectedStarts, SCENE_IDS.length * SCENE_TICKS,
      before.scenes.map((scene) => scene.holdTicks)), matchStatusPreservedOnSelection: true,
      matchStatusPreservedOnRefusal: true, matchStatusClearedOnSavedEdit: true, undoRestoredMatchedBytes: true,
      pendingSaveWaitVisible: true, repeatClickStartedNoMatch: true, singleMatchAfterSave: true, projectSwitchAbandonedMatch: true,
      delayedRedoRenderedBeforePlayback: true };
  });

  await run(4, 'Play from scene 4', async () => {
    await selectScene(3);
    await until(() => evaluate("Number(document.querySelector('#scrub').value) === " + (disk().scenes[3].cueTicks / 20)), 'scene 4 playhead');
    const before = await evaluate("Number(document.querySelector('#scrub').value)");
    await click('#btn-play');
    await until(async () => playbackAdvanced(before, await evaluate("({playing:document.querySelector('#btn-play').textContent === 'Pause',frame:Number(document.querySelector('#scrub').value)})")),
      'playback advancement while Pause is active');
    await click('#btn-play');
    await until(() => evaluate("document.querySelector('#btn-play').textContent === 'Play'"), 'playback paused');
    const after = await evaluate("Number(document.querySelector('#scrub').value)");
    assert.ok(after > before, 'Playback must advance from scene 4');
    return { startFrame: before, pausedFrame: after };
  });

  await run(5, 'Make one drawing start 0.5 s later', async () => {
    await selectScene(0);
    const beforeSelection = fingerprint(copy);
    const response = await fetch(base + '/api/projects/check');
    const { project: summary } = await response.json();
    const view = sceneTimingView(summary);
    const scene = view.scenes[0];
    beforeLayerName = scene.layers.find((layer) => layer.id === 'lyr_first').name;
    const layerFrame = layerFinishedFrame(scene, 'lyr_first');
    const sceneFrame = sceneFinishedBoundaryFrame(scene);
    assert.notEqual(layerFrame, null);
    assert.notEqual(sceneFrame, null);
    await click('#selected-layer-lyr_first');
    await until(() => evaluate("!!document.querySelector('#selected-layer-cue-scn_001-lyr_first')"), 'drawing start field');
    await until(() => evaluate('Number(document.querySelector("#scrub").value) === ' + layerFrame), 'layer drawing end');
    const layerPicture = await checkPicture('#preview-frame', layerFrame, scene.id);
    const scenePicture = await checkPicture('#selected-scene-picture', sceneFrame, scene.id);
    assert.deepEqual(fingerprint(copy), beforeSelection, 'Selecting a layer or scene must leave project files unchanged');
    const limits = summary.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first');
    assert.ok(limits.minimumDrawDurationTicks <= summary.scenes[0].durationTicks);
    assert.ok(limits.latestStartTicks <= summary.scenes[0].cueTicks + summary.scenes[0].durationTicks);
    const original = disk();
    await edit('#selected-layer-cue-scn_001-lyr_first', ((limits.latestStartTicks + 20) / 600).toFixed(2));
    const suggestion = '#selected-layer-cue-scn_001-lyr_first-suggestion';
    await until(() => evaluate('!document.querySelector(' + JSON.stringify(suggestion) + ')?.hidden'), 'nearest start offer');
    assert.deepEqual(disk(), original, 'Refused start must leave the project untouched');
    assert.equal(await evaluate("!!document.querySelector('.timing-receipt')"), false, 'A refused edit must have no Undo receipt');
    if (process.env.EDITOR_TASK_ARTIFACT_DIR) {
      mkdirSync(process.env.EDITOR_TASK_ARTIFACT_DIR, { recursive: true });
      const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(process.env.EDITOR_TASK_ARTIFACT_DIR, 'c200-drawing-limit.png'), Buffer.from(shot.data, 'base64'));
    }
    await click(suggestion);
    await readWhen((p) => p.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').cueTicks
      === limits.latestStartTicks - summary.scenes[0].cueTicks, 'saved nearest start');
    await until(() => evaluate("!document.querySelector('#history-undo').disabled"), 'Undo nearest start');
    await click('#history-undo');
    await readWhen((p) => JSON.stringify(p) === JSON.stringify(original), 'restored after nearest start');
    await until(() => evaluate("document.querySelector('#selected-item-panel')?.getAttribute('aria-busy') !== 'true' && document.querySelector('#selected-layer-cue-scn_001-lyr_first')?.value === '0:00.00'"), 'history preview and panel restored');
    beforeDrawing = disk();
    beforeDrawingBytes = readFileSync(join(copy, 'project.json'));
    historyWidths = await evaluate("['#history-undo','#history-redo'].map(s => document.querySelector(s).getBoundingClientRect().width)");
    const before = beforeDrawing.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').cueTicks;
    const desired = before + 300;
    const absolute = beforeDrawing.scenes[0].cueTicks + desired;
    await edit('#selected-layer-cue-scn_001-lyr_first', (absolute / 600).toFixed(2));
    await readWhen((p) => p.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').cueTicks === desired, 'saved drawing start');
    await until(() => evaluate("!!document.querySelector('.timing-receipt-undo')"), 'saved timing receipt');
    return { beforeTicks: before, savedTicks: desired, delayTicks: 300, layerPicture, scenePicture, selectionWrites: 0, nearestStartVerified: true,
      minimumTicks: limits.minimumDrawDurationTicks, latestStartTicks: limits.latestStartTicks };
  });

  await run(6, 'Undo the drawing change', async () => {
    assert.ok(beforeDrawing, 'Drawing edit must have a prior saved state');
    await until(() => evaluate("!document.querySelector('#history-undo').disabled"), 'Undo enabled');
    const receipt = await evaluate("({text:document.querySelector('.timing-receipt')?.querySelector('span')?.textContent, target:document.querySelector('.timing-receipt')?.parentElement?.id, announcement:document.querySelector('#timing-announcement')?.textContent, label:document.querySelector('.timing-receipt-undo')?.getAttribute('aria-label')})");
    assert.equal(receipt.text, beforeLayerName + ' now starts at ' + formatMoment(beforeDrawing.scenes[0].cueTicks + beforeDrawing.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').cueTicks + 300) + '.');
    assert.equal(receipt.target, 'selected-layer-cue-scn_001-lyr_first-field');
    assert.ok(receipt.announcement.includes(receipt.text) && receipt.label.includes(receipt.text), 'Receipt must be announced and its Undo named');
    const widthsAfter = await evaluate("['#history-undo','#history-redo'].map(s => document.querySelector(s).getBoundingClientRect().width)");
    assert.deepEqual(widthsAfter, historyWidths, 'History buttons must retain their width');
    if (process.env.EDITOR_TASK_ARTIFACT_DIR) {
      const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(process.env.EDITOR_TASK_ARTIFACT_DIR, 'c202-saved-timing.png'), Buffer.from(shot.data, 'base64'));
    }
    const projectFile = join(copy, 'project.json');
    const drawnBytes = readFileSync(projectFile);
    const historyView = await (await fetch(base + '/api/projects/check/history')).json();
    const step = historyView.undoLabel;
    assert.ok(step, 'The drawing save must have a named history step');
    async function checkNotice(message) {
      await until(() => evaluate("((document.querySelector('.history-receipt')?.textContent || (!document.querySelector('#history-status')?.hidden && document.querySelector('#history-status')?.textContent)) === " + JSON.stringify(message) + ")"
        + " && document.querySelector('#timing-announcement')?.textContent === " + JSON.stringify(message)), message);
      const besideField = await evaluate("!!document.querySelector('.history-receipt')");
      await control(besideField ? '.history-receipt' : '#history-status', 'read');
    }
    async function checkBytes(bytes, description) {
      await until(() => { try { return readFileSync(projectFile).equals(bytes); } catch { return false; } }, description);
      assert.deepEqual(readFileSync(projectFile), bytes, description);
    }
    await click('.timing-receipt-undo');
    await checkBytes(beforeDrawingBytes, 'Message Undo restores exact project bytes');
    await checkNotice('Undone: ' + step);
    await until(() => evaluate("!document.querySelector('.timing-receipt')"), 'saved receipt cleared after Undo');
    await click('#history-redo');
    await checkBytes(drawnBytes, 'Redo restores exact drawing bytes');
    await checkNotice('Redone: ' + step);
    await click('#history-undo');
    await checkBytes(beforeDrawingBytes, 'Top bar Undo restores exact project bytes');
    await checkNotice('Undone: ' + step);
    await click('#history-redo');
    await checkBytes(drawnBytes, 'Second Redo restores exact drawing bytes');
    await checkNotice('Redone: ' + step);
    await key('z', 'KeyZ', 90, 2);
    await checkBytes(beforeDrawingBytes, 'Keyboard Undo restores exact project bytes');
    await checkNotice('Undone: ' + step);
    const cueField = '#selected-layer-cue-scn_001-lyr_first';
    const fieldValue = await evaluate('document.querySelector(' + JSON.stringify(cueField) + ').value');
    assert.match(await evaluate('document.querySelector(' + JSON.stringify(cueField) + ').title'), /edits this field/);
    await click(cueField, true);
    await key('End', 'End', 35);
    await key('1', 'Digit1', 49, 0, '1');
    await key('z', 'KeyZ', 90, 2);
    await until(() => evaluate('document.querySelector(' + JSON.stringify(cueField) + ').value === ' + JSON.stringify(fieldValue)), 'native field Undo');
    await key('Escape', 'Escape', 27);
    await checkBytes(beforeDrawingBytes, 'Field Undo leaves the saved project unchanged');
    const project = disk();
    assert.deepEqual(project, beforeDrawing);
    assert.deepEqual(await evaluate("['#history-undo','#history-redo'].map(s => document.querySelector(s).getBoundingClientRect().width)"), historyWidths, 'History buttons must retain their width after Undo');
    return { receipt: receipt.text, historyWidths, byteIdentical: true, namedStep: step,
      triggers: ['message Undo', 'top bar Undo', 'Ctrl+Z', 'Redo'],
      restoredTicks: project.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').cueTicks, projectRestored: true };
  });

  await run(7, 'Make the end pause 1 s longer', async () => {
    const projectFile = join(copy, 'project.json');
    const history = async () => (await (await fetch(base + '/api/projects/check/history')).json()).undoCount;
    const beforeBytes = readFileSync(projectFile);
    const beforeTree = fingerprint(copy);
    const undoCount = await history();
    await click('#timeline-end-pause-' + SCENE_IDS[7]);
    await until(() => evaluate("document.activeElement?.id === 'selected-scene-hold-scn_008-'"), 'pause field focus');
    assert.equal(await evaluate("document.querySelector('.selected-scene-title')?.id"), 'selected-scene-' + SCENE_IDS[7]);
    assert.deepEqual(fingerprint(copy), beforeTree, 'Selecting the end pause must not write');
    assert.equal(await history(), undoCount, 'Selecting the end pause adds no Undo step');
    await evaluate("document.querySelector('#timeline-end-pause-scn_008').focus({preventScroll:true})");
    assert.equal(await evaluate("document.activeElement?.id"), 'timeline-end-pause-' + SCENE_IDS[7]);
    await key('Enter', 'Enter', 13, 0, '\r');
    await until(() => evaluate("document.activeElement?.id === 'selected-scene-hold-scn_008-'"), 'keyboard pause field focus');
    assert.deepEqual(fingerprint(copy), beforeTree, 'Keyboard selection must not write');
    assert.equal(await history(), undoCount, 'Keyboard selection adds no Undo step');
    const before = disk().scenes[7].holdTicks;
    const desired = before + 600;
    await until(() => evaluate("!!document.querySelector('#selected-scene-hold-scn_008-')"), 'end pause field');
    await edit('#selected-scene-hold-scn_008-', (desired / 600).toFixed(2));
    await readWhen((p) => p.scenes[7].holdTicks === desired, 'saved end pause');
    const fieldBytes = readFileSync(projectFile);
    const savedLength = formatMoment(Math.max(...disk().scenes.map((scene) => scene.cueTicks + scene.timing.durationTicks)));
    await until(() => evaluate("document.querySelector('#video-length-value')?.textContent === " + JSON.stringify(savedLength)), 'saved video length');
    await browser.navigate(base + '/projects/check?mode=animate');
    await until(() => evaluate("document.querySelector('#video-length-value')?.textContent === " + JSON.stringify(savedLength)), 'reopened video length');
    assert.deepEqual(readFileSync(projectFile), fieldBytes, 'Reopening must not change saved bytes');
    assert.equal(await history(), undoCount + 1, 'Reopening must not change history');
    assert.equal(await history(), undoCount + 1, 'The field adds one Undo step');
    async function undo() {
      await until(() => evaluate("!document.querySelector('#history-undo').disabled"), 'Undo enabled');
      await click('#history-undo');
      await readWhen((p) => p.scenes[7].holdTicks === before, 'restored end pause');
      assert.deepEqual(readFileSync(projectFile), beforeBytes, 'Undo restores the project bytes');
      assert.equal(await history(), undoCount, 'Undo restores the previous history depth');
      const restoredLength = formatMoment(Math.max(...disk().scenes.map((scene) => scene.cueTicks + scene.timing.durationTicks)));
      await until(() => evaluate("document.querySelector('#video-length-value')?.textContent === " + JSON.stringify(restoredLength)), 'restored video length');
    }
    await evaluate('window.holdTaskPreview = true');
    await undo();
    await until(() => evaluate('window.heldTaskPreviews > 0'), 'held history preview');
    const edge = '#timeline-drag-scene-end-' + SCENE_IDS[7];
    const edgeVisibility = await control(edge, 'drag');
    assert.equal(edgeVisibility.visible, true, 'The pause resize edge is visible at Whole video zoom');
    const scenes = disk().scenes;
    const scale = await evaluate("(() => {const a=document.querySelector('#timeline-scene-scn_001').getBoundingClientRect();" +
      "const b=document.querySelector('#timeline-scene-scn_002').getBoundingClientRect();return b.left-a.left;})()")
      / ((scenes[1].cueTicks - scenes[0].cueTicks) / 600);
    const x = (edgeVisibility.rect.left + edgeVisibility.rect.right) / 2;
    const y = (edgeVisibility.rect.top + edgeVisibility.rect.bottom) / 2;
    task.clicks++;
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + scale, y, button: 'left', buttons: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + scale, y, button: 'left', clickCount: 1 });
    await readWhen((p) => p.scenes[7].holdTicks === desired, 'dragged end pause');
    const dragBytes = readFileSync(projectFile);
    if (!dragBytes.equals(fieldBytes)) {
      const differences = [];
      const compare = (a, b, path = '') => {
        if (a === b) return;
        if (a && b && typeof a === 'object' && typeof b === 'object') {
          for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) compare(a[key], b[key], path + '/' + key);
        } else if (differences.length < 20) differences.push([path, a, b]);
      };
      compare(JSON.parse(fieldBytes), JSON.parse(dragBytes));
      assert.fail('Field and drag project differences: ' + JSON.stringify(differences));
    }
    assert.equal(await history(), undoCount + 1, 'The drag adds one Undo step');
    await evaluate('window.releaseTaskPreview()');
    await undo();
    await click(edge, true);
    const accessible = await evaluate("(() => {const e=document.querySelector('#timeline-drag-scene-end-scn_008');" +
      "return {focused:document.activeElement===e, label:e.getAttribute('aria-label'),tabIndex:e.tabIndex};})()");
    assert.equal(accessible.focused, true, 'The resize edge accepts keyboard focus');
    assert.match(accessible.label, /Resize end pause/);
    assert.ok(accessible.tabIndex >= 0, 'The resize edge is in the tab order');
    await key('ArrowRight', 'ArrowRight', 39, 8);
    await readWhen((p) => p.scenes[7].holdTicks === desired, 'keyboard end pause');
    assert.deepEqual(readFileSync(projectFile), fieldBytes, 'Keyboard and field save the same project bytes');
    assert.equal(await history(), undoCount + 1, 'The keyboard edit adds one Undo step');
    await undo();
    return { beforeTicks: before, fieldTicks: desired, dragTicks: desired, keyboardTicks: desired,
      allUndone: true, selectionUnchanged: true };
  });

  await run('C202', 'Check word picks and layer-only Match', async () => {
    // These additional checks allow scrolling to fields. The seven C193 tasks above
    // retain their independent visibility checks without scrolling.
    async function reveal(selector) {
      await evaluate(selectorCode(selector) + ".scrollIntoView({block:'nearest',inline:'nearest'})");
    }
    await reveal('#timeline-scene-scn_001');
    await selectScene(0);
    await reveal('#selected-layer-lyr_first');
    await click('#selected-layer-lyr_first');
    await until(() => evaluate("!!document.querySelector('#selected-layer-cue-scn_001-lyr_first')"), 'selected first layer');
    await until(() => evaluate("document.querySelector('#selected-item-panel')?.getAttribute('aria-busy') !== 'true'"), 'Undo completion');
    const beforePickBytes = readFileSync(join(copy, 'project.json'));
    await click('[data-word-index="1"]');
    await click('.word-picker-action');
    await readWhen((p) => p.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').anchor?.wordIndex === 1, 'saved layer word');
    await until(() => evaluate("!!document.querySelector('#selected-layer-anchor-scn_001-lyr_first option[value=\"1\"]')"), 'updated layer word field');
    const pickReceipt = await evaluate("({text:document.querySelector('.timing-receipt')?.textContent, target:document.querySelector('.timing-receipt')?.parentElement?.id})");
    assert.ok(pickReceipt.text?.includes(beforeLayerName), 'Picking a layer word must show a named receipt');
    assert.equal(pickReceipt.target, 'selected-layer-anchor-scn_001-lyr_first-field');
    await reveal('.timing-receipt-undo');
    await click('.timing-receipt-undo');
    await until(() => readFileSync(join(copy, 'project.json')).equals(beforePickBytes), 'exact bytes after undoing word pick');
    await until(() => evaluate("document.querySelector('#selected-item-panel')?.getAttribute('aria-busy') !== 'true'"), 'word Undo completion');

    const originalCue = beforeDrawing.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').cueTicks;
    await reveal('#selected-layer-cue-scn_001-lyr_first');
    await edit('#selected-layer-cue-scn_001-lyr_first', ((beforeDrawing.scenes[0].cueTicks + originalCue + 300) / 600).toFixed(2));
    await readWhen((p) => p.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').cueTicks === originalCue + 300, 'moved layer before matching');
    const beforeMatch = disk();
    const beforeMatchBytes = readFileSync(join(copy, 'project.json'));
    await click('#animate-time-to-narration');
    const afterMatch = await readWhen((p) => p.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_first').cueTicks !== originalCue + 300, 'layer-only Match');
    assert.deepEqual(afterMatch.scenes.map((s) => s.cueTicks), beforeMatch.scenes.map((s) => s.cueTicks), 'Scene starts must remain unchanged');
    await until(() => evaluate("!!document.querySelector('.timing-receipt-undo')"), 'layer-only Match receipt');
    const matchReceipt = await evaluate("document.querySelector('.timing-receipt')?.textContent");
    assert.ok(matchReceipt.includes(beforeLayerName), 'Layer-only Match must name the changed layer');
    await reveal('.timing-receipt-undo');
    await click('.timing-receipt-undo');
    await until(() => readFileSync(join(copy, 'project.json')).equals(beforeMatchBytes), 'exact bytes after undoing layer-only Match');
    await until(() => evaluate("document.querySelector('#selected-item-panel')?.getAttribute('aria-busy') !== 'true'"), 'Match Undo completion');

    return { wordPickByteIdenticalUndo: true, layerMatchByteIdenticalUndo: true, matchReceipt };
  });
  await run('C213', 'Check empty keyboard Undo and timeline receipt placement', async () => {
    const isolated = join(projects, 'history-check');
    cpSync(original, isolated, { recursive: true });
    const file = join(isolated, 'project.json');
    const originalBytes = readFileSync(file);
    await browser.navigate(base + '/projects/history-check?mode=animate');
    await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 8"), 'isolated history project');
    async function reveal(selector) {
      await evaluate(selectorCode(selector) + ".scrollIntoView({block:'nearest',inline:'nearest'})");
    }
    async function bytesEqual(bytes, description) {
      await until(() => readFileSync(file).equals(bytes), description);
      assert.deepEqual(readFileSync(file), bytes, description);
    }
    await reveal('#timeline-scene-scn_002');
    await selectScene(1);
    const cue = '#selected-scene-cue-scn_002-';
    await reveal(cue);
    await edit(cue, '6.30');
    await until(() => !readFileSync(file).equals(originalBytes), 'single saved change');
    const history = async () => (await (await fetch(base + '/api/projects/history-check/history')).json());
    await until(async () => (await history()).undoCount === 1, 'one saved step');
    await reveal('#history-undo');
    await until(() => evaluate("!document.querySelector('#history-undo').disabled"), 'Undo button enabled');
    await evaluate("document.querySelector('#history-undo').focus()");
    assert.equal(await evaluate("document.activeElement?.id"), 'history-undo');
    await key('z', 'KeyZ', 90, 2);
    await bytesEqual(originalBytes, 'Last keyboard Undo restores original bytes');
    await until(() => evaluate("!!document.querySelector('.history-receipt') || !document.querySelector('#history-status')?.hidden"), 'named last Undo');
    await key('z', 'KeyZ', 90, 2);
    await until(() => evaluate("!document.querySelector('.history-receipt') && document.querySelector('#history-status')?.hidden && !document.querySelector('#timing-announcement')?.textContent"), 'empty keyboard Undo clears the prior notice');
    await bytesEqual(originalBytes, 'Empty keyboard Undo leaves saved bytes unchanged');
    assert.equal((await history()).undoCount, 0);
    await reveal('#timeline-scene-scn_002');
    await selectScene(1);
    await reveal(cue);
    await edit(cue, '6.30');
    await until(() => evaluate("!document.querySelector('#timeline-sequence-notice')?.hidden"), 'timeline placement offer');
    const movedBytes = readFileSync(file);
    const place = '#timeline-sequence-notice button';
    await reveal(place);
    await click(place);
    await until(() => evaluate("!!document.querySelector('.timing-receipt-undo') && document.querySelector('.timing-receipt')?.previousElementSibling?.id === 'timeline-status'"), 'timeline saved receipt');
    const placedBytes = readFileSync(file);
    assert.notDeepEqual(placedBytes, movedBytes);
    const namedStep = (await history()).undoLabel;
    await reveal('.timing-receipt-undo');
    await click('.timing-receipt-undo');
    await bytesEqual(movedBytes, 'Timeline placement Undo restores exact bytes');
    await until(() => evaluate("document.querySelector('.history-receipt')?.textContent === " + JSON.stringify('Undone: ' + namedStep)), 'timeline Undo notice');
    const notice = await evaluate("({anchor:document.querySelector('.history-receipt')?.previousElementSibling?.id, announcement:document.querySelector('#timing-announcement')?.textContent})");
    assert.equal(notice.anchor, 'timeline-status', 'Undo notice remains beside the timeline receipt');
    assert.equal(notice.announcement, 'Undone: ' + namedStep);
    return { emptyUndoClearsNotice: true, timelineNoticeAnchor: notice.anchor, namedStep };
  });
  await run('C222', 'Use Animate at narrow widths and browser zoom', async () => {
    const responsive = join(projects, 'responsive-check');
    cpSync(copy, responsive, { recursive: true });
    const before = fingerprint(responsive), beforeHistory = await navigationHistory('responsive-check');
    const sizes = [
      { width: 1440, height: 900, deviceScaleFactor: 1 },
      { width: 1024, height: 768, deviceScaleFactor: 1 },
      { width: 720, height: 450, deviceScaleFactor: 2 },
      { width: 512, height: 384, deviceScaleFactor: 2 },
    ];
    const evidence = [];
    let zoomChanged = false;
    const setChromeZoom = async (factor) => {
      await browser.navigate('chrome://settings/appearance');
      await until(async () => (await browser.send('Accessibility.getFullAXTree')).nodes
        .some((node) => node.name?.value === 'Page zoom'), 'Chrome Page zoom setting');
      await evaluate("(() => {function find(root){const select=root.querySelector('#zoomLevel');if(select)return select;"
        + "for(const node of root.querySelectorAll('*'))if(node.shadowRoot){const found=find(node.shadowRoot);if(found)return found;}}"
        + "const select=find(document);select.value=" + JSON.stringify(String(factor))
        + ";select.dispatchEvent(new Event('change',{bubbles:true}));})()");
      await until(async () => (await browser.send('Accessibility.getFullAXTree')).nodes
        .some((node) => node.name?.value === 'Page zoom' && node.value?.value === (factor * 100) + '%'), 'Chrome zoom applied');
    };
    const reveal = async (selector) => {
      await evaluate(selectorCode(selector) + ".scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})");
      assert.equal((await control(selector, 'read')).visible, true, selector + ' must be reachable');
    };
    const focus = async (selector) => {
      await reveal(selector);
      await evaluate(selectorCode(selector) + '.focus({preventScroll:true})');
      assert.equal(await evaluate("document.activeElement === " + selectorCode(selector)), true, 'Focus ' + selector);
    };
    try {
      // Exercise focus events as in a foreground Chrome window.
      await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      await browser.navigate(base + '/projects/responsive-check?mode=animate');
      await until(() => evaluate("!!document.querySelector('#preview-frame')?.naturalWidth && !!document.querySelector('.word-picker summary')"), 'responsive project');
      const layer = '#selected-layer-lyr_first';
      await focus(layer);
      await key('Enter', 'Enter', 13, 0, '\r');
      await until(() => evaluate("!!document.querySelector('.selected-layer-timing summary')"), 'layer timing disclosure');
      const disclosure = '.selected-layer-timing summary';
      await focus(disclosure);
      assert.match(await evaluate(selectorCode(disclosure) + '.textContent'), /Advanced timing for/);
      await key('Enter', 'Enter', 13, 0, '\r');
      assert.equal(await evaluate("document.querySelector('.selected-layer-timing').open"), false);
      assert.equal(await evaluate("document.activeElement === " + selectorCode(disclosure)), true, 'Closing keeps focus on the summary');
      await key('Enter', 'Enter', 13, 0, '\r');
      assert.equal(await evaluate("document.querySelector('.selected-layer-timing').open"), true);
      await key('Tab', 'Tab', 9);
      const focusedField = '#selected-layer-cue-scn_001-lyr_first';
      assert.equal(await evaluate("document.activeElement === " + selectorCode(focusedField)), true, 'Tab enters the layer timing fields');
      await evaluate('window.timingProbe=true;window.timingPosts=0;window.timingMode=""');
      await key('a', 'KeyA', 65, 2);
      for (const ch of '0.50') await key(ch, ch === '.' ? 'Period' : 'Digit' + ch, ch === '.' ? 190 : ch.charCodeAt(0), 0, ch);
      await focus(disclosure);
      await key('Enter', 'Enter', 13, 0, '\r');
      assert.equal(await evaluate("document.querySelector('.selected-layer-timing').open"), false);
      assert.match(await evaluate(selectorCode(disclosure) + '.textContent'), /Unsaved timing/);
      const disclosureAX = await browser.send('Accessibility.getFullAXTree');
      assert.ok(disclosureAX.nodes.some((node) => /Advanced timing for .*Unsaved timing/.test(node.name?.value ?? '')),
        'The closed disclosure exposes the unsaved draft to assistive technology');
      assert.equal(await evaluate('window.timingPosts'), 0, 'Closing timing disclosure preserves the draft');
      assert.deepEqual(fingerprint(responsive), before, 'Disclosure leaves saved bytes unchanged');
      assert.equal(await navigationHistory('responsive-check'), beforeHistory);
      await key('Enter', 'Enter', 13, 0, '\r');
      await key('Tab', 'Tab', 9);
      assert.equal(await evaluate(selectorCode(focusedField) + '.value'), '0.50', 'Reopened disclosure retains the draft');
      await key('Escape', 'Escape', 27);
      await evaluate('window.timingProbe=false');
      for (const size of sizes) {
        await browser.send('Emulation.setDeviceMetricsOverride', { ...size, mobile: false });
        await until(() => evaluate('innerWidth === ' + size.width + ' && innerHeight === ' + size.height), 'responsive viewport');
        await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        const layout = await evaluate("(() => {const stage=document.querySelector('#preview-stage').getBoundingClientRect();" +
          "return {pageWidth:document.documentElement.scrollWidth,stageHeight:stage.height,stageWidth:stage.width};})()");
        assert.ok(layout.pageWidth <= size.width, 'The page must not scroll horizontally at ' + size.width);
        assert.ok(layout.stageHeight >= 96 && layout.stageWidth >= 96,
          'The preview must retain usable space at ' + size.width + ': ' + JSON.stringify(layout));
        await until(() => evaluate("document.activeElement === " + selectorCode(focusedField)
          + " && document.activeElement.matches(':focus-visible') && window.measureTaskVisibility(" + JSON.stringify(focusedField) + ").visible"),
          'keyboard focus stays visible after reflow');
        const selectors = ['#previous-scene', '#next-scene', '#preview-stage', '#btn-play', '#scrub',
          '.word-picker summary', '#animate-time-to-narration', '#timeline-heading', '#timeline .timeline-item'];
        for (const selector of selectors) {
          await evaluate(selectorCode(selector) + ".scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})");
          await until(() => evaluate('window.measureTaskVisibility(' + JSON.stringify(selector) + ')?.visible'), 'scroll to ' + selector);
          const visibility = await control(selector, 'read');
          assert.equal(visibility.visible, true, selector + ' must be reachable at ' + size.width);
        }
        evidence.push({ width: size.width, height: size.height, stageHeight: Math.round(layout.stageHeight) });
      }
      // Collapsing at a narrow width persists through desktop. When the
      // controls disappear again, a dirty field must remain a draft.
      const focusDir = join(projects, 'responsive-focus-check');
      cpSync(copy, focusDir, { recursive: true });
      const focusBefore = fingerprint(focusDir), focusHistory = await navigationHistory('responsive-focus-check');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
      await browser.navigate(base + '/projects/responsive-focus-check?mode=animate');
      await until(() => evaluate("!!document.querySelector('#preview-frame')?.naturalWidth"), 'responsive focus project');
      await focus('#animate-controls-toggle');
      await key('Enter', 'Enter', 13, 0, '\r');
      assert.equal(await evaluate("document.querySelector('#animate-controls-toggle').getAttribute('aria-expanded')"), 'false');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      const pause = '#selected-scene-hold-scn_001-';
      await focus(pause);
      await evaluate('window.timingProbe=true;window.timingPosts=0;window.timingMode=""');
      const typePause = async (value) => {
        await key('a', 'KeyA', 65, 2);
        for (const ch of value) await key(ch, ch === '.' ? 'Period' : 'Digit' + ch, ch === '.' ? 190 : ch.charCodeAt(0), 0, ch);
      };
      await typePause('0.50');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
      await until(() => evaluate("document.activeElement?.id === 'animate-controls-toggle'"), 'focus returns to collapsed controls');
      assert.match(await evaluate("document.querySelector('#animate-controls-toggle').textContent"), /Unsaved timing/);
      const toggleAX = await browser.send('Accessibility.getFullAXTree');
      assert.ok(toggleAX.nodes.some((node) => /Expand controls.*Unsaved timing/.test(node.name?.value ?? '')),
        'The expansion control exposes the hidden draft to assistive technology');
      assert.equal(await evaluate('window.timingPosts'), 0, 'Hiding a dirty field must not submit it');
      assert.deepEqual(fingerprint(focusDir), focusBefore, 'Reflow preserves saved bytes with a dirty field');
      assert.equal(await navigationHistory('responsive-focus-check'), focusHistory, 'Reflow adds no history for a dirty field');
      await key('Enter', 'Enter', 13, 0, '\r');
      await focus(pause);
      assert.equal(await evaluate(selectorCode(pause) + '.value'), '0.50', 'The draft survives reflow');
      await key('Escape', 'Escape', 27);
      await focus('#animate-controls-toggle');
      await key('Enter', 'Enter', 13, 0, '\r');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await focus(pause);
      await typePause('0.50');
      await evaluate("window.timingMode='hold'");
      await key('Enter', 'Enter', 13, 0, '\r');
      await until(() => evaluate('typeof window.timingRelease === "function"'), 'held timing save');
      const pendingBytes = fingerprint(focusDir), pendingHistory = await navigationHistory('responsive-focus-check');
      assert.notDeepEqual(pendingBytes, focusBefore, 'The intentional save reached disk');
      assert.equal(pendingHistory, focusHistory + 1, 'The intentional save adds one step');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await focus(pause);
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
      await until(() => evaluate("document.activeElement?.id === 'animate-controls-toggle'"), 'focus after hiding a saving field');
      assert.equal(await evaluate('window.timingPosts'), 1, 'Reflow cannot duplicate a pending save');
      assert.deepEqual(fingerprint(focusDir), pendingBytes, 'Reflow does not change the pending save bytes');
      assert.equal(await navigationHistory('responsive-focus-check'), pendingHistory, 'Reflow adds no pending-save history');
      await evaluate("window.timingMode='';window.timingRelease()");
      await until(() => evaluate(selectorCode(pause) + ".value === '0.5 s'"), 'confirmed timing value');
      await browser.navigate(base + '/projects/responsive-check?mode=animate');
      await until(() => evaluate("!!document.querySelector('#preview-frame')?.naturalWidth"), 'original responsive project');
      // Breakpoints hide these two controls. Focus moves to their named
      // section even if Chrome blurs the hidden element before resize.
      await until(() => evaluate("!!document.querySelector('#selected-scene-hold-scn_001-')"), 'loaded responsive scene');
      await focus('#selected-scene-hold-scn_001-');
      await focus('#animate-controls-toggle');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await until(() => evaluate("document.activeElement?.id === 'selected-item-heading'"), 'focus after hiding controls toggle');
      await focus('#timeline-divider');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
      await until(() => evaluate("document.activeElement?.id === 'timeline-heading'"), 'focus after hiding timeline divider');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      zoomChanged = true;
      await setChromeZoom(2);
      await browser.navigate(base + '/projects/responsive-check?mode=animate');
      await until(() => evaluate("innerWidth === 720 && innerHeight === 450 && devicePixelRatio === 2"
        + " && !!document.querySelector('#preview-frame')?.naturalWidth"), 'actual 200 percent Chrome zoom');
      for (const selector of ['#next-scene', '#preview-stage', '#btn-play', '#animate-time-to-narration']) await reveal(selector);
      const actualZoom = await evaluate("({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:visualViewport.scale})");
      assert.equal(actualZoom.scale, 1, 'This is browser page zoom, not pinch zoom');
      const cutDir = join(projects, 'match-cut');
      const cutBefore = fingerprint(cutDir), cutHistory = await navigationHistory('match-cut');
      await browser.navigate(base + '/projects/match-cut?mode=animate');
      await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-next')"), 'cut project at 200 percent');
      await reveal('#animate-time-to-narration');
      await click('#animate-time-to-narration');
      await until(() => evaluate("!!document.querySelector('#animate-time-to-narration-result input[type=checkbox]')"), 'cut offer at 200 percent');
      await reveal('#animate-time-to-narration-status');
      await reveal('#animate-time-to-narration-result input[type=checkbox]');
      assert.equal(await evaluate("document.querySelector('.animate-time-to-narration-refusal').getAttribute('role')"), 'alert');
      assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-status').getAttribute('aria-live')"), 'polite');
      await click('#animate-time-to-narration-result input[type=checkbox]');
      assert.equal(await evaluate("document.querySelector('#animate-time-to-narration-result button').disabled"), false);
      assert.deepEqual(fingerprint(cutDir), cutBefore, 'Reading and selecting a cut do not write');
      assert.equal(await navigationHistory('match-cut'), cutHistory);
      await focus('#timeline-zoom-in');
      await key('Enter', 'Enter', 13, 0, '\r');
      await until(() => evaluate("(() => {const e=document.querySelector('#timeline .timeline-scroll');return e.scrollWidth > e.clientWidth;})()"), 'zoomed timeline overflow');
      const timeline = await evaluate("(() => {const e=document.querySelector('#timeline .timeline-scroll');" +
        "e.scrollLeft=e.scrollWidth;return {left:e.scrollLeft,width:e.clientWidth,content:e.scrollWidth};})()");
      assert.ok(timeline.content > timeline.width && timeline.left > 0, 'The timeline scrolls horizontally inside its own region');
      assert.deepEqual(fingerprint(responsive), before, 'Reflow and reading do not change project files');
      assert.equal(await navigationHistory('responsive-check'), beforeHistory, 'Reflow and reading do not change history');
      return { sizes: evidence, actualChromeZoom: actualZoom, breakpointFocus: true, draftAndDisclosureUnchanged: true, pendingSaveNotDuplicated: true, cutReadableAndUnchanged: true, filesAndHistoryUnchanged: true };
    } finally {
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      if (zoomChanged) await setChromeZoom(1);
    }
  });
  // Keep the full walkthrough's visibility checks intact. Hold the status
  // response at a known point to verify the live announcement independently
  // of how quickly the local preview worker finishes.
  const observedCounts = await evaluate("window.animateRawCounts || []");
  assert.deepEqual(observedCounts, [], 'Visible Animate text must not expose raw counts');
  const beforeProgress = fingerprint(copy);
  await browser.send('Page.addScriptToEvaluateOnNewDocument', { source:
    "(() => { const original = window.fetch.bind(window); window.fetch = (input, options) => " +
    "String(input).endsWith('/preview-status') ? Promise.resolve(new Response(" +
    "JSON.stringify({ready:360,total:1440}), {headers:{'Content-Type':'application/json'}})) : original(input, options); })();"
  });
  await browser.navigate(base + '/projects/check?mode=animate');
  await until(() => evaluate("document.querySelector('#preview-image-status')?.textContent === 'Preview ready to 0:12 of 0:48.'"),
    'video-time preview announcement');
  const progress = await evaluate("(() => {const e=document.querySelector('#preview-image-status');return {" +
    "text:e.textContent,role:e.getAttribute('role'),visibility:window.measureTaskVisibility('#preview-image-status')};})()");
  assert.equal(progress.role, 'status', 'Preview progress must be announced to assistive technology');
  assert.equal(progress.visibility.visible, true, 'Preview progress must be fully visible');
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  assert.deepEqual(await evaluate("window.animateRawCounts || []"), [], 'The progress announcement must use video time');
  assert.deepEqual(fingerprint(copy), beforeProgress, 'Reading preview progress must not write project files');

  assert.deepEqual(fingerprint(originalRoot), before, 'Generated source fixture changed');
  fixtureUnchanged = true;
  const stale = results.filter((r) => r.stale).map((r) => r.id);
  const unexpected = results.filter((r) => r.unexpected).map((r) => r.id);
  const failed = results.filter((r) => !r.pass).map((r) => r.id);
  console.log('# Editor timing walkthrough');
  console.log('\nBrowser: ' + browser.browser + ', headless, 1440 × 900. Synthetic eight-scene project, 48 s. Audio: ' + audioKind + '.');
  console.log('\nSource fixture hashes unchanged: ' + Object.keys(before).length + ' files. External requests blocked: ' + browser.blocked.length + '.');
  console.log('\nCompleted boundary check: ' + JSON.stringify(boundaryPicture)
    + '. Step and Play returned to video. Boundary project files unchanged.');
  console.log('\nKnown visibility failures: ' + ([...KNOWN_VISIBILITY_FAILURES].join(', ') || 'none') + '.');
  console.log('\nPreview progress: ' + progress.text + ' Visible, role=status. ' +
    'No raw counts observed. Project files unchanged. Synthetic status response.');
  console.log('\n| Task | Result | Clicks | Keys (count) | Elapsed | Saved value |\n| --- | --- | ---: | --- | ---: | --- |');
  for (const r of results) {
    const status = r.pass ? 'Pass' : r.known ? 'Fail (known)' : 'Fail';
    console.log('| ' + r.id + '. ' + r.name + ' | ' + status + ' | ' + r.clicks +
      ' | ' + ((r.keys.join(', ') || 'None') + ' (' + r.keys.length + ')') + ' | ' + r.elapsedMs + ' ms | ' + JSON.stringify(r.saved) + ' |');
  }
  for (const r of results) {
    console.log('\n## ' + r.id + '. ' + r.name);
    console.log('\nDiagnostic clicks without scrolling: ' + r.diagnosticClicks + '.');
    for (const c of r.controls) {
      const clipped = c.clips.filter((clip) => !clip.inside).map((clip) =>
        clip.panel + ' content (' + clip.contentX + ', ' + clip.contentY + '), scroll (' + clip.scrollLeft + ', ' + clip.scrollTop + ')');
      const position = 'window (' + Math.round(c.rect.left) + ', ' + Math.round(c.rect.top) + ')';
      console.log('- ' + c.action + ' ' + c.selector + ' [' + c.label + '] — ' +
        (c.visible ? 'visible' : 'NOT visible') + ', ' + position +
        (clipped.length ? ', clipped by ' + clipped.join('; ') : '') + (!c.inWindow ? ', outside window' : ''));
    }
    if (r.error !== null) console.log('- Error: ' + r.error);
  }
  console.log('\nFailed tasks: ' + (failed.join(', ') || 'none') + '. Unexpected failures: ' +
    (unexpected.join(', ') || 'none') + '. Stale known failures: ' + (stale.join(', ') || 'none') + '.');
  if (failed.length || stale.length || browser.blocked.length) process.exitCode = 1;
  if (browser.blocked.length) console.error('Blocked external requests:', browser.blocked);
} finally {
  browser?.close();
  await delay(1000);
  if (studio?.server.listening) await studio.close();
  // Chrome may release its profile files just after the process tree exits.
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  if (!fixtureUnchanged && results.length === 7) console.error('Fixture integrity was not confirmed.');
}
