import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listStudioProposals } from '../src/studio/proposals.js';
import { listStudioProjects } from '../src/studio/projects.js';
import {
  bindLaterRail,
  bindNewProject,
  isFolderSafeId,
  LATER_RAIL_IDS,
  narrationChipLabel,
  NEW_PROJECT_HELPER,
  newProjectComposeHref,
  projectCardHref,
  renderProjectCards,
  renderProposalLinks,
  sceneCountLabel,
  showHomeNotice,
  slugFolderIdFromName,
  validateNewProjectInput,
} from './workspace-home.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * A small document stand-in so home rendering can run without a browser.
 * @returns {any}
 */
function homeDocument() {
  /** @type {Map<string, any>} */
  const byId = new Map();

  /**
   * @param {string} tag
   */
  function createElement(tag) {
    let id = '';
    let textContent = '';
    /** @type {Record<string, Array<(event: any) => void>>} */
    const listeners = {};
    /** @type {any} */
    const el = {
      tag,
      children: /** @type {any[]} */ ([]),
      attrs: /** @type {Record<string, string>} */ ({}),
      className: '',
      hidden: false,
      disabled: false,
      href: '',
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
        if (name === 'href') el.href = String(value);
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
       * @param {(event: any) => void} fn
       */
      addEventListener(type, fn) {
        (listeners[type] ??= []).push(fn);
      },
      click() {
        const event = {
          prevented: false,
          preventDefault() {
            event.prevented = true;
          },
        };
        for (const fn of listeners.click ?? []) fn(event);
        return event;
      },
    };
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

/**
 * @param {any} el
 * @param {string} className
 * @param {any[]} [acc]
 */
function byClass(el, className, acc = []) {
  const names = String(el.className ?? '').split(/\s+/);
  if (names.includes(className)) acc.push(el);
  for (const child of el.children ?? []) byClass(child, className, acc);
  return acc;
}

test('a project card links to its project page and shows the name, scene count, and narration chip', () => {
  assert.equal(sceneCountLabel(0), '0 scenes');
  assert.equal(sceneCountLabel(1), '1 scene');
  assert.equal(sceneCountLabel(2), '2 scenes');
  assert.equal(narrationChipLabel('present'), 'narration ready');
  assert.equal(narrationChipLabel('missing'), 'narration missing');
  assert.equal(narrationChipLabel('ready'), null);
  assert.equal(narrationChipLabel('Draft'), null);
  assert.equal(projectCardHref('week one'), '/projects/week%20one');

  const doc = homeDocument();
  const list = doc.createElement('ul');
  renderProjectCards(doc, list, [
    {
      folderId: 'week one',
      name: 'Week one lesson',
      sceneCount: 2,
      narration: { status: 'present' },
      error: null,
    },
    {
      folderId: 'quiet',
      name: 'Week one lesson',
      sceneCount: 1,
      narration: { status: 'missing' },
      error: null,
    },
    {
      folderId: 'broken',
      name: null,
      error: { message: 'The folder has no project.json; it is not an Animation Studio project.' },
    },
    {
      folderId: 'odd',
      name: 'Odd state',
      sceneCount: 3,
      narration: { status: 'ready' },
      error: null,
    },
  ]);

  assert.equal(list.children.length, 4);
  const links = list.children.flatMap((item) => item.children.filter((child) => child.tag === 'a'));
  assert.equal(links.length, 3);
  assert.equal(links[0].getAttribute('href'), '/projects/week%20one');
  assert.equal(links[1].getAttribute('href'), '/projects/quiet');
  assert.equal(links[2].getAttribute('href'), '/projects/odd');
  assert.equal(byClass(links[0], 'project-card-name')[0].textContent, 'Week one lesson');
  assert.equal(byClass(links[1], 'project-card-name')[0].textContent, 'Week one lesson');
  assert.equal(byClass(links[0], 'project-card-scenes')[0].textContent, '2 scenes');
  assert.equal(byClass(links[1], 'project-card-scenes')[0].textContent, '1 scene');
  assert.equal(byClass(links[0], 'status-chip')[0].textContent, 'narration ready');
  assert.equal(byClass(links[1], 'status-chip')[0].textContent, 'narration missing');
  assert.equal(byClass(links[2], 'status-chip').length, 0);
  assert.match(list.children[2].textContent, /broken: The folder has no project\.json/);
  assert.equal(list.children[2].children.length, 0);

  const chips = byClass(list, 'status-chip').map((chip) => chip.textContent);
  assert.deepEqual(chips, ['narration ready', 'narration missing']);
  for (const chip of chips) {
    assert.notEqual(chip, 'Ready');
    assert.notEqual(chip, 'Draft');
    assert.notEqual(chip, 'In review');
  }

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const home = sliceBetween(html, 'id="view-home"', 'id="view-project"');
  assert.match(home, /id="project-list"/);
  assert.match(home, /id="home-heading"/);
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const loadHome = js.slice(js.indexOf('async function loadHome'), js.indexOf('async function loadProject'));
  assert.match(loadHome, /renderProjectCards\(document, projectList/);
  const homeModule = readFileSync(join(ROOT, 'studio', 'workspace-home.js'), 'utf8');
  assert.match(homeModule, /\/projects\/\$\{encodeURIComponent\(folderId\)\}/);
});

test('Later rail controls do not open invented pages', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const home = sliceBetween(html, 'id="view-home"', 'id="view-project"');
  assert.match(home, /<a id="rail-projects" class="rail-current" href="\/" aria-current="page">Projects<\/a>/);
  assert.equal(/href\s*=\s*["'][^"']*\/(templates|library|brand-kits|settings|renders)\b/i.test(home), false);
  for (const id of LATER_RAIL_IDS) {
    const button = home.match(new RegExp(`<button type="button" id="${id}" class="rail-item">([\\s\\S]*?)<\\/button>`));
    assert.ok(button, id);
    assert.equal(/href\s*=/.test(button[0]), false);
    assert.match(button[1], /Later/);
  }
  assert.equal(/<a[^>]+id="rail-(templates|library|brand-kits|settings)"/.test(home), false);

  const doc = homeDocument();
  for (const id of LATER_RAIL_IDS) {
    const button = doc.createElement('button');
    button.id = id;
  }
  const location = { pathname: '/', href: 'http://127.0.0.1:3856/' };
  bindLaterRail(doc, location);
  for (const id of LATER_RAIL_IDS) {
    const button = doc.getElementById(id);
    assert.equal(button.getAttribute('href'), null);
    const event = button.click();
    assert.equal(event.prevented, true);
    assert.equal(location.pathname, '/');
    assert.equal(location.href, 'http://127.0.0.1:3856/');
  }

  const away = { pathname: '/projects/demo', href: 'http://127.0.0.1:3856/projects/demo' };
  bindLaterRail(doc, away);
  doc.getElementById('rail-templates').click();
  assert.equal(away.pathname, '/projects/demo');
  assert.equal(away.href, 'http://127.0.0.1:3856/projects/demo');

  const source = readFileSync(join(ROOT, 'studio', 'workspace-home.js'), 'utf8');
  const binder = source.slice(source.indexOf('export function bindLaterRail'), source.indexOf('export function bindNewProject'));
  assert.equal(/location\.(href|assign|replace)\s*=/.test(binder), false);
  assert.equal(/history\.(pushState|replaceState)/.test(binder), false);
  assert.equal(/fetch\(/.test(source), false);
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /bindLaterRail\(document, window\.location\)/);
});

test('New project slug, validation, and Compose navigation target', () => {
  assert.equal(slugFolderIdFromName('Week one lesson'), 'week_one_lesson');
  assert.equal(slugFolderIdFromName('  '), '');
  assert.equal(slugFolderIdFromName('9 lives'), '9_lives');
  assert.equal(isFolderSafeId('lesson_1'), true);
  assert.equal(isFolderSafeId('../cut'), false);
  assert.equal(isFolderSafeId('-bad'), false);
  const valid = validateNewProjectInput('Lesson', 'lesson_1');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.body, { name: 'Lesson', folderId: 'lesson_1' });
  }
  const refused = validateNewProjectInput('', 'lesson');
  assert.equal(refused.ok, false);
  assert.match(refused.message, /name/);
  assert.equal(
    newProjectComposeHref('lesson_1', 'scn_001'),
    '/projects/lesson_1?mode=compose&scene=scn_001',
  );

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const home = sliceBetween(html, 'id="view-home"', 'id="view-project"');
  assert.match(home, /<button type="button" id="new-project"[^>]*>/);
  assert.equal(/<button[^>]*id="new-project"[^>]*disabled/.test(home), false);
  assert.match(home, new RegExp(NEW_PROJECT_HELPER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(home, /id="new-project-dialog"/);
  assert.match(home, /id="new-project-name"/);
  assert.match(home, /id="new-project-folder"/);
  assert.equal(/<a[^>]*id="new-project"/.test(home), false);

  const source = readFileSync(join(ROOT, 'studio', 'workspace-home.js'), 'utf8');
  const binder = source.slice(source.indexOf('export function bindNewProject'));
  assert.equal(/fetch\(/.test(binder), false);
  assert.equal(/\/api\//.test(binder), false);
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /bindNewProject\(document,\s*\{/);
  assert.match(js, /newProjectComposeHref/);
  assert.match(js, /api\('\/api\/projects',\s*\{[\s\S]*method:\s*'POST'/);
});

test('New project dialog posts through hooks and navigates in Compose', async () => {
  const doc = homeDocument();
  const button = doc.createElement('button');
  button.id = 'new-project';
  const dialog = doc.createElement('dialog');
  dialog.id = 'new-project-dialog';
  dialog.showModal = () => {};
  dialog.close = () => {};
  const form = doc.createElement('form');
  form.id = 'new-project-form';
  form.addEventListener = (type, fn) => {
    if (type === 'submit') form.submitHandler = fn;
  };
  const nameInput = doc.createElement('input');
  nameInput.id = 'new-project-name';
  nameInput.value = 'Fresh cut';
  const folderInput = doc.createElement('input');
  folderInput.id = 'new-project-folder';
  folderInput.value = 'fresh_cut';
  const errorBox = doc.createElement('p');
  errorBox.id = 'new-project-error';
  const cancelBtn = doc.createElement('button');
  cancelBtn.id = 'new-project-cancel';
  const submitBtn = doc.createElement('button');
  submitBtn.id = 'new-project-submit';
  form.append(nameInput, folderInput, errorBox, cancelBtn, submitBtn);
  dialog.append(form);
  doc.getElementById = (id) => {
    const map = {
      'new-project': button,
      'new-project-dialog': dialog,
      'new-project-form': form,
      'new-project-name': nameInput,
      'new-project-folder': folderInput,
      'new-project-error': errorBox,
      'new-project-cancel': cancelBtn,
      'new-project-submit': submitBtn,
    };
    return map[id] ?? null;
  };

  /** @type {{ body?: any, folderId?: string, sceneId?: string | null }} */
  const calls = {};
  bindNewProject(doc, {
    async createProject(body) {
      calls.body = body;
      return { ok: true, folderId: 'fresh_cut', sceneId: 'scn_001' };
    },
    navigateToCompose(folderId, sceneId) {
      calls.folderId = folderId;
      calls.sceneId = sceneId;
    },
  });
  assert.equal(button.disabled, false);
  await form.submitHandler?.({ preventDefault() {} });
  assert.deepEqual(calls.body, { name: 'Fresh cut', folderId: 'fresh_cut' });
  assert.equal(calls.folderId, 'fresh_cut');
  assert.equal(calls.sceneId, 'scn_001');

  folderInput.value = '../cut';
  errorBox.hidden = true;
  errorBox.textContent = '';
  await form.submitHandler?.({ preventDefault() {} });
  assert.equal(calls.folderId, 'fresh_cut');
  assert.equal(errorBox.hidden, false);
  assert.match(errorBox.textContent, /Project id/);
});

test('New project dialog starts on 16:9 and posts the chosen frame size', async () => {
  const doc = homeDocument();
  const ids = [
    'new-project', 'new-project-dialog', 'new-project-form', 'new-project-name',
    'new-project-folder', 'new-project-size', 'new-project-error', 'new-project-cancel', 'new-project-submit',
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, doc.createElement('div')]));
  const form = elements['new-project-form'];
  form.addEventListener = (type, fn) => {
    if (type === 'submit') form.submitHandler = fn;
  };
  const button = elements['new-project'];
  button.addEventListener = (type, fn) => {
    if (type === 'click') button.clickHandler = fn;
  };
  const size = elements['new-project-size'];
  size.value = '1350x1080';
  doc.getElementById = (id) => elements[id] ?? null;

  /** @type {any[]} */
  const bodies = [];
  bindNewProject(doc, {
    async createProject(body) {
      bodies.push(body);
      return { ok: true };
    },
    navigateToCompose() {},
  });
  button.clickHandler({ preventDefault() {} });
  assert.equal(size.value, '1920x1080');

  size.value = '1080x1920';
  elements['new-project-name'].value = 'Story';
  elements['new-project-folder'].value = 'story';
  await form.submitHandler({ preventDefault() {} });
  assert.deepEqual(bodies, [{ name: 'Story', folderId: 'story', size: { width: 1080, height: 1920 } }]);

  size.value = '640x480';
  await form.submitHandler({ preventDefault() {} });
  assert.equal(bodies.length, 1);
  assert.match(elements['new-project-error'].textContent, /five frame sizes/);
});

test('a missing projects folder and an empty folder still explain themselves on home', () => {
  const missingDir = join(tmpdir(), `studio-home-missing-${Date.now()}-absent`);
  const emptyDir = mkdtempSync(join(tmpdir(), 'studio-home-empty-'));
  try {
    const missing = listStudioProjects(missingDir);
    const empty = listStudioProjects(emptyDir);
    assert.equal(missing.ok, true);
    assert.equal(empty.ok, true);
    const doc = homeDocument();
    const note = doc.createElement('p');
    showHomeNotice(note, missing.ok ? missing.message : '');
    assert.equal(note.hidden, false);
    assert.match(note.textContent, /does not exist yet/);
    assert.match(note.textContent, /Create it and save a pilot project there/);
    showHomeNotice(note, empty.ok ? empty.message : '');
    assert.equal(note.hidden, false);
    assert.match(note.textContent, /No saved projects/);
    assert.match(note.textContent, /Save a pilot project folder there/);
    showHomeNotice(note, null);
    assert.equal(note.hidden, true);
    assert.equal(note.textContent, '');

    const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
    const home = sliceBetween(html, 'id="view-home"', 'id="view-project"');
    assert.match(home, /id="home-message"/);
    const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
    const loadHome = js.slice(js.indexOf('async function loadHome'), js.indexOf('async function loadProject'));
    assert.match(loadHome, /showHomeNotice\(homeMessage, body\.message\)/);
    assert.match(loadHome, /showHomeNotice\(homeMessage, body\.errors\?\.\[0\]\?\.message/);
  } finally {
    rmSync(emptyDir, { recursive: true, force: true });
  }
});

test('path proposals stay listed on the home page', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const home = sliceBetween(html, 'id="view-home"', 'id="view-project"');
  assert.match(home, /id="proposals-home-heading"[^>]*>Path proposals/);
  assert.match(home, /id="proposal-list"/);
  assert.match(html, /class="skip-link" href="#main"/);

  const doc = homeDocument();
  const list = doc.createElement('ul');
  renderProposalLinks(doc, list, [
    { folderId: 'fixture cards', error: null, approved: false, resolvedCount: 1, regionCount: 2 },
    { folderId: 'bad prop', error: { message: 'Could not read proposal.' } },
  ]);
  const link = list.children[0].children[0];
  assert.equal(link.tag, 'a');
  assert.equal(link.getAttribute('href'), '/proposals/fixture%20cards');
  assert.equal(link.textContent, 'fixture cards (1/2 resolved)');
  assert.equal(list.children[1].children.length, 0);
  assert.equal(list.children[1].textContent, 'bad prop: Could not read proposal.');

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const loadHome = js.slice(js.indexOf('async function loadHome'), js.indexOf('async function loadProject'));
  assert.match(loadHome, /api\('\/api\/proposals'\)/);
  assert.match(loadHome, /renderProposalLinks\(document, proposalList/);
  const css = readFileSync(join(ROOT, 'studio', 'studio.css'), 'utf8');
  assert.match(css, /button:focus-visible/);
  assert.match(css, /--brand:\s*#6C3BFF/);
});

test('opening a path proposal from the home shell returns to that shell', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const home = sliceBetween(html, 'id="view-home"', 'id="view-project"');
  assert.match(home, /class="studio-rail"/);
  assert.match(home, /<a id="rail-projects" class="rail-current" href="\/" aria-current="page">Projects<\/a>/);
  assert.match(home, /id="rail-templates"[\s\S]*Later/);
  assert.match(home, /id="rail-library"[\s\S]*Later/);
  assert.match(home, /id="rail-brand-kits"[\s\S]*Later/);
  assert.match(home, /id="rail-settings"[\s\S]*Later/);
  assert.match(home, /id="project-list"/);
  assert.match(home, /id="proposals-home-heading"[^>]*>Path proposals/);
  assert.match(home, /id="proposals-home-message"/);
  assert.match(home, /id="proposal-list"/);
  assert.ok(home.indexOf('class="studio-rail"') < home.indexOf('id="proposal-list"'));
  assert.ok(home.indexOf('id="project-list"') < home.indexOf('id="proposal-list"'));

  const proposal = html.slice(html.indexOf('id="view-proposal"'));
  assert.match(proposal, /<a href="\/" id="proposal-home-link" class="home-link">/);
  assert.match(proposal, /<span class="wordmark"><strong>Animation<\/strong> Studio<\/span>/);
  assert.match(proposal, /<a href="\/" id="proposal-back-link">All proposals<\/a>/);
  assert.match(proposal, /id="region-canvas"/);
  assert.match(proposal, /id="btn-resolve-region"/);
  assert.match(proposal, /id="btn-approve-proposal"/);
  assert.equal(/href="\/proposals\/?"/.test(proposal), false);

  const doc = homeDocument();
  const list = doc.createElement('ul');
  renderProposalLinks(doc, list, [
    { folderId: '005a', error: null, approved: false, resolvedCount: 0, regionCount: 3 },
  ]);
  assert.equal(list.children[0].children[0].getAttribute('href'), '/proposals/005a');

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const loadHome = js.slice(js.indexOf('async function loadHome'), js.indexOf('async function loadProject'));
  assert.match(loadHome, /setSiteHeaderVisible\(true\)/);
  assert.match(loadHome, /homeView\?\.removeAttribute\('hidden'\)/);
  assert.match(loadHome, /renderProjectCards\(document, projectList/);
  assert.match(loadHome, /renderProposalLinks\(document, proposalList/);
  assert.match(loadHome, /showHomeNotice\(\s*proposalsHomeMessage,\s*proposals\.body\.message\s*\)/);
  assert.match(
    loadHome,
    /showHomeNotice\(\s*proposalsHomeMessage,\s*proposals\.body\.errors\?\.\[0\]\?\.message/,
  );
  const loadProposal = js.slice(
    js.indexOf('async function loadProposal(proposalId)'),
    js.indexOf('async function runPathAction'),
  );
  assert.match(loadProposal, /setSiteHeaderVisible\(false\)/);
  assert.match(loadProposal, /homeView\?\.setAttribute\('hidden'/);
  assert.match(loadProposal, /proposalView\?\.removeAttribute\('hidden'\)/);
  assert.equal(/renderProposalLinks|project-list|replaceChildren\(\)/.test(loadProposal), false);
  const route = js.slice(js.indexOf('async function route()'), js.indexOf('btnStepBack.addEventListener'));
  assert.match(route, /const proposalId = routeProposalId\(\)/);
  assert.match(route, /await loadProposal\(proposalId\)/);
  assert.match(route, /await loadHome\(\)/);
  assert.ok(route.indexOf('await loadProposal(proposalId)') < route.indexOf('await loadHome()'));
  assert.match(js, /JSON\.stringify\(\{ regionId: selectedRegionId, note \}\)/);
  assert.match(js, /body: '\{\}'/);

  const missingDir = join(tmpdir(), `studio-proposals-missing-${Date.now()}-absent`);
  const emptyDir = mkdtempSync(join(tmpdir(), 'studio-proposals-empty-'));
  try {
    const missing = listStudioProposals(missingDir);
    const empty = listStudioProposals(emptyDir);
    assert.equal(missing.ok, true);
    assert.equal(missing.exists, false);
    assert.deepEqual(missing.proposals, []);
    const note = doc.createElement('p');
    showHomeNotice(note, missing.ok ? missing.message : '');
    assert.equal(note.hidden, false);
    assert.match(note.textContent, /does not exist yet/);
    assert.match(note.textContent, /Create it and run propose-paths into a child folder/);
    assert.equal(empty.ok, true);
    assert.equal(empty.exists, true);
    assert.deepEqual(empty.proposals, []);
    showHomeNotice(note, empty.ok ? empty.message : 'failed');
    assert.equal(note.hidden, true);
    assert.equal(note.textContent, '');
  } finally {
    rmSync(emptyDir, { recursive: true, force: true });
  }
});
