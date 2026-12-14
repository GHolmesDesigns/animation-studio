// @ts-check
// Studio PSD upload and scene import (C123).
//
// The upload is streamed to disk and kept under the project as its SHA-256.
// Layer pixels are decoded in the process sandbox; a refusal writes nothing.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync, copyFileSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, openSync,
  readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { findDuplicateDrawNumbers, parseDrawNumber, parseLetterDrawNumber } from '../scene/draw-order.js';
import { MANIFEST_FILE, SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { PSD_LIMITS, PsdError, readPsdLayerTree } from '../scene/psd-layers.js';
import { inspectPsdHeader } from '../scene/psd-rgba.js';
import { sandboxFlags } from '../scene/sandbox.js';
import { compositeOverWhite } from '../scene/ssim.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { applyStudioProjectEdit, openStudioProject } from './projects.js';
import { studioError } from './paths.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('../scene/psd-layers.js').PsdTree} PsdTree
 * @typedef {import('../scene/psd-layers.js').PsdNode} PsdNode
 * @typedef {import('node:http').IncomingMessage} IncomingMessage
 */

const here = fileURLToPath(new URL('.', import.meta.url));
const WORKER = join(here, '../scene/psd-decode-worker.js');
const LAYER_ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const UPLOAD_ID = /^[a-f0-9]{64}$/;

/**
 * Files the decoder child is allowed to read: its own source and the upload.
 * @param {string} psdPath
 */
export function psdDecoderReads(psdPath) {
  return [
    WORKER,
    join(here, '../scene/psd-rgba.js'),
    join(here, '../scene/psd-layers.js'),
    psdPath,
  ];
}

/**
 * Node arguments that start the decoder sandbox, before the script path.
 * @param {string} psdPath
 */
export function psdDecoderSandboxArgs(psdPath) {
  return [...sandboxFlags(psdDecoderReads(psdPath)), '--max-old-space-size=2048'];
}

/**
 * @param {PsdNode[]} nodes
 * @param {string[]} names
 */
function collectLayerNames(nodes, names) {
  for (const node of nodes) {
    if (node.kind === 'group') collectLayerNames(node.children, names);
    else names.push(node.name);
  }
}

/**
 * Top-level groups, top of the stack first. Layer count includes nested layers.
 * @param {PsdTree} tree
 */
export function summarizePsdGroups(tree) {
  /** @type {{ name: string, layerCount: number, numberedLayers: number }[]} */
  const groups = [];
  for (let i = tree.nodes.length - 1; i >= 0; i -= 1) {
    const node = tree.nodes[i];
    if (node.kind !== 'group') continue;
    /** @type {string[]} */
    const names = [];
    collectLayerNames(node.children, names);
    groups.push({
      name: node.name,
      layerCount: names.length,
      numberedLayers: names.filter((name) => parseDrawNumber(name) !== null).length,
    });
  }
  return groups;
}

/**
 * @param {PsdTree} tree
 * @param {string} name
 * @returns {{ ok: true, names: string[] } | { ok: false, errors: StudioError[] }}
 */
function resolveTopLevelGroup(tree, name) {
  const matches = tree.nodes.filter((node) => node.kind === 'group' && node.name === name);
  if (matches.length === 1) {
    /** @type {string[]} */
    const names = [];
    collectLayerNames(matches[0].children, names);
    return { ok: true, names };
  }
  let nested = false;
  const walk = (/** @type {PsdNode[]} */ nodes) => {
    for (const node of nodes) {
      if (node.kind !== 'group') continue;
      walk(node.children);
      for (const child of node.children) {
        if (child.kind === 'group' && child.name === name) nested = true;
      }
    }
  };
  walk(tree.nodes);
  const message = nested
    ? `Group ${JSON.stringify(name)} is inside another group. Choose a top-level group.`
    : `The PSD has no top-level group ${JSON.stringify(name)}.`;
  return {
    ok: false,
    errors: [studioError('psd.group-unknown', '/group', message)],
  };
}

/**
 * @param {string} name
 */
function layerIdentity(name) {
  const slug = /^[A-Za-z]$/.test(name)
    ? name.toLowerCase()
    : name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  const id = `lyr_${slug}`;
  if (slug === '' || !LAYER_ID.test(id)) return null;
  return { id, file: `layers/${slug}.png` };
}

/**
 * @param {string} projectDir
 * @param {string} uploadId
 * @returns {{ ok: true, path: string } | { ok: false, errors: StudioError[] }}
 */
function resolveUploadFile(projectDir, uploadId) {
  const refused = {
    ok: /** @type {const} */ (false),
    errors: [studioError('psd.unknown', '/uploadId', 'That PSD is not in this project.')],
  };
  if (!UPLOAD_ID.test(uploadId)) return refused;
  const uploads = join(projectDir, 'uploads');
  const candidate = join(uploads, `${uploadId}.psd`);
  try {
    if (!existsSync(candidate) || !statSync(candidate).isFile()) return refused;
    const root = realpathSync(uploads);
    const real = realpathSync(candidate);
    const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
    if (!real.startsWith(prefix)) return refused;
    return { ok: true, path: real };
  } catch {
    return refused;
  }
}

/**
 * @param {string} file
 */
function readHeader(file) {
  const fd = openSync(file, 'r');
  try {
    const buf = Buffer.alloc(26);
    const n = readSync(fd, buf, 0, 26, 0);
    return inspectPsdHeader(buf.subarray(0, n));
  } finally {
    closeSync(fd);
  }
}

/**
 * @param {IncomingMessage} req
 * @param {string} dest
 * @param {number} declaredLength
 */
function streamToFile(req, dest, declaredLength) {
  const hash = createHash('sha256');
  let received = 0;
  const hasher = new Transform({
    transform(chunk, _encoding, callback) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      received += buf.length;
      if (received > declaredLength) {
        callback(Object.assign(new Error('The upload is larger than Content-Length.'), { code: 'psd.too-large' }));
        return;
      }
      hash.update(buf);
      callback(null, buf);
    },
  });
  return pipeline(req, hasher, createWriteStream(dest)).then(() => {
    if (received !== declaredLength) {
      return {
        ok: /** @type {const} */ (false),
        code: 'psd.disconnected',
        message: 'The upload disconnected before the PSD finished.',
      };
    }
    return {
      ok: /** @type {const} */ (true),
      sha256: hash.digest('hex'),
      bytes: received,
    };
  }).catch((error) => {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code;
    if (code === 'psd.too-large') {
      return {
        ok: /** @type {const} */ (false),
        code: 'psd.too-large',
        message: `The PSD is larger than ${PSD_LIMITS.fileBytes} bytes.`,
      };
    }
    if (code === 'EACCES' || code === 'ENOSPC' || code === 'EROFS') {
      return {
        ok: /** @type {const} */ (false),
        code: 'psd.unreadable',
        message: 'The upload could not be stored.',
      };
    }
    return {
      ok: /** @type {const} */ (false),
      code: 'psd.disconnected',
      message: 'The upload disconnected before the PSD finished.',
    };
  });
}

/**
 * @param {string} from
 * @param {string} to
 */
function moveIntoPlace(from, to) {
  try {
    renameSync(from, to);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EXDEV') throw error;
    copyFileSync(from, to);
    unlinkSync(from);
  }
}

/**
 * Stream a PSD into the project folder, named by its SHA-256.
 * A refusal leaves the project folder untouched.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {IncomingMessage} req
 */
export async function storeStudioPsd(projectsDir, projectId, req) {
  const type = String(req.headers['content-type'] ?? '');
  if (!type.toLowerCase().startsWith('application/octet-stream')) {
    return {
      ok: false,
      errors: [studioError(
        'psd.content-type',
        '/content-type',
        'Upload the PSD as application/octet-stream.',
      )],
    };
  }
  const declared = req.headers['content-length'];
  if (declared === undefined || !/^\d+$/.test(String(declared))) {
    return {
      ok: false,
      errors: [studioError(
        'psd.content-length',
        '/content-length',
        'The upload needs a Content-Length.',
      )],
    };
  }
  const length = Number(declared);
  if (!Number.isSafeInteger(length)) {
    return {
      ok: false,
      errors: [studioError(
        'psd.content-length',
        '/content-length',
        'The upload needs a Content-Length.',
      )],
    };
  }
  if (length > PSD_LIMITS.fileBytes) {
    return {
      ok: false,
      errors: [studioError(
        'psd.too-large',
        '/content-length',
        `The PSD is larger than ${PSD_LIMITS.fileBytes} bytes.`,
      )],
    };
  }

  const opened = openStudioProject(projectsDir, projectId);
  if (!opened.ok) return opened;
  const projectDir = opened.project.directory;
  if (projectDir === null) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }

  const tempDir = mkdtempSync(join(tmpdir(), 'studio-psd-'));
  const tempFile = join(tempDir, 'upload.psd');
  const uploads = join(projectDir, 'uploads');
  let stored = false;
  let createdUploads = false;
  try {
    const streamed = await streamToFile(req, tempFile, length);
    if (!streamed.ok) {
      return { ok: false, errors: [studioError(streamed.code, '/', streamed.message)] };
    }
    const header = readHeader(tempFile);
    if (!header.ok) {
      return { ok: false, errors: [studioError(header.code, '/file', header.message)] };
    }
    let tree;
    try {
      tree = readPsdLayerTree(readFileSync(tempFile));
    } catch (error) {
      const message = error instanceof PsdError ? error.message : 'The PSD could not be read.';
      return { ok: false, errors: [studioError('psd.unreadable', '/file', message)] };
    }
    if (!existsSync(uploads)) {
      mkdirSync(uploads, { recursive: true });
      createdUploads = true;
    }
    const dest = join(uploads, `${streamed.sha256}.psd`);
    const duplicate = existsSync(dest);
    if (!duplicate) moveIntoPlace(tempFile, dest);
    stored = true;
    return {
      ok: true,
      uploadId: streamed.sha256,
      duplicate,
      bytes: streamed.bytes,
      groups: summarizePsdGroups(tree),
    };
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
    if (!stored && createdUploads) rmSync(uploads, { recursive: true, force: true });
  }
}

/**
 * @param {string} psdPath
 * @param {string} groupName
 * @param {string[]} expectedNames
 * @returns {{ ok: true, width: number, height: number, layers: any[] } | { ok: false, errors: StudioError[] }}
 */
function decodeGroup(psdPath, groupName, expectedNames) {
  const run = spawnSync(
    process.execPath,
    [...psdDecoderSandboxArgs(psdPath), WORKER, psdPath, groupName],
    {
      timeout: 120_000,
      maxBuffer: 256 * 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
      env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
    },
  );
  if (run.error) {
    const timedOut = /** @type {NodeJS.ErrnoException} */ (run.error).code === 'ETIMEDOUT';
    return {
      ok: false,
      errors: [studioError(
        'psd.unreadable',
        '/file',
        timedOut
          ? 'Decoding the PSD took too long and was stopped. Nothing was written.'
          : `The PSD decoder could not run: ${run.error.message}`,
      )],
    };
  }
  if (run.status !== 0) {
    return {
      ok: false,
      errors: [studioError(
        'psd.unreadable',
        '/file',
        'The PSD decoder stopped unexpectedly. Nothing was written.',
      )],
    };
  }
  /** @type {any} */
  let result;
  try {
    result = JSON.parse(run.stdout);
  } catch {
    return {
      ok: false,
      errors: [studioError('psd.unreadable', '/file', 'The PSD decoder returned output that is not JSON.')],
    };
  }
  if (result?.ok === false && typeof result.code === 'string' && typeof result.message === 'string') {
    const code = result.code === 'psd.compression' ? 'psd.compression' : 'psd.unreadable';
    return { ok: false, errors: [studioError(code, '/file', String(result.message).slice(0, 500))] };
  }
  if (result?.ok !== true || !Array.isArray(result.layers)) {
    return {
      ok: false,
      errors: [studioError('psd.unreadable', '/file', 'The PSD decoder returned an unexpected result.')],
    };
  }
  const names = result.layers.map((/** @type {any} */ layer) => layer?.name);
  if (names.length !== expectedNames.length || names.some((/** @type {unknown} */ name, /** @type {number} */ i) => name !== expectedNames[i])) {
    return {
      ok: false,
      errors: [studioError('psd.unreadable', '/file', 'The decoded layers do not match the PSD group.')],
    };
  }
  return { ok: true, width: result.width, height: result.height, layers: result.layers };
}

/**
 * @param {any} layer
 * @param {number} canvasW
 * @param {number} canvasH
 */
function readCrop(layer, canvasW, canvasH) {
  if (typeof layer?.name !== 'string' || typeof layer.hidden !== 'boolean') return null;
  if (layer.pixels === null) return { empty: /** @type {const} */ (true), name: layer.name, hidden: layer.hidden };
  const pixels = layer.pixels;
  if (!pixels || typeof pixels !== 'object') return null;
  const { x, y, width, height, rgba } = pixels;
  if (![x, y, width, height].every((n) => Number.isInteger(n))) return null;
  if (width < 1 || height < 1 || x < 0 || y < 0 || x + width > canvasW || y + height > canvasH) return null;
  if (typeof rgba !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(rgba)) return null;
  const buf = Buffer.from(rgba, 'base64');
  if (buf.length !== width * height * 4) return null;
  return {
    empty: /** @type {const} */ (false),
    name: layer.name,
    hidden: layer.hidden,
    x,
    y,
    width,
    height,
    rgba: new Uint8Array(buf),
  };
}

/**
 * Import one top-level PSD group into an empty scene.
 * Refusals leave the project folder unchanged.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {{ sceneId: string, uploadId: string, group: string }} body
 * @param {{ label?: string, nowTicks?: number }} [options]
 */
export function importStudioPsdScene(projectsDir, projectId, body, options = {}) {
  const staging = mkdtempSync(join(tmpdir(), 'studio-psd-scene-'));
  try {
    return applyStudioProjectEdit(projectsDir, projectId, (session) => {
      const project = session.project;
      if (project === null || project.directory === null) {
        return {
          ok: false,
          errors: [studioError('project.not-found', '/project', 'Project not found.')],
        };
      }
      const entry = project.scenes.find((item) => item.scene.id === body.sceneId);
      if (!entry) {
        return {
          ok: false,
          errors: [studioError('scene.unknown', '/sceneId', `This project has no scene "${body.sceneId}".`)],
        };
      }
      if (entry.scene.layers.length > 0) {
        return {
          ok: false,
          errors: [studioError(
            'scene.not-empty',
            '/sceneId',
            'Import a PSD group into an empty scene. This scene already has layers.',
          )],
        };
      }
      const { width: frameWidth, height: frameHeight } = project.size;
      if (entry.scene.canvas.width !== frameWidth || entry.scene.canvas.height !== frameHeight) {
        return {
          ok: false,
          errors: [studioError(
            'psd.canvas',
            '/canvas',
            `The scene canvas is ${entry.scene.canvas.width}×${entry.scene.canvas.height}. The project canvas is ${frameWidth}×${frameHeight}.`,
          )],
        };
      }
      const upload = resolveUploadFile(project.directory, body.uploadId);
      if (!upload.ok) return upload;
      const header = readHeader(upload.path);
      if (!header.ok) return { ok: false, errors: [studioError(header.code, '/file', header.message)] };
      if (header.width !== frameWidth || header.height !== frameHeight) {
        return {
          ok: false,
          errors: [studioError(
            'psd.canvas',
            '/canvas',
            `The PSD canvas is ${header.width}×${header.height}. The project canvas is ${frameWidth}×${frameHeight}.`,
          )],
        };
      }
      let tree;
      try {
        tree = readPsdLayerTree(readFileSync(upload.path));
      } catch (error) {
        const message = error instanceof PsdError ? error.message : 'The PSD could not be read.';
        return { ok: false, errors: [studioError('psd.unreadable', '/file', message)] };
      }
      const group = resolveTopLevelGroup(tree, body.group);
      if (!group.ok) return group;
      // A completely lettered group carries its order in the single-letter
      // names. Any other name keeps the established numeric-name behavior.
      const letteredGroup = group.names.every((name) => parseLetterDrawNumber(name) !== null);
      const decoded = decodeGroup(upload.path, body.group, group.names);
      if (!decoded.ok) return decoded;
      if (decoded.width !== header.width || decoded.height !== header.height) {
        return {
          ok: false,
          errors: [studioError('psd.unreadable', '/file', 'The decoded canvas does not match the PSD.')],
        };
      }

      /** @type {Array<{ name: string, hidden: boolean, drawNumber: number | null, x: number, y: number, width: number, height: number, rgba: Uint8Array }>} */
      const kept = [];
      for (const layer of decoded.layers) {
        const crop = readCrop(layer, header.width, header.height);
        if (!crop) {
          return {
            ok: false,
            errors: [studioError('psd.unreadable', '/file', 'The decoded layer pixels could not be read.')],
          };
        }
        if (crop.empty) continue;
        kept.push({
          name: crop.name,
          hidden: crop.hidden,
          drawNumber: letteredGroup ? parseLetterDrawNumber(crop.name) : parseDrawNumber(crop.name),
          x: crop.x,
          y: crop.y,
          width: crop.width,
          height: crop.height,
          rgba: crop.rgba,
        });
      }
      if (kept.length === 0) {
        return {
          ok: false,
          errors: [studioError(
            'psd.no-pixels',
            '/group',
            `Group ${JSON.stringify(body.group)} has no visible pixels.`,
          )],
        };
      }
      const duplicates = findDuplicateDrawNumbers(kept);
      if (duplicates.length > 0) {
        const dup = duplicates[0];
        return {
          ok: false,
          errors: [studioError(
            'layer.duplicate-draw-number',
            '/layers',
            `Layers ${dup.names.map((name) => `"${name}"`).join(' and ')} both carry draw number ${dup.drawNumber}.`,
          )],
        };
      }

      /** @type {Map<string, string>} */
      const ids = new Map();
      /** @type {Array<{ id: string, file: string, layer: typeof kept[number] }>} */
      const rows = [];
      for (const layer of kept) {
        const identity = layerIdentity(layer.name);
        if (!identity || ids.has(identity.id)) {
          return {
            ok: false,
            errors: [studioError(
              'psd.layer-name',
              '/layers',
              `Layer ${JSON.stringify(layer.name)} cannot be saved as its own layer.`,
            )],
          };
        }
        ids.set(identity.id, layer.name);
        rows.push({ id: identity.id, file: identity.file, layer });
      }

      mkdirSync(join(staging, 'layers'), { recursive: true });
      const rgb = compositeOverWhite(
        { width: header.width, height: header.height },
        rows.map((row) => ({
          bitmap: {
            width: row.layer.width,
            height: row.layer.height,
            channels: /** @type {const} */ (4),
            data: row.layer.rgba,
          },
          bounds: { x: row.layer.x, y: row.layer.y },
        })),
      );
      writeFileSync(join(staging, 'reference.png'), encodePng(rgb, header.width, header.height, { channels: 3 }));
      for (const row of rows) {
        writeFileSync(
          join(staging, ...row.file.split('/')),
          encodePng(row.layer.rgba, row.layer.width, row.layer.height),
        );
      }
      const manifest = {
        schemaVersion: SUPPORTED_SCHEMA_VERSION,
        sceneId: entry.scene.id,
        name: entry.scene.name,
        canvas: { width: header.width, height: header.height },
        colorRoles: { ...entry.scene.colorRoles },
        reference: { file: 'reference.png' },
        layers: rows.map((row) => ({
          id: row.id,
          name: row.layer.name,
          file: row.file,
          bounds: {
            x: row.layer.x,
            y: row.layer.y,
            width: row.layer.width,
            height: row.layer.height,
          },
          offsetX: 0,
          offsetY: 0,
          ...(row.layer.hidden ? { hidden: true } : {}),
          ...(row.layer.drawNumber === null ? {} : { drawNumber: row.layer.drawNumber }),
        })),
        paths: [],
        drawOrder: [],
      };
      writeFileSync(join(staging, MANIFEST_FILE), `${JSON.stringify(manifest)}\n`);
      const imported = importPreparedScene(staging);
      if (!imported.ok) {
        return {
          ok: false,
          errors: imported.errors.map((error) => ({
            code: error.code,
            path: error.path,
            message: error.message,
          })),
        };
      }
      return session.revise(entry.scene.id, imported.scene);
    }, {
      label: options.label ?? `Import PSD group ${body.group}`,
      nowTicks: options.nowTicks,
    });
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
