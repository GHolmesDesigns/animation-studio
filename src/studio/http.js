// @ts-check
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { ProposalSession } from '../scene/index.js';
import { resolveStudioConfig } from './config.js';
import { exportStudioProject } from './export.js';
import { createHandStore } from './hand.js';
import { readStudioHistory, redoStudioEdit, undoStudioEdit } from './history.js';
import { importStudioPsdScene, storeStudioPsd } from './psd-import.js';
import {
  applyStudioProjectEdit, clearStudioProjectCache, createStudioProject, listStudioProjects,
  openStudioProject,
} from './projects.js';
import { traceStudioScene } from './scene-trace.js';
import {
  approveStudioProposal,
  getOpenStudioProposal,
  listStudioProposals,
  moveFlaggedPath,
  openStudioProposal,
  resolveStudioRegion,
  reverseFlaggedPath,
} from './proposals.js';
import {
  NARRATION_UPLOAD_BYTES,
  postStudioNarration,
  postStudioNarrationWords,
  removeStudioNarration,
} from './narration.js';
import { postStudioTimeToNarration } from './time-to-narration.js';
import { studioTimeMessage } from './time-messages.js';
import { encodeStudioPreviewFrame } from './preview.js';
import { PreviewPreparationCache } from './preview-preparation.js';
import { createPreviewWorkerRenderer } from './preview-worker-renderer.js';
import { homeProjectExports } from './home.js';
import { postStudioMusic, removeStudioMusic, setStudioMusicGain } from './music.js';
import { createWaveformCache } from './audio-waveform.js';
import { sceneWordBounds, sceneWordChoice, savedSceneWordIndex } from './word-choice.js';
import { resolvePathUnderRoot, resolveProjectPath, studioError } from './paths.js';
import {
  decodePathSegment,
  parseExportBody,
  parseFrameQuery,
  parsePathActionBody,
  parsePreviewFormat,
  parseResolveRegionBody,
  parseCreateProjectBody,
  parseLayerBody,
  parsePsdImportBody,
  parseSceneBody,
  parseSceneTraceBody,
  parseTimeToNarrationBody,
  parseTimingBody,
  parseTimelineDragBody,
} from './validate.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('../project/export-mp4.js').ExportOptions} ExportOptions
 * @typedef {import('node:http').IncomingMessage} IncomingMessage
 * @typedef {import('node:http').ServerResponse} ServerResponse
 */

const require = createRequire(import.meta.url);
const packageJson = /** @type {{ name: string, version: string }} */ (
  require('../../package.json')
);

const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
});

/**
 * @param {ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function sendJson(res, status, body) {
  const payload = `${JSON.stringify(body)}\n`;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

/** Serve a saved WAV with single-byte ranges so media elements can seek.
 * @param {IncomingMessage} req @param {ServerResponse} res @param {Buffer} bytes
 */
function sendWav(req, res, bytes) {
  const headers = { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
  const range = req.headers.range;
  if (range === undefined) {
    res.writeHead(200, { ...headers, 'Content-Length': bytes.length });
    res.end(bytes);
    return;
  }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  let start = 0, end = bytes.length - 1;
  let valid = Boolean(match && (match[1] || match[2]) && bytes.length > 0);
  if (match && valid) {
    if (!match[1]) {
      const suffix = Number(match[2]);
      valid = Number.isSafeInteger(suffix) && suffix > 0;
      start = Math.max(0, bytes.length - suffix);
    } else {
      start = Number(match[1]);
      end = match[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1;
      valid = Number.isSafeInteger(start) && (!match[2] || Number.isSafeInteger(Number(match[2])))
        && start < bytes.length && start <= end;
    }
  }
  if (!valid) {
    res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + bytes.length, 'Content-Length': 0 });
    res.end();
    return;
  }
  res.writeHead(206, { ...headers, 'Content-Range': 'bytes ' + start + '-' + end + '/' + bytes.length,
    'Content-Length': end - start + 1 });
  res.end(bytes.subarray(start, end + 1));
}

/**
 * @param {ServerResponse} res
 * @param {number} status
 * @param {StudioError[]} errors
 */
function sendErrors(res, status, errors) {
  sendJson(res, status, { ok: false, errors });
}

/**
 * @param {IncomingMessage} req
 * @returns {Promise<unknown>}
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 64 * 1024) {
        reject(Object.assign(new Error('Request body too large.'), { code: 'body.too-large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve(null);
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw.trim() === '') {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(Object.assign(
          new Error(`Invalid JSON body: ${/** @type {Error} */ (error).message}`),
          { code: 'body.invalid' },
        ));
      }
    });
    req.on('error', reject);
  });
}

/**
 * @param {string} publicDir
 * @param {string} urlPath
 */
function resolvePublicFile(publicDir, urlPath) {
  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, '');
  const normalized = normalize(relative).replace(/^(\.\.(\/|\\|$))+/, '');
  if (normalized.startsWith('..') || normalized.includes(`..${sep}`)) return null;
  const full = join(publicDir, normalized);
  const prefix = publicDir.endsWith(sep) ? publicDir : `${publicDir}${sep}`;
  if (full !== publicDir && !full.startsWith(prefix)) return null;
  if (!existsSync(full) || !statSync(full).isFile()) return null;
  return full;
}

/**
 * @param {string} folderPath
 * @returns {Promise<{ ok: true } | { ok: false, errors: StudioError[] }>}
 */
function revealFolder(folderPath) {
  return new Promise((resolve) => {
    const platform = process.platform;
    /** @type {string} */
    let command;
    /** @type {string[]} */
    let args;
    if (platform === 'win32') {
      command = 'explorer.exe';
      args = [folderPath];
    } else if (platform === 'darwin') {
      command = 'open';
      args = [folderPath];
    } else {
      command = 'xdg-open';
      args = [folderPath];
    }
    execFile(command, args, (error) => {
      if (error) {
        resolve({
          ok: false,
          errors: [studioError(
            'reveal.failed',
            '/path',
            `Could not open the folder: ${error.message}`,
          )],
        });
        return;
      }
      resolve({ ok: true });
    });
  });
}

/**
 * @param {{ scenes?: ReadonlyArray<{ id: string, name?: string, layers?: ReadonlyArray<{ id: string, name?: string }> }> } | null} summary
 * @param {string} sceneId
 */
function namedScene(summary, sceneId) {
  const scene = summary?.scenes?.find((item) => item.id === sceneId);
  return scene?.name || sceneId;
}

/**
 * @param {{ scenes?: ReadonlyArray<{ id: string, layers?: ReadonlyArray<{ id: string, name?: string }> }> } | null} summary
 * @param {string} sceneId
 * @param {string} layerId
 */
function namedLayer(summary, sceneId, layerId) {
  const scene = summary?.scenes?.find((item) => item.id === sceneId);
  const layer = scene?.layers?.find((item) => item.id === layerId);
  return layer?.name || layerId;
}

/**
 * @param {import('./validate.js').TimingRequest} request
 * @param {Parameters<typeof namedScene>[0]} summary
 */
function timingLabel(request, summary) {
  if (request.action === 'scene-phrase') return `Set opening words for ${namedScene(summary, request.body.sceneId)}`;
  if (request.action === 'scene-cue') return `Set start for ${namedScene(summary, request.body.sceneId)}`;
  if (request.action === 'scene-hold') return `Set pause at the end for ${namedScene(summary, request.body.sceneId)}`;
  if (request.action === 'object-visible-from') {
    return `Set start for ${namedLayer(summary, request.body.sceneId, request.body.layerId)}`;
  }
  if (request.action === 'object-cue') {
    return `Set start for ${namedLayer(summary, request.body.sceneId, request.body.layerId)}`;
  }
  if (request.action === 'object-duration') {
    return `Set drawing time for ${namedLayer(summary, request.body.sceneId, request.body.layerId)}`;
  }
  const layer = namedLayer(summary, request.body.sceneId, request.body.layerId);
  return request.body.wordIndex === null ? `Clear word start for ${layer}` : `Set start on word for ${layer}`;
}

/**
 * @param {import('./validate.js').LayerRequest} request
 * @param {Parameters<typeof namedScene>[0]} summary
 */
function layerWriteLabel(request, summary) {
  if (request.action === 'stack-order') return `Reorder layers in ${namedScene(summary, request.body.sceneId)}`;
  if (request.action === 'layer-hidden') {
    const name = namedLayer(summary, request.body.sceneId, request.body.layerId);
    return request.body.hidden ? `Hide layer ${name}` : `Show layer ${name}`;
  }
  if (request.action === 'layer-lock') {
    const name = namedLayer(summary, request.body.sceneId, request.body.layerId);
    return request.body.locked ? `Lock layer ${name}` : `Unlock layer ${name}`;
  }
  if (request.action === 'layer-opacity') {
    return `Set opacity for ${namedLayer(summary, request.body.sceneId, request.body.layerId)}`;
  }
  if (request.action === 'layer-flip') {
    return `Flip layer ${namedLayer(summary, request.body.sceneId, request.body.layerId)}`;
  }
  if (request.action === 'layer-scale-rotate') {
    return `Scale and rotate ${namedLayer(summary, request.body.sceneId, request.body.layerId)}`;
  }
  return `Move layer ${namedLayer(summary, request.body.sceneId, request.body.layerId)}`;
}

/**
 * @param {import('./validate.js').SceneRequest} request
 * @param {Parameters<typeof namedScene>[0] & { sceneCount?: number } | null} summary
 */
function sceneWriteLabel(request, summary) {
  if (request.action === 'scene-place') return 'Place scenes one after another';
  if (request.action === 'scene-add') {
    const requested = request.body.name;
    const name = typeof requested === 'string' && requested.trim() !== ''
      ? requested.trim()
      : `Scene ${(summary?.sceneCount ?? 0) + 1}`;
    return `Add scene ${name}`;
  }
  if (request.action === 'scene-duplicate') return `Duplicate scene ${namedScene(summary, request.body.sceneId)}`;
  if (request.action === 'scene-delete') return `Delete scene ${namedScene(summary, request.body.sceneId)}`;
  return 'Reorder scenes';
}

/**
 * @param {{
 *   port?: number,
 *   host?: string,
 *   projectsDir?: string,
 *   proposalsDir?: string,
 *   handDir?: string,
 *   handStore?: ReturnType<typeof createHandStore>,
 *   handPath?: string | null,
 *   publicDir?: string,
 *   env?: NodeJS.ProcessEnv,
 *   exportOptions?: ExportOptions,
 *   narrationUploadBytes?: number,
 *   musicUploadBytes?: number,
 *   speech?: {
 *     env?: NodeJS.ProcessEnv,
 *     runFilter?: import('./narration.js').SpeechOptions['runFilter'],
 *   },
 *   nowTicks?: () => number,
 * }} [options]
 */
export function createStudioServer(options = {}) {
  const waveforms = createWaveformCache();
  const config = resolveStudioConfig(options);
  const readTicks = typeof options.nowTicks === 'function' ? options.nowTicks : () => 0;
  const studioTicks = () => {
    const value = readTicks();
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return 0;
    return value;
  };
  const exportOptions = options.exportOptions ?? {};
  const narrationUploadBytes = options.narrationUploadBytes ?? NARRATION_UPLOAD_BYTES;
  const musicUploadBytes = options.musicUploadBytes ?? 64 * 1024 * 1024;
  const speech = {
    env: options.speech?.env,
    runFilter: options.speech?.runFilter,
  };
  const proposalSession = new ProposalSession();
  const handStore = options.handStore ?? createHandStore({ handPath: config.handPath, handDir: config.handDir });
  const previewWorker = createPreviewWorkerRenderer(handStore);
  const thumbnailWorker = createPreviewWorkerRenderer(handStore, { omitPen: true });
  const previewPreparation = new PreviewPreparationCache({
    handStore,
    render: (project, frame, hand) => previewWorker.render(project, frame, undefined, undefined, hand),
    cancelRender: () => previewWorker.cancel(),
  });

  const server = createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const host = req.headers.host ?? `${config.host}:${config.port}`;
      const url = new URL(req.url ?? '/', `http://${host}`);
      const { pathname, searchParams } = url;
      const isPreviewRead = method === 'GET' && /^\/api\/projects\/[^/]+\/preview(?:-status)?$/.test(pathname);
      if (!isPreviewRead) previewPreparation.pause();

      if (method === 'GET' && pathname === '/api/status') {
        sendJson(res, 200, {
          app: 'animation-studio',
          name: packageJson.name,
          version: packageJson.version,
          projectsDir: config.projectsDir,
          proposalsDir: config.proposalsDir,
          host: config.host,
          port: config.port,
        });
        return;
      }

      if (pathname === '/api/projects') {
        if (method === 'GET') {
          const listed = listStudioProjects(config.projectsDir);
          if (!listed.ok) {
            sendErrors(res, 500, listed.errors);
            return;
          }
          sendJson(res, 200, listed);
          return;
        }
        if (method === 'POST') {
          let body;
          try {
            body = await readJsonBody(req);
          } catch (error) {
            const err = /** @type {Error & { code?: string }} */ (error);
            sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
            return;
          }
          const parsed = parseCreateProjectBody(body);
          if (!parsed.ok) {
            sendErrors(res, 400, parsed.errors);
            return;
          }
          const result = createStudioProject(
            config.projectsDir,
            parsed.body.folderId,
            parsed.body.id,
            parsed.body.name,
            parsed.body.size,
          );
          if (!result.ok) {
            const exists = result.errors.some((e) => e.code === 'project.exists');
            sendErrors(res, exists ? 409 : 400, result.errors);
            return;
          }
          sendJson(res, 201, { ok: true, project: result.summary });
          return;
        }
      }

      if (method === 'GET' && pathname === '/api/recent-exports') {
        const listed = listStudioProjects(config.projectsDir);
        if (!listed.ok) { sendErrors(res, 500, listed.errors); return; }
        const exports = [];
        for (const row of listed.projects) {
          if (row.error) continue;
          const resolved = resolveProjectPath(config.projectsDir, row.folderId);
          const opened = openStudioProject(config.projectsDir, row.folderId);
          if (resolved.ok && opened.ok) exports.push(...homeProjectExports(resolved.directory, row.folderId, opened.project.id));
        }
        exports.sort((a, b) => b.exportedAt.localeCompare(a.exportedAt) || a.folderId.localeCompare(b.folderId));
        sendJson(res, 200, { ok: true, exports: exports.slice(0, 4) });
        return;
      }

      if (method === 'GET' && pathname === '/api/proposals') {
        const listed = listStudioProposals(config.proposalsDir);
        if (!listed.ok) {
          sendErrors(res, 500, listed.errors);
          return;
        }
        sendJson(res, 200, listed);
        return;
      }

      const proposalMatch = pathname.match(
        /^\/api\/proposals\/([^/]+)(?:\/(source|resolve|reverse|move-earlier|move-later|approve))?$/,
      );
      if (proposalMatch) {
        const decoded = decodePathSegment(proposalMatch[1], 'proposal');
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        const proposalId = decoded.value;
        const action = proposalMatch[2] ?? null;

        if (method === 'GET' && action === null) {
          const opened = openStudioProposal(config.proposalsDir, proposalId, {
            session: proposalSession,
          });
          if (!opened.ok) {
            const notFound = opened.errors.some((e) => e.code === 'proposal.not-found'
              || e.code === 'proposals.missing'
              || e.code === 'proposal.missing');
            sendErrors(res, notFound ? 404 : 400, opened.errors);
            return;
          }
          sendJson(res, 200, {
            ok: true,
            id: opened.id,
            directory: opened.directory,
            view: opened.view,
          });
          return;
        }

        if (method === 'GET' && action === 'source') {
          const current = getOpenStudioProposal(config.proposalsDir, proposalId, {
            session: proposalSession,
          });
          if (!current.ok) {
            const notFound = current.errors.some((e) => e.code === 'proposal.not-found'
              || e.code === 'proposals.missing'
              || e.code === 'proposal.missing');
            sendErrors(res, notFound ? 404 : 400, current.errors);
            return;
          }
          const sourceName = current.view.proposal?.source?.file ?? 'source.png';
          const sourcePath = join(current.directory, sourceName);
          if (!existsSync(sourcePath)) {
            sendErrors(res, 404, [studioError('proposal.source-missing', '/source', 'The source image is missing.')]);
            return;
          }
          const body = readFileSync(sourcePath);
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Content-Length': body.byteLength,
            'Cache-Control': 'no-store',
          });
          res.end(body);
          return;
        }

        if (method === 'POST' && (action === 'resolve' || action === 'reverse'
          || action === 'move-earlier' || action === 'move-later' || action === 'approve')) {
          let body;
          try {
            body = await readJsonBody(req);
          } catch (error) {
            const err = /** @type {Error & { code?: string }} */ (error);
            sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
            return;
          }
          const opened = openStudioProposal(config.proposalsDir, proposalId, {
            session: proposalSession,
          });
          if (!opened.ok) {
            const notFound = opened.errors.some((e) => e.code === 'proposal.not-found'
              || e.code === 'proposals.missing'
              || e.code === 'proposal.missing');
            sendErrors(res, notFound ? 404 : 400, opened.errors);
            return;
          }

          if (action === 'resolve') {
            const parsed = parseResolveRegionBody(body);
            if (!parsed.ok) {
              sendErrors(res, 400, parsed.errors);
              return;
            }
            const result = resolveStudioRegion(opened.session, parsed.body.regionId, parsed.body.note);
            if (!result.ok) {
              sendErrors(res, 400, result.errors);
              return;
            }
            sendJson(res, 200, { ok: true, view: result.view });
            return;
          }

          if (action === 'approve') {
            if (body !== null && body !== undefined
              && (typeof body !== 'object' || Array.isArray(body) || Object.keys(/** @type {object} */ (body)).length > 0)) {
              sendErrors(res, 400, [studioError('body.invalid', '/', 'Approve accepts an empty body.')]);
              return;
            }
            const result = approveStudioProposal(opened.session);
            if (!result.ok) {
              sendErrors(res, 400, result.errors);
              return;
            }
            sendJson(res, 200, { ok: true, plan: result.plan, view: result.view });
            return;
          }

          const parsed = parsePathActionBody(body);
          if (!parsed.ok) {
            sendErrors(res, 400, parsed.errors);
            return;
          }
          const result = action === 'reverse'
            ? reverseFlaggedPath(opened.session, parsed.body.pathId)
            : moveFlaggedPath(
              opened.session,
              parsed.body.pathId,
              action === 'move-earlier' ? 'earlier' : 'later',
            );
          if (!result.ok) {
            sendErrors(res, 400, result.errors);
            return;
          }
          sendJson(res, 200, {
            ok: true,
            view: result.view,
            ...('reopenedRegions' in result ? { reopenedRegions: result.reopenedRegions } : {}),
          });
          return;
        }
      }

      const psdUploadMatch = pathname.match(/^\/api\/projects\/([^/]+)\/uploads\/psd$/);
      if (psdUploadMatch) {
        if (method !== 'POST') {
          sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]);
          return;
        }
        const decoded = decodePathSegment(psdUploadMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        const stored = await storeStudioPsd(config.projectsDir, decoded.value, req);
        if (!stored.ok) {
          const notFound = stored.errors.some((e) => e.code === 'project.not-found'
            || e.code === 'projects.missing');
          sendErrors(res, notFound ? 404 : 400, stored.errors);
          if (stored.errors.some((e) => e.code === 'psd.too-large')) req.destroy();
          return;
        }
        sendJson(res, stored.duplicate ? 200 : 201, {
          ok: true,
          uploadId: stored.uploadId,
          duplicate: stored.duplicate,
          bytes: stored.bytes,
          groups: stored.groups,
        });
        return;
      }

      const psdImportMatch = pathname.match(/^\/api\/projects\/([^/]+)\/scenes\/scene-import-psd$/);
      if (psdImportMatch) {
        if (method !== 'POST') {
          sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]);
          return;
        }
        const decoded = decodePathSegment(psdImportMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const err = /** @type {Error & { code?: string }} */ (error);
          sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
          return;
        }
        const parsed = parsePsdImportBody(body);
        if (!parsed.ok) {
          sendErrors(res, 400, parsed.errors);
          return;
        }
        const now = studioTicks();
        const named = openStudioProject(config.projectsDir, decoded.value, { nowTicks: now });
        const sceneName = named.ok ? namedScene(named.summary, parsed.body.sceneId) : parsed.body.sceneId;
        const result = importStudioPsdScene(config.projectsDir, decoded.value, parsed.body, {
          label: `Import PSD into ${sceneName}`,
          nowTicks: now,
        });
        if (!result.ok) {
          const notFound = result.errors.some((e) => e.code === 'project.not-found'
            || e.code === 'projects.missing');
          sendErrors(res, notFound ? 404 : 400, result.errors);
          return;
        }
        sendJson(res, 200, { ok: true, project: result.summary });
        return;
      }

      const sceneTraceMatch = pathname.match(/^\/api\/projects\/([^/]+)\/scenes\/scene-trace$/);
      if (sceneTraceMatch) {
        if (method !== 'POST') {
          sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]);
          return;
        }
        const decoded = decodePathSegment(sceneTraceMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const err = /** @type {Error & { code?: string }} */ (error);
          sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
          return;
        }
        const parsed = parseSceneTraceBody(body);
        if (!parsed.ok) {
          sendErrors(res, 400, parsed.errors);
          return;
        }
        const ac = new AbortController();
        const onResponseClose = () => {
          if (!res.writableFinished && !ac.signal.aborted) ac.abort();
        };
        res.on('close', onResponseClose);
        res.writeHead(200, {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        /** @param {unknown} event */
        const writeEvent = (event) => {
          if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
        };
        try {
          const result = await traceStudioScene(config.projectsDir, decoded.value, parsed.body, {
            signal: ac.signal,
            nowTicks: studioTicks(),
            onProgress: (progress) => {
              writeEvent(progress);
            },
          });
          if (!result.ok) {
            writeEvent({ type: 'error', ok: false, errors: result.errors });
            res.end();
            return;
          }
          writeEvent({
            type: 'done',
            ok: true,
            regionsResolved: result.regionsResolved,
            tracedLayers: result.tracedLayers,
            skippedLayers: result.skippedLayers,
            sceneWipeLayers: result.sceneWipeLayers,
            unchanged: result.unchanged,
            ...('notice' in result ? { notice: result.notice } : {}),
            project: result.summary,
          });
          res.end();
        } catch (error) {
          writeEvent({
            type: 'error',
            ok: false,
            errors: [studioError(
              'trace.failed',
              '/trace',
              error instanceof Error ? error.message : String(error),
            )],
          });
          res.end();
        } finally {
          res.off('close', onResponseClose);
        }
        return;
      }

      const sceneMatch = pathname.match(
        /^\/api\/projects\/([^/]+)\/scenes\/(scene-add|scene-duplicate|scene-delete|scene-reorder|scene-place)$/,
      );
      if (sceneMatch) {
        if (method !== 'POST') {
          sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]);
          return;
        }
        const decoded = decodePathSegment(sceneMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const err = /** @type {Error & { code?: string }} */ (error);
          sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
          return;
        }
        const parsed = parseSceneBody(sceneMatch[2], body);
        if (!parsed.ok) {
          sendErrors(res, 400, parsed.errors);
          return;
        }
        const request = parsed.request;
        const now = studioTicks();
        const named = openStudioProject(config.projectsDir, decoded.value, { nowTicks: now });
        let placementNotice = '';
        if (request.action === 'scene-place' && named.ok && !named.summary.sceneSequenceIssue) {
          sendJson(res, 200, { ok: true, project: named.summary });
          return;
        }
        const result = applyStudioProjectEdit(config.projectsDir, decoded.value, (session) => {
          if (request.action === 'scene-place') {
            const placed = session.placeScenesOneAfterAnother();
            if (placed.ok && 'warnings' in placed && Array.isArray(placed.warnings)) placementNotice = placed.warnings.join(' ');
            return placed;
          }
          if (request.action === 'scene-add') {
            return session.addBlankScene(request.body.name === undefined ? {} : { name: request.body.name });
          }
          if (request.action === 'scene-duplicate') {
            return session.duplicateScene(request.body.sceneId, {
              ...(request.body.name === undefined ? {} : { name: request.body.name }),
              ...(request.body.newSceneId === undefined ? {} : { newSceneId: request.body.newSceneId }),
            });
          }
          if (request.action === 'scene-delete') {
            return session.deleteScene(request.body.sceneId);
          }
          return session.reorderScenes(request.body.sceneIds);
        }, {
          label: sceneWriteLabel(request, named.ok ? named.summary : null),
          nowTicks: now,
        });
        if (!result.ok) {
          const notFound = result.errors.some((e) => e.code === 'project.not-found'
            || e.code === 'projects.missing');
          sendErrors(res, notFound ? 404 : 400, result.errors);
          return;
        }
        sendJson(res, 200, { ok: true, project: result.summary, ...(placementNotice ? { notice: placementNotice } : {}) });
        return;
      }

      const dragMatch = pathname.match(/^\/api\/projects\/([^/]+)\/timing\/timeline-drag$/);
      if (dragMatch) {
        if (method !== 'POST') { sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]); return; }
        const decoded = decodePathSegment(dragMatch[1]);
        if (!decoded.ok) { sendErrors(res, 404, decoded.errors); return; }
        let body;
        try { body = await readJsonBody(req); } catch (error) {
          const err = /** @type {Error & { code?: string }} */ (error);
          sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]); return;
        }
        const parsed = parseTimelineDragBody(body);
        if (!parsed.ok) { sendErrors(res, 400, parsed.errors); return; }
        const now = studioTicks();
        const named = openStudioProject(config.projectsDir, decoded.value, { nowTicks: now });
        const unchanged = named.ok && named.summary.timelineDrag?.some((t) => t.kind === parsed.request.kind
          && t.sceneId === parsed.request.sceneId && t.layerId === parsed.request.layerId && t.value === parsed.request.ticks);
        if (unchanged) { sendJson(res, 200, { ok: true, project: named.summary }); return; }
        const label = parsed.request.layerId
          ? 'Change timing for ' + namedLayer(named.ok ? named.summary : null, parsed.request.sceneId, parsed.request.layerId)
          : 'Change timing for ' + namedScene(named.ok ? named.summary : null, parsed.request.sceneId);
        const result = applyStudioProjectEdit(config.projectsDir, decoded.value,
          (session) => session.applyTimelineDrag(parsed.request), { label, nowTicks: now });
        if (!result.ok) {
          const scenes = named.ok ? named.summary.scenes : [];
          sendErrors(res, 400, result.errors.map((error) => ({
            ...error, message: studioTimeMessage(error, scenes, parsed.request.sceneId),
          })));
          return;
        }
        sendJson(res, 200, { ok: true, project: result.summary }); return;
      }

      const wordChoiceMatch = pathname.match(/^\/api\/projects\/([^/]+)\/word-choice$/);
      if (method === 'GET' && wordChoiceMatch) {
        const decoded = decodePathSegment(wordChoiceMatch[1]);
        if (!decoded.ok) { sendErrors(res, 404, decoded.errors); return; }
        const sceneId = searchParams.get('sceneId');
        const rawIndex = searchParams.get('wordIndex');
        if (!sceneId || (rawIndex !== null && (!/^\d+$/.test(rawIndex) || !Number.isSafeInteger(Number(rawIndex))))) {
          sendErrors(res, 400, [studioError('body.invalid', '/word-choice', 'Choose a scene and a spoken word.')]); return;
        }
        const opened = openStudioProject(config.projectsDir, decoded.value);
        if (!opened.ok) { sendErrors(res, 404, opened.errors); return; }
        if (rawIndex === null) {
          const bounds = sceneWordBounds(opened.project, sceneId);
          sendJson(res, 200, bounds.ok
            ? { ...bounds, savedWordIndex: savedSceneWordIndex(opened.project, sceneId, bounds.afterIndex) }
            : bounds); return;
        }
        const choice = sceneWordChoice(opened.project, sceneId, Number(rawIndex));
        if (!choice.ok) { sendErrors(res, 400, [studioError('word-choice.invalid', '/word-choice', choice.message)]); return; }
        sendJson(res, 200, choice); return;
      }

      const timingMatch = pathname.match(
        /^\/api\/projects\/([^/]+)\/timing\/(scene-cue|scene-hold|scene-phrase|object-cue|object-visible-from|object-duration|object-anchor)$/,
      );
      if (timingMatch) {
        if (method !== 'POST') {
          sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]);
          return;
        }
        const decoded = decodePathSegment(timingMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const err = /** @type {Error & { code?: string }} */ (error);
          sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
          return;
        }
        const parsed = parseTimingBody(timingMatch[2], body);
        if (!parsed.ok) {
          sendErrors(res, 400, parsed.errors);
          return;
        }
        const request = parsed.request;
        const now = studioTicks();
        const named = openStudioProject(config.projectsDir, decoded.value, { nowTicks: now });
        const result = applyStudioProjectEdit(config.projectsDir, decoded.value, (session) => {
          if (request.action === 'scene-phrase') return session.setScenePhrase(request.body.sceneId, request.body.phrase);
          if (request.action === 'scene-cue') return session.setSceneCue(request.body.sceneId, request.body.cueTicks);
          if (request.action === 'scene-hold') return session.setSceneHold(request.body.sceneId, request.body.holdTicks);
          if (request.action === 'object-visible-from') {
            return session.setObjectVisibleFrom(request.body.sceneId, request.body.layerId, request.body.visibleFromTicks);
          }
          if (request.action === 'object-cue') {
            return session.setObjectCue(request.body.sceneId, request.body.layerId, request.body.cueTicks);
          }
          if (request.action === 'object-duration') {
            return session.setObjectDrawDuration(
              request.body.sceneId,
              request.body.layerId,
              request.body.durationTicks,
            );
          }
          return session.setObjectAnchor(
            request.body.sceneId,
            request.body.layerId,
            request.body.wordIndex,
            { picked: true },
          );
        }, {
          label: timingLabel(request, named.ok ? named.summary : null),
          nowTicks: now,
        });
        if (!result.ok) {
          const notFound = result.errors.some((e) => e.code === 'project.not-found'
            || e.code === 'projects.missing');
          const scenes = named.ok ? named.summary.scenes : [];
          sendErrors(res, notFound ? 404 : 400, result.errors.map((error) => ({
            ...error,
            message: studioTimeMessage(error, scenes, request.body.sceneId),
          })));
          return;
        }
        sendJson(res, 200, { ok: true, project: result.summary });
        return;
      }

      const layerMatch = pathname.match(
        /^\/api\/projects\/([^/]+)\/layers\/(stack-order|layer-hidden|layer-lock|layer-translate|layer-opacity|layer-flip|layer-scale-rotate)$/,
      );
      if (layerMatch) {
        if (method !== 'POST') {
          sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]);
          return;
        }
        const decoded = decodePathSegment(layerMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const err = /** @type {Error & { code?: string }} */ (error);
          sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
          return;
        }
        const parsed = parseLayerBody(layerMatch[2], body);
        if (!parsed.ok) {
          sendErrors(res, 400, parsed.errors);
          return;
        }
        const request = parsed.request;
        const now = studioTicks();
        const named = openStudioProject(config.projectsDir, decoded.value, { nowTicks: now });
        const result = applyStudioProjectEdit(config.projectsDir, decoded.value, (session) => {
          if (request.action === 'stack-order') {
            return session.setSceneLayerStack(request.body.sceneId, request.body.layerIds);
          }
          if (request.action === 'layer-hidden') {
            return session.setLayerHidden(request.body.sceneId, request.body.layerId, request.body.hidden);
          }
          if (request.action === 'layer-lock') {
            return session.setLayerLocked(request.body.sceneId, request.body.layerId, request.body.locked);
          }
          if (request.action === 'layer-opacity') {
            return session.setLayerOpacity(
              request.body.sceneId,
              request.body.layerId,
              request.body.opacity,
            );
          }
          if (request.action === 'layer-flip') {
            return session.setLayerFlip(
              request.body.sceneId,
              request.body.layerId,
              request.body.flipX,
              request.body.flipY,
            );
          }
          if (request.action === 'layer-scale-rotate') {
            return session.setLayerScaleRotate(
              request.body.sceneId,
              request.body.layerId,
              request.body.scaleX,
              request.body.scaleY,
              request.body.rotationDeg,
            );
          }
          return session.setLayerTranslate(
            request.body.sceneId,
            request.body.layerId,
            request.body.offsetX,
            request.body.offsetY,
          );
        }, {
          label: layerWriteLabel(request, named.ok ? named.summary : null),
          nowTicks: now,
        });
        if (!result.ok) {
          const notFound = result.errors.some((e) => e.code === 'project.not-found'
            || e.code === 'projects.missing');
          sendErrors(res, notFound ? 404 : 400, result.errors);
          return;
        }
        sendJson(res, 200, { ok: true, project: result.summary });
        return;
      }

      const historyMatch = pathname.match(/^\/api\/projects\/([^/]+)\/history(?:\/(undo|redo))?$/);
      if (historyMatch) {
        const action = historyMatch[2] ?? null;
        if ((action === null && method !== 'GET') || (action !== null && method !== 'POST')) {
          sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]);
          return;
        }
        const decoded = decodePathSegment(historyMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        const resolved = resolveProjectPath(config.projectsDir, decoded.value);
        if (!resolved.ok) {
          const notFound = resolved.errors.some((e) => e.code === 'project.not-found'
            || e.code === 'projects.missing');
          sendErrors(res, notFound ? 404 : 400, resolved.errors);
          return;
        }
        const now = studioTicks();
        if (action === null) {
          const listed = readStudioHistory(resolved.directory, now);
          if (!listed.ok) {
            sendErrors(res, 400, listed.errors);
            return;
          }
          sendJson(res, 200, listed);
          return;
        }
        const stepped = action === 'undo'
          ? undoStudioEdit(resolved.directory, now)
          : redoStudioEdit(resolved.directory, now);
        if (!stepped.ok) {
          sendErrors(res, 400, stepped.errors);
          return;
        }
        clearStudioProjectCache();
        const opened = openStudioProject(config.projectsDir, resolved.id, { nowTicks: now });
        if (!opened.ok) {
          sendErrors(res, 400, opened.errors);
          return;
        }
        sendJson(res, 200, { ...stepped, project: opened.summary });
        return;
      }

      const previewCloseMatch = pathname.match(/^\/api\/projects\/([^/]+)\/preview\/close$/);
      if (method === 'POST' && previewCloseMatch) {
        const decoded = decodePathSegment(previewCloseMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        previewPreparation.stop(decoded.value);
        sendJson(res, 200, { ok: true });
        return;
      }

      const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)(?:\/(preview(?:-status)?|thumbnail|layer-thumbnail|export))?$/);
      if (projectMatch) {
        const decoded = decodePathSegment(projectMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        const projectId = decoded.value;
        const action = projectMatch[2] ?? null;

        if (method === 'GET' && action === null) {
          const opened = openStudioProject(config.projectsDir, projectId);
          if (!opened.ok) {
            const notFound = opened.errors.some((e) => e.code === 'project.not-found'
              || e.code === 'projects.missing');
            sendErrors(res, notFound ? 404 : 400, opened.errors);
            return;
          }
          const hand = handStore.describe(opened.summary.size);
          previewPreparation.prepare(projectId, opened.project, 0);
          sendJson(res, 200, { ok: true, project: { ...opened.summary, hand } });
          return;
        }

        if (method === 'GET' && action === 'layer-thumbnail') {
          const opened = openStudioProject(config.projectsDir, projectId);
          if (!opened.ok) { sendErrors(res, 404, opened.errors); return; }
          const scene = opened.project.scenes.find((entry) => entry.scene.id === searchParams.get('scene'));
          const layer = scene?.scene.layers.find((entry) => entry.id === searchParams.get('layer'));
          if (!scene || !layer) { sendErrors(res, 404, [studioError('layer.not-found', '/layer', 'Layer not found.')]); return; }
          const frame = Math.ceil((scene.cueTicks + scene.timing.durationTicks) / 20) - 1;
          if (frame < 0 || frame * 20 < scene.cueTicks) {
            sendErrors(res, 404, [studioError('preview.empty', '/thumbnail', 'No picture is available yet.')]); return;
          }
          const result = await thumbnailWorker.render(opened.project, frame, scene.scene.id, layer.id);
          if (!result.ok) { sendErrors(res, 400, result.errors); return; }
          if (res.writableEnded || res.destroyed) return;
          res.writeHead(200, { 'Content-Type': result.contentType, 'Content-Length': result.body.length, 'Cache-Control': 'no-store' });
          res.end(result.body);
          return;
        }

        if (method === 'GET' && action === 'thumbnail') {
          const opened = openStudioProject(config.projectsDir, projectId);
          if (!opened.ok) { sendErrors(res, 404, opened.errors); return; }
          const scenes = opened.project.scenes;
          const wantedScene = searchParams.get('scene');
          const selected = wantedScene === null ? null : scenes.find((entry) => entry.scene.id === wantedScene);
          if (wantedScene !== null && !selected) { sendErrors(res, 404, [studioError('scene.not-found', '/scene', 'Scene not found.')]); return; }
          let frame = selected ? Math.ceil((selected.cueTicks + selected.timing.durationTicks) / 20) - 1 : null;
          if (selected && (frame === null || frame < 0 || frame * 20 < selected.cueTicks)) frame = null;
          for (let i = 0; wantedScene === null && i < scenes.length; i++) {
            const scene = scenes[i];
            if (!scene.scene.paths.length) continue;
            const end = Math.min(scene.cueTicks + scene.timing.durationTicks, scenes[i + 1]?.cueTicks ?? Infinity);
            const candidate = Math.ceil(end / 20) - 1;
            if (candidate * 20 >= scene.cueTicks) { frame = candidate; break; }
          }
          if (frame === null) { sendErrors(res, 404, [studioError('preview.empty', '/thumbnail', 'No picture is available yet.')]); return; }
          const result = await thumbnailWorker.render(opened.project, frame, wantedScene ?? undefined);
          if (!result.ok) { sendErrors(res, 400, result.errors); return; }
          if (res.writableEnded || res.destroyed) return;
          res.writeHead(200, { 'Content-Type': result.contentType, 'Content-Length': result.body.length, 'Cache-Control': 'no-store' });
          res.end(result.body);
          return;
        }

        if (method === 'GET' && action === 'preview-status') {
          const opened = openStudioProject(config.projectsDir, projectId);
          if (!opened.ok) {
            sendErrors(res, 404, opened.errors);
            return;
          }
          sendJson(res, 200, { ok: true, ...previewPreparation.status(projectId, opened.project) });
          return;
        }

        if (method === 'GET' && action === 'preview') {
          const frameParsed = parseFrameQuery(searchParams.get('frame'));
          if (!frameParsed.ok) {
            sendErrors(res, 400, frameParsed.errors);
            return;
          }
          const formatParsed = parsePreviewFormat(searchParams.get('format'));
          if (!formatParsed.ok) {
            sendErrors(res, 400, formatParsed.errors);
            return;
          }
          const opened = openStudioProject(config.projectsDir, projectId);
          if (!opened.ok) {
            const notFound = opened.errors.some((e) => e.code === 'project.not-found'
              || e.code === 'projects.missing');
            sendErrors(res, notFound ? 404 : 400, opened.errors);
            return;
          }
          const sceneId = searchParams.get('scene');
          const preparingForPlayback = sceneId === null && searchParams.get('priority') === 'playback';
          if (!preparingForPlayback) previewPreparation.pause();
          const context = previewPreparation.captureHand(opened.project);
          const requestHand = { resolve: () => context.hand ?? { ok: true, hand: null } };
          const prepared = sceneId === null && formatParsed.format === 'png'
            ? previewPreparation.read(projectId, opened.project, frameParsed.frame, context)
            : null;
          if (preparingForPlayback && prepared === null) {
            previewPreparation.prepareForPlayback(projectId, opened.project, frameParsed.frame, context);
            res.writeHead(204, {
              'Cache-Control': 'no-store',
            });
            res.end();
            return;
          }
          if (prepared !== null) {
            const status = preparingForPlayback ? null : previewPreparation.status(projectId, opened.project, context);
            res.writeHead(200, {
              'Content-Type': 'image/png',
              'Content-Length': prepared.byteLength,
              'Cache-Control': 'no-store',
              'X-Frame': String(frameParsed.frame),
              ...(status ? { 'X-Preview-Ready': String(status.ready), 'X-Preview-Total': String(status.total) } : {}),
            });
            res.end(prepared);
            if (!preparingForPlayback) {
              res.once('finish', () => previewPreparation.prepare(projectId, opened.project, frameParsed.frame + 1, context));
            }
            return;
          }
          if (req.destroyed || res.writableEnded) return;
          const encoded = sceneId === null && formatParsed.format === 'png'
            ? previewPreparation.renderAndStore(projectId, opened.project, frameParsed.frame,
              (snapshot, frame, captured) => encodeStudioPreviewFrame(snapshot, frame, 'png', { hand: captured ? { resolve: () => captured } : requestHand }), context)
            : encodeStudioPreviewFrame(opened.project, frameParsed.frame, formatParsed.format,
              sceneId === null ? { hand: requestHand } : { hand: requestHand, sceneId });
          if (!encoded.ok) {
            sendErrors(res, 400, encoded.errors);
            return;
          }
          // Client moved on (scrub/play); skip the body so sockets do not linger in CLOSE_WAIT.
          if (req.destroyed || res.writableEnded) return;
          const preparationStatus = previewPreparation.status(projectId, opened.project, context);
          res.writeHead(200, {
            'Content-Type': encoded.contentType,
            'Content-Length': encoded.body.byteLength,
            'Cache-Control': 'no-store',
            'X-Frame': String(encoded.frame.projectFrame),
            'X-Frame-Sha256': encoded.frame.sha256,
            'X-Frame-Width': String(encoded.frame.width),
            'X-Frame-Height': String(encoded.frame.height),
            'X-Scene-Id': encoded.frame.sceneId,
            'X-Local-Frame': String(encoded.frame.localFrame),
            'X-Duration-Frames': String(encoded.frame.durationFrames),
            'X-Preview-Elapsed-Ms': String(Math.round(encoded.frame.elapsedMs)),
            'X-Preview-Ready': String(preparationStatus.ready),
            'X-Preview-Total': String(preparationStatus.total),
          });
          res.end(encoded.body);
          if (sceneId !== null) return;
          if (!preparingForPlayback) {
            res.once('finish', () => previewPreparation.prepare(projectId, opened.project, frameParsed.frame + 1));
          } else {
            previewPreparation.prepare(projectId, opened.project, frameParsed.frame + 1, context);
          }
          return;
        }

        if (method === 'POST' && action === 'export') {
          let body;
          try {
            body = await readJsonBody(req);
          } catch (error) {
            const err = /** @type {Error & { code?: string }} */ (error);
            sendErrors(res, 400, [studioError(
              err.code ?? 'body.invalid',
              '/',
              err.message,
            )]);
            return;
          }
          const parsed = parseExportBody(body);
          if (!parsed.ok) {
            sendErrors(res, 400, parsed.errors);
            return;
          }
          const stream = parsed.body.stream === true
            || (typeof req.headers.accept === 'string'
              && req.headers.accept.includes('application/x-ndjson'));
          if (!stream) {
            const result = await exportStudioProject(config.projectsDir, projectId, {
              snapshotId: parsed.body.snapshotId,
              exportOptions,
              nowTicks: studioTicks(),
              hand: handStore,
            });
            if (!result.ok) {
              const notFound = result.errors.some((e) => e.code === 'project.not-found'
                || e.code === 'projects.missing');
              const missingEncoder = result.errors.some((e) => e.code === 'encoder.missing');
              const cancelled = result.errors.some((e) => e.code === 'export.cancelled');
              sendErrors(
                res,
                notFound ? 404 : missingEncoder ? 503 : cancelled ? 499 : 400,
                result.errors,
              );
              return;
            }
            sendJson(res, 200, {
              ok: true,
              snapshotId: result.snapshotId,
              artifact: {
                ...result.artifact,
                folderUrl: pathToFileURL(result.artifact.folder).href,
              },
            });
            return;
          }

          const ac = new AbortController();
          // Abort only on premature disconnect. A normal request `close` after
          // the body is read must not cancel an in-flight encode.
          const onResponseClose = () => {
            if (!res.writableFinished && !ac.signal.aborted) ac.abort();
          };
          res.on('close', onResponseClose);
          res.writeHead(200, {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          /** @param {unknown} event */
          const writeEvent = (event) => {
            if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
          };
          try {
            const result = await exportStudioProject(config.projectsDir, projectId, {
              snapshotId: parsed.body.snapshotId,
              exportOptions,
              nowTicks: studioTicks(),
              hand: handStore,
              signal: ac.signal,
              onProgress: (progress) => {
                writeEvent({ type: 'progress', ...progress });
              },
            });
            if (!result.ok) {
              writeEvent({ type: 'error', ok: false, errors: result.errors });
              res.end();
              return;
            }
            writeEvent({
              type: 'done',
              ok: true,
              snapshotId: result.snapshotId,
              artifact: {
                ...result.artifact,
                folderUrl: pathToFileURL(result.artifact.folder).href,
              },
            });
            res.end();
          } catch (error) {
            writeEvent({
              type: 'error',
              ok: false,
              errors: [studioError(
                'export.failed',
                '/export',
                /** @type {Error} */ (error).message,
              )],
            });
            res.end();
          } finally {
            res.off('close', onResponseClose);
          }
          return;
        }
      }

      const timeToNarrationMatch = pathname.match(/^\/api\/projects\/([^/]+)\/time-to-narration$/);
      if (method === 'POST' && timeToNarrationMatch) {
        const decoded = decodePathSegment(timeToNarrationMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const err = /** @type {Error & { code?: string }} */ (error);
          sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
          return;
        }
        const parsed = parseTimeToNarrationBody(body);
        if (!parsed.ok) {
          sendErrors(res, 400, parsed.errors);
          return;
        }
        await postStudioTimeToNarration(req, res, {
          projectsDir: config.projectsDir,
          projectId: decoded.value,
          body: parsed.body,
          nowTicks: studioTicks(),
          sendErrors,
        });
        return;
      }

      const narrationWordsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/narration\/words$/);
      if (method === 'POST' && narrationWordsMatch) {
        const decoded = decodePathSegment(narrationWordsMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        await postStudioNarrationWords(req, res, {
          projectsDir: config.projectsDir,
          projectId: decoded.value,
          nowTicks: studioTicks(),
          sendErrors,
          sendJson,
        });
        return;
      }

      const waveformMatch = pathname.match(/^\/api\/projects\/([^/]+)\/audio-waveform\/(voice|music)$/);
      if (method === 'GET' && waveformMatch) {
        const decoded = decodePathSegment(waveformMatch[1]);
        if (!decoded.ok) { sendErrors(res, 404, decoded.errors); return; }
        const opened = openStudioProject(config.projectsDir, decoded.value);
        if (!opened.ok) { sendErrors(res, 404, opened.errors); return; }
        const voice = waveformMatch[2] === 'voice';
        const ref = voice ? opened.project.narration : opened.project.music;
        const bytes = voice ? opened.project.narrationBytes : opened.project.musicBytes;
        if (!ref || !bytes) { sendErrors(res, 404, [studioError('audio.missing', '/audio', 'This track has no audio.')]); return; }
        const waveform = waveforms.get(ref.sha256, bytes);
        if (!waveform.ok) { sendErrors(res, 400, [studioError('audio.unsupported', '/audio', waveform.reason)]); return; }
        sendJson(res, 200, { ok: true, sha256: ref.sha256, durationTicks: waveform.durationTicks, peaks: waveform.peaks });
        return;
      }

      const narrationMatch = pathname.match(/^\/api\/projects\/([^/]+)\/narration$/);
      if (method === 'DELETE' && narrationMatch) {
        const decoded = decodePathSegment(narrationMatch[1]);
        if (!decoded.ok) { sendErrors(res, 404, decoded.errors); return; }
        const removed = removeStudioNarration(config.projectsDir, decoded.value, { nowTicks: studioTicks() });
        if (!removed.ok) sendErrors(res, 400, removed.errors);
        else sendJson(res, 200, { ok: true, project: removed.summary });
        return;
      }
      if (method === 'POST' && narrationMatch) {
        const decoded = decodePathSegment(narrationMatch[1]);
        if (!decoded.ok) {
          sendErrors(res, 404, decoded.errors);
          return;
        }
        await postStudioNarration(req, res, {
          projectsDir: config.projectsDir,
          projectId: decoded.value,
          uploadBytes: narrationUploadBytes,
          nowTicks: studioTicks(),
          speech,
          sendErrors,
        });
        return;
      }

      const musicMatch = pathname.match(/^\/api\/projects\/([^/]+)\/music(?:\/(audio|level))?$/);
      if (musicMatch) {
        const decoded = decodePathSegment(musicMatch[1]);
        if (!decoded.ok) { sendErrors(res, 404, decoded.errors); return; }
        const projectId = decoded.value;
        if (method === 'POST' && musicMatch[2] === undefined) {
          await postStudioMusic(req, res, { projectsDir: config.projectsDir, projectId, uploadBytes: musicUploadBytes, nowTicks: studioTicks(), sendErrors, sendJson });
          return;
        }
        if (method === 'DELETE' && musicMatch[2] === undefined) {
          const removed = removeStudioMusic(config.projectsDir, projectId, { nowTicks: studioTicks() });
          if (!removed.ok) sendErrors(res, 400, removed.errors);
          else sendJson(res, 200, { ok: true, project: removed.summary });
          return;
        }
        if (method === 'POST' && musicMatch[2] === 'level') {
          let body;
          try { body = await readJsonBody(req); } catch (error) {
            const err = /** @type {Error & { code?: string }} */ (error);
            sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
            return;
          }
          const gainDb = body && typeof body === 'object' && !Array.isArray(body) ? body.gainDb : undefined;
          if (typeof gainDb !== 'number') { sendErrors(res, 400, [studioError('body.invalid', '/gainDb', 'Body must contain a numeric gainDb.')]); return; }
          const changed = setStudioMusicGain(config.projectsDir, projectId, gainDb, { nowTicks: studioTicks() });
          if (!changed.ok) sendErrors(res, 400, changed.errors);
          else sendJson(res, 200, { ok: true, project: changed.summary });
          return;
        }
        if (method === 'GET' && musicMatch[2] === 'audio') {
          const opened = openStudioProject(config.projectsDir, projectId);
          if (!opened.ok || opened.project.music === null || opened.project.directory === null) {
            sendErrors(res, 404, opened.ok ? [studioError('music.missing', '/music', 'This project has no music track.')] : opened.errors);
            return;
          }
          const bytes = opened.project.musicBytes;
          sendWav(req, res, bytes);
          return;
        }
      }

      const narrationAudioMatch = pathname.match(/^\/api\/projects\/([^/]+)\/narration\/audio$/);
      if (method === 'GET' && narrationAudioMatch) {
        const decoded = decodePathSegment(narrationAudioMatch[1]);
        if (!decoded.ok) { sendErrors(res, 404, decoded.errors); return; }
        const opened = openStudioProject(config.projectsDir, decoded.value);
        if (!opened.ok || opened.project.narration === null || opened.project.narrationBytes === null) {
          sendErrors(res, 404, opened.ok ? [studioError('narration.missing', '/narration', 'This project has no narration.')] : opened.errors);
          return;
        }
        const bytes = opened.project.narrationBytes;
        sendWav(req, res, bytes);
        return;
      }

      if (method === 'POST' && pathname === '/api/reveal') {
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const err = /** @type {Error & { code?: string }} */ (error);
          sendErrors(res, 400, [studioError(err.code ?? 'body.invalid', '/', err.message)]);
          return;
        }
        if (body === null || typeof body !== 'object' || Array.isArray(body)
          || typeof /** @type {{ path?: unknown }} */ (body).path !== 'string') {
          sendErrors(res, 400, [studioError('body.invalid', '/path', 'Body must be { "path": string }.')]);
          return;
        }
        const target = /** @type {{ path: string }} */ (body).path;
        const resolved = resolvePathUnderRoot(config.projectsDir, target);
        if (!resolved.ok) {
          sendErrors(res, 404, resolved.errors);
          return;
        }
        const revealed = await revealFolder(resolved.path);
        if (!revealed.ok) {
          sendErrors(res, 500, revealed.errors);
          return;
        }
        sendJson(res, 200, { ok: true, path: resolved.path });
        return;
      }

      // Deep links: /, /projects/:id and /proposals/:id serve the studio page.
      if (method === 'GET' && (
        pathname === '/'
        || /^\/projects\/[^/]+\/?$/.test(pathname)
        || /^\/proposals\/[^/]+\/?$/.test(pathname)
      )) {
        const index = join(config.publicDir, 'index.html');
        if (!existsSync(index)) {
          sendErrors(res, 500, [studioError('static.missing', '/', 'Studio page assets are missing.')]);
          return;
        }
        const html = readFileSync(index);
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': html.byteLength,
          'Cache-Control': 'no-store',
        });
        res.end(html);
        return;
      }

      if (method === 'GET') {
        const file = resolvePublicFile(config.publicDir, pathname);
        if (file !== null) {
          const body = readFileSync(file);
          const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
          res.writeHead(200, {
            'Content-Type': type,
            'Content-Length': body.byteLength,
            'Cache-Control': 'no-store',
          });
          res.end(body);
          return;
        }
      }

      sendErrors(res, 404, [studioError('route.not-found', pathname, 'Not found.')]);
    } catch (error) {
      sendErrors(res, 500, [studioError(
        'server.error',
        '/',
        error instanceof Error ? error.message : 'Unexpected server error.',
      )]);
    }
  });
  server.on('close', () => { previewPreparation.close(); thumbnailWorker.close(); });

  return {
    server,
    config,
    /**
     * @param {{ port?: number, host?: string }} [listenOptions]
     * @returns {Promise<{ host: string, port: number }>}
     */
    listen(listenOptions = {}) {
      const host = listenOptions.host ?? config.host;
      const port = listenOptions.port ?? config.port;
      return new Promise((resolve, reject) => {
        const onError = (/** @type {NodeJS.ErrnoException} */ error) => {
          server.off('error', onError);
          if (error.code === 'EADDRINUSE') {
            reject(Object.assign(
              new Error(`Port ${port} is already in use on ${host}. Choose another PORT or stop the other process.`),
              { code: 'EADDRINUSE' },
            ));
            return;
          }
          reject(error);
        };
        server.on('error', onError);
        server.listen(port, host, () => {
          server.off('error', onError);
          const address = server.address();
          if (address === null || typeof address === 'string') {
            reject(new Error('Studio server failed to report a TCP address.'));
            return;
          }
          resolve({ host: address.address, port: address.port });
        });
      });
    },
    close() {
      return new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}
