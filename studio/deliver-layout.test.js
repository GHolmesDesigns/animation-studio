import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OUTPUT_ROWS,
  preflightItems,
  renderExportQueueResult,
  renderOutputMatrix,
  renderPreflight,
} from './deliver-layout.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * A small document stand-in so Deliver can be rendered without a browser.
 * @returns {any}
 */
function deliverDocument() {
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
      listeners: /** @type {Record<string, (...args: any[]) => void>} */ ({}),
      className: '',
      hidden: false,
      type: '',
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
        el.listeners[type] = fn;
      },
    };
    return el;
  }

  return {
    createElement,
    /**
     * @param {string} text
     */
    createTextNode(text) {
      return { textContent: String(text), children: /** @type {any[]} */ ([]) };
    },
    /**
     * @param {string} id
     */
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
  for (const child of el.children ?? []) {
    if (child && typeof child === 'object') walk(child, acc);
  }
  return acc;
}

/**
 * @param {any} el
 */
function textOf(el) {
  const own = typeof el?.textContent === 'string' ? el.textContent : '';
  const nested = (el?.children ?? []).map((child) => textOf(child)).join('');
  return `${own}${nested}`;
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
 * @param {string} html
 */
function deliverHtml(html) {
  return sliceBetween(html, 'id="mode-panel-deliver"', 'id="view-proposal"');
}

test('preflight chips follow narration on the project summary and still render when it is missing', () => {
  const doc = deliverDocument();
  const list = doc.createElement('ul');
  const present = {
    folderId: 'lesson',
    name: 'Week one',
    size: { width: 1080, height: 1350 },
    narration: {
      status: 'present',
      file: 'audio/narration.wav',
      durationTicks: 800,
      words: [{ index: 0, text: 'Hello', startTicks: 0 }],
    },
  };
  assert.doesNotThrow(() => renderPreflight(doc, list, present));
  const presentNarration = walk(list).find((el) => el.getAttribute?.('data-preflight') === 'narration');
  const presentFrame = walk(list).find((el) => el.getAttribute?.('data-preflight') === 'frame-project');
  assert.equal(presentNarration.getAttribute('data-state'), 'present');
  assert.equal(presentNarration.textContent, 'Present');
  assert.equal(presentFrame.getAttribute('data-state'), 'ready');
  assert.equal(presentFrame.textContent, 'Ready');
  assert.match(textOf(list), /1080×1350, 30 fps frame/);
  assert.match(textOf(list), /4K frame/);
  assert.match(textOf(list), /Multi-aspect/);
  assert.equal(walk(list).some((el) => el.tag === 'button'), false);

  const missingSummaries = [
    { narration: { status: 'missing', words: [] } },
    { narration: null },
    {},
    null,
  ];
  for (const project of missingSummaries) {
    assert.doesNotThrow(() => {
      renderPreflight(doc, list, project);
      renderOutputMatrix(doc, doc.createElement('tbody'), null);
      renderExportQueueResult(doc, doc.createElement('div'), { ok: false, cancelled: true });
    });
    const narration = walk(list).find((el) => el.getAttribute?.('data-preflight') === 'narration');
    const frame = walk(list).find((el) => el.getAttribute?.('data-preflight') === 'frame-project');
    assert.match(textOf(list), /Project size, 30 fps frame/);
    assert.equal(narration.textContent, 'Missing');
    assert.equal(narration.getAttribute('data-state'), 'missing');
    assert.equal(frame.textContent, 'Ready');
    assert.equal(textOf(list).includes('Present'), false);
    assert.equal(preflightItems(project).some((item) => item.detail === 'Missing'), true);
  }

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const deliver = deliverHtml(html);
  assert.match(deliver, /id="preflight-heading"/);
  assert.match(deliver, /id="preflight-list"/);
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /renderPreflight\(document, preflightList, project\)/);
});

test('only the MP4 row at the project size is tied to the export button and Later rows do not post', () => {
  assert.deepEqual(
    OUTPUT_ROWS.map((row) => [row.format, row.resolution, row.language, row.state]),
    [
      ['MP4', 'project', 'English', 'today'],
      ['MP4', '4K', 'English', 'later'],
      ['Other', 'project', 'English', 'later'],
      ['MP4', 'Multi-aspect', 'English', 'later'],
    ],
  );
  assert.equal(OUTPUT_ROWS.filter((row) => row.state === 'today').length, 1);

  const doc = deliverDocument();
  const tbody = doc.createElement('tbody');
  const exportButton = doc.createElement('button');
  exportButton.id = 'btn-export';
  exportButton.textContent = 'Export narrated MP4';
  let mintedButtons = 0;
  const creating = doc.createElement;
  doc.createElement = (tag) => {
    if (tag === 'button') mintedButtons += 1;
    return creating(tag);
  };
  renderOutputMatrix(doc, tbody, exportButton, { width: 1350, height: 1080 });
  assert.equal(mintedButtons, 0);
  assert.equal(tbody.children.length, OUTPUT_ROWS.length);

  const today = tbody.children.filter((row) => row.getAttribute('data-state') === 'today');
  assert.equal(today.length, 1);
  assert.equal(today[0].getAttribute('data-format'), 'MP4');
  assert.equal(today[0].getAttribute('data-resolution'), 'project');
  assert.match(textOf(today[0]), /1350×1080, 30 fps/);
  assert.equal(walk(today[0]).some((el) => el.id === 'btn-export'), true);
  assert.match(textOf(today[0]), /English/);
  assert.match(textOf(today[0]), /Today/);

  const later = tbody.children.filter((row) => row.getAttribute('data-state') === 'later');
  assert.equal(later.length, 3);
  for (const row of later) {
    assert.equal(walk(row).some((el) => el.tag === 'button'), false);
    assert.equal(walk(row).some((el) => el.id === 'btn-export'), false);
    assert.match(textOf(row), /Later/);
    assert.match(textOf(row), /English/);
    assert.equal(row.listeners.click, undefined);
  }

  const layout = readFileSync(join(ROOT, 'studio', 'deliver-layout.js'), 'utf8');
  assert.equal(/\bfetch\s*\(/.test(layout), false);
  assert.equal(/\/api\/projects\//.test(layout), false);
  assert.equal(/streamExport/.test(layout), false);
  assert.equal(/method:\s*['"]POST['"]/.test(layout), false);
  const matrixSource = layout.slice(
    layout.indexOf('export function renderOutputMatrix'),
    layout.indexOf('export function renderExportQueueResult'),
  );
  assert.equal(/addEventListener/.test(matrixSource), false);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const deliver = deliverHtml(html);
  const body = sliceBetween(deliver, 'id="output-matrix-body"', '</tbody>');
  const rows = body.split(/<tr\b/).slice(1);
  assert.equal(rows.length, 4);
  const actionable = rows.filter((row) => row.includes('id="btn-export"'));
  assert.equal(actionable.length, 1);
  assert.match(actionable[0], /data-format="MP4"/);
  assert.match(actionable[0], /data-resolution="project"/);
  assert.match(actionable[0], />Project size, 30 fps</);
  assert.match(actionable[0], /data-state="today"/);
  assert.match(actionable[0], />Today</);
  for (const row of rows) {
    if (!row.includes('data-state="later"')) continue;
    assert.equal(/<button/i.test(row), false);
    assert.equal(/btn-export/.test(row), false);
    assert.equal(/\/export/.test(row), false);
    assert.match(row, />Later</);
  }
  assert.equal(/<select/i.test(deliver), false);
  assert.equal(rows.every((row) => row.includes('>English<')), true);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /renderOutputMatrix\(document, outputMatrixBody, btnExport\)/);
  assert.match(js, /renderOutputMatrix\(document, outputMatrixBody, btnExport, project\.size\)/);
  assert.equal(js.match(/await streamExport\(/g)?.length, 1);
  assert.equal(js.match(/JSON\.stringify\(\{ stream: true \}\)/g)?.length, 1);
  const exportClick = js.slice(
    js.indexOf("btnExport.addEventListener('click'"),
    js.indexOf('btnRegionPrev?.addEventListener'),
  );
  assert.match(exportClick, /await streamExport\(/);
  assert.equal(/output-matrix|data-state|Later/.test(exportClick), false);
});

test('the queue keeps progress and result, and a cancel does not list an artifact', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const deliver = deliverHtml(html);
  const queueAt = deliver.indexOf('id="queue-heading"');
  const exportButtonAt = deliver.indexOf('id="btn-export"');
  assert.ok(queueAt !== -1 && exportButtonAt !== -1 && exportButtonAt < queueAt);
  for (const id of ['btn-export-cancel', 'export-progress', 'export-progress-bar', 'export-progress-label', 'export-status', 'export-result']) {
    const at = deliver.indexOf(`id="${id}"`);
    assert.ok(at > queueAt, `${id} stays in the queue`);
  }

  const doc = deliverDocument();
  const result = doc.createElement('div');
  result.hidden = true;
  renderExportQueueResult(doc, result, {
    ok: false,
    cancelled: true,
    artifact: { path: 'C:/renders/should-not-appear.mp4', folder: 'C:/renders' },
  });
  assert.equal(result.hidden, true);
  assert.equal(result.children.length, 0);
  assert.equal(textOf(result).includes('should-not-appear'), false);
  assert.equal(textOf(result).includes('Open folder'), false);

  /** @type {string[]} */
  const opened = [];
  const artifact = {
    path: 'C:/renders/export.mp4',
    durationSec: 1.5,
    frameCount: 45,
    fileSize: 1200,
    folder: 'C:/renders',
    folderUrl: '/files/renders',
  };
  renderExportQueueResult(doc, result, { ok: true, artifact }, {
    onOpenFolder(folder) {
      opened.push(folder);
    },
  });
  assert.equal(result.hidden, false);
  assert.match(textOf(result), /Output: C:\/renders\/export\.mp4/);
  assert.match(textOf(result), /Length: 1\.5 s/);
  assert.doesNotMatch(textOf(result), /Frames: 45/);
  assert.match(textOf(result), /File size: 1200 bytes/);
  const open = walk(result).find((el) => el.tag === 'button' && el.textContent === 'Open folder');
  const link = walk(result).find((el) => el.tag === 'a');
  assert.ok(open);
  assert.equal(link.href, '/files/renders');
  assert.equal(link.textContent, 'Folder link');
  open.listeners.click();
  assert.deepEqual(opened, ['C:/renders']);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const exportClick = js.slice(
    js.indexOf("btnExport.addEventListener('click'"),
    js.indexOf('btnRegionPrev?.addEventListener'),
  );
  assert.match(exportClick, /renderExportQueueResult\(document, exportResult, \{ ok: false, cancelled: true \}\)/);
  assert.match(exportClick, /renderExportQueueResult\(document, exportResult, \{ ok: false, cancelled \}\)/);
  assert.match(exportClick, /renderExportQueueResult\(document, exportResult, \{ ok: true, artifact \}/);
  assert.match(exportClick, /onOpenFolder\(folder\)/);
  assert.match(exportClick, /\/api\/reveal/);
  assert.equal(/Output: \$\{artifact\.path\}/.test(exportClick), false);
});

test('preflight names the hand in use, says when none is set, and shows a refusal reason', () => {
  const doc = deliverDocument();
  const list = doc.createElement('ul');
  const chip = () => walk(list).find((el) => el.getAttribute?.('data-preflight') === 'hand');

  renderPreflight(doc, list, { hand: { status: 'set', id: 'hand-right-marker', message: 'x' } });
  assert.equal(chip().textContent, 'In use: hand-right-marker');
  assert.equal(chip().getAttribute('data-state'), 'present');

  for (const project of [{ hand: { status: 'none', message: 'x' } }, {}, null]) {
    renderPreflight(doc, list, project);
    assert.match(chip().textContent, /None set.*placeholder marker/);
    assert.equal(chip().getAttribute('data-state'), 'missing');
  }

  renderPreflight(doc, list, { hand: { status: 'refused', message: 'The hand "h" was refused: tip layer.' } });
  assert.match(chip().textContent, /Refused\. The hand "h" was refused: tip layer\./);
});
