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
import { importStudioPsdScene, storeStudioPsd } from './psd-import.js';
import {
  applyStudioProjectEdit, createStudioProject, listStudioProjects, openStudioProject,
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
} from './narration.js';
import { postStudioTimeToNarration } from './time-to-narration.js';
import { encodeStudioPreviewFrame } from './preview.js';
import { resolvePathUnderRoot, studioError } from './paths.js';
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
 * @param {{
 *   port?: number,
 *   host?: string,
 *   projectsDir?: string,
 *   proposalsDir?: string,
 *   publicDir?: string,
 *   env?: NodeJS.ProcessEnv,
 *   exportOptions?: ExportOptions,
 *   narrationUploadBytes?: number,
 *   speech?: {
 *     env?: NodeJS.ProcessEnv,
 *     runFilter?: import('./narration.js').SpeechOptions['runFilter'],
 *   },
 * }} [options]
 */
export function createStudioServer(options = {}) {
  const config = resolveStudioConfig(options);
  const exportOptions = options.exportOptions ?? {};
  const narrationUploadBytes = options.narrationUploadBytes ?? NARRATION_UPLOAD_BYTES;
  const speech = {
    env: options.speech?.env,
    runFilter: options.speech?.runFilter,
  };
  const proposalSession = new ProposalSession();

  const server = createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const host = req.headers.host ?? `${config.host}:${config.port}`;
      const url = new URL(req.url ?? '/', `http://${host}`);
      const { pathname, searchParams } = url;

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
        const result = importStudioPsdScene(config.projectsDir, decoded.value, parsed.body);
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
        /^\/api\/projects\/([^/]+)\/scenes\/(scene-add|scene-duplicate|scene-delete|scene-reorder)$/,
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
        const result = applyStudioProjectEdit(config.projectsDir, decoded.value, (session) => {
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

      const timingMatch = pathname.match(
        /^\/api\/projects\/([^/]+)\/timing\/(scene-cue|scene-hold|object-cue|object-duration|object-anchor)$/,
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
        const result = applyStudioProjectEdit(config.projectsDir, decoded.value, (session) => {
          if (request.action === 'scene-cue') return session.setSceneCue(request.body.sceneId, request.body.cueTicks);
          if (request.action === 'scene-hold') return session.setSceneHold(request.body.sceneId, request.body.holdTicks);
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
          return session.setObjectAnchor(request.body.sceneId, request.body.layerId, request.body.wordIndex);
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

      const layerMatch = pathname.match(
        /^\/api\/projects\/([^/]+)\/layers\/(stack-order|layer-hidden|layer-lock|layer-translate)$/,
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
          return session.setLayerTranslate(
            request.body.sceneId,
            request.body.layerId,
            request.body.offsetX,
            request.body.offsetY,
          );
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

      const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)(?:\/(preview|export))?$/);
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
          sendJson(res, 200, { ok: true, project: opened.summary });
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
          if (req.destroyed || res.writableEnded) return;
          const encoded = encodeStudioPreviewFrame(
            opened.project,
            frameParsed.frame,
            formatParsed.format,
          );
          if (!encoded.ok) {
            sendErrors(res, 400, encoded.errors);
            return;
          }
          // Client moved on (scrub/play); skip the body so sockets do not linger in CLOSE_WAIT.
          if (req.destroyed || res.writableEnded) return;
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
          });
          res.end(encoded.body);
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
          sendErrors,
          sendJson,
        });
        return;
      }

      const narrationMatch = pathname.match(/^\/api\/projects\/([^/]+)\/narration$/);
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
          speech,
          sendErrors,
        });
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
