// @ts-check
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as yieldToRequests } from 'node:timers/promises';
import { incomingWipeSource, resolveSceneFrame } from '../project/export-compose.js';
import { completedRasterFrameInputs } from '../scene/render-frame.js';
import { videoDurationTicks } from '../project/cues.js';
import { ticksToFrame } from '../scene/timeline.js';
import { encodeStudioPreviewFrame } from './preview.js';

/** Temporary, bounded preview pictures. The directory is removed with the studio server. */
export const DEFAULT_PREVIEW_CACHE_LIMIT = 128 * 1024 * 1024;

/** @typedef {{ path: string, bytes: number, sceneId: string, signature: string, used: number }} CacheEntry */

export class PreviewPreparationCache {
  #directory;
  #limit;
  /** @type {Map<string, CacheEntry>} */
  #entries = new Map();
  #bytes = 0;
  #generation = 0;
  #paused = false;
  #closed = false;
  #status = { ready: 0, total: 0 };
  #jobKey = '';
  #cursor = 0;
  #running = false;
  /** @type {{ projectId: string, project: import('../project/io.js').Project, total: number, generation: number } | null} */
  #latest = null;
  #cancelRender;
  /** @type {WeakMap<import('../project/io.js').ProjectScene, { files: string, hash: string }>} */
  #assetHashes = new WeakMap();
  /** @type {WeakMap<import('../project/io.js').ProjectScene, { assets: string, hash: string | null }>} */
  #endpointHashes = new WeakMap();
  /** @type {Map<string, { stamp: string, hash: string }>} */
  #fileHashes = new Map();

  /** @param {{ limitBytes?: number, directory?: string, render?: (project: import('../project/io.js').Project, frame: number) => ReturnType<typeof encodeStudioPreviewFrame> | Promise<ReturnType<typeof encodeStudioPreviewFrame>>, cancelRender?: () => void, identitySalt?: (project: import('../project/io.js').Project) => string }} [options] */
  constructor(options = {}) {
    this.#limit = options.limitBytes ?? DEFAULT_PREVIEW_CACHE_LIMIT;
    if (!Number.isInteger(this.#limit) || this.#limit < 1) throw new RangeError('Preview cache limit must be positive bytes.');
    this.#directory = options.directory ?? mkdtempSync(join(tmpdir(), 'animation-studio-preview-'));
    this.renderFrame = options.render ?? ((project, frame) => encodeStudioPreviewFrame(project, frame, 'png'));
    this.identitySalt = options.identitySalt ?? (() => '');
    this.#cancelRender = options.cancelRender;
  }

  /** @type {(project: import('../project/io.js').Project, frame: number) => ReturnType<typeof encodeStudioPreviewFrame> | Promise<ReturnType<typeof encodeStudioPreviewFrame>>} */
  renderFrame;
  /** @type {(project: import('../project/io.js').Project) => string} */
  identitySalt;

  /** @param {string} projectId @param {import('../project/io.js').Project} project @param {number} startFrame */
  prepare(projectId, project, startFrame = 0) {
    if (this.#closed) return;
    const wasPaused = this.#paused;
    this.#paused = false;
    const jobKey = `${projectId}:${createHash('sha256').update(JSON.stringify([project.size, project.scenes, project.scenes.map((scene) => this.#assetHash(scene)), this.identitySalt(project)])).digest('hex')}`;
    const total = ticksToFrame(videoDurationTicks(project));
    this.#status = { ready: this.#countReady(projectId, project, total), total };
    if (jobKey !== this.#jobKey) {
      this.#cancelRender?.();
      this.#jobKey = jobKey;
      this.#cursor = Math.max(0, Math.min(total, startFrame));
      this.#generation++;
    } else if (wasPaused) {
      if (this.#status.ready >= total) {
        this.#cursor = total;
        return;
      }
      this.#cursor = Math.max(0, Math.min(total, startFrame));
    } else if (!this.#running && this.#cursor >= total) {
      if (this.#status.ready >= total) return;
      this.#cursor = Math.max(0, Math.min(total, startFrame));
      this.#generation++;
    }
    const generation = this.#generation;
    this.#latest = { projectId, project, total, generation };
    if (this.#running) return;
    void this.#fill(generation, projectId, project, total);
  }

  /** Higher priority work pauses the next background frame. */
  pause() {
    this.#paused = true;
    this.#generation++;
    this.#cancelRender?.();
  }

  /** @param {string} projectId */
  stop(projectId) {
    if (this.#jobKey.startsWith(`${projectId}:`)) this.pause();
  }

  /** @param {string} projectId @param {import('../project/io.js').Project} project @param {number} frame */
  read(projectId, project, frame) {
    const key = this.#key(projectId, frame);
    const expected = this.#identity(project, frame);
    const entry = this.#entries.get(key);
    if (!entry || !expected || entry.sceneId !== expected.sceneId || entry.signature !== expected.signature) {
      if (entry) this.#remove(key, entry);
      return null;
    }
    entry.used = Date.now();
    return readFileSync(entry.path);
  }

  /** @param {string} projectId @param {import('../project/io.js').Project} project */
  status(projectId, project) {
    const total = ticksToFrame(videoDurationTicks(project));
    return { ...this.#status, ready: this.#countReady(projectId, project, total), total };
  }

  /** @param {string} projectId @param {import('../project/io.js').Project} project @param {number} frame @param {Buffer} data */
  store(projectId, project, frame, data) {
    const identity = this.#identity(project, frame);
    if (identity) this.#store(this.#key(projectId, frame), identity, data);
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    this.#generation++;
    this.#cancelRender?.();
    this.#entries.clear();
    this.#bytes = 0;
    rmSync(this.#directory, { recursive: true, force: true });
  }

  get directory() { return this.#directory; }

  async #fill(generation, projectId, project, total) {
    this.#running = true;
    try {
      // Start near the requested frame, then wrap so earlier invalid ranges are prepared too.
      const start = total > 0 ? this.#cursor % total : 0;
      for (let offset = 0; offset < total; offset++) {
        const frame = (start + offset) % total;
        await yieldToRequests();
        if (this.#closed || this.#paused || generation !== this.#generation) return;
        this.#cursor = frame + 1;
        const key = this.#key(projectId, frame);
        const identity = this.#identity(project, frame);
        if (!identity) continue;
        const existing = this.#entries.get(key);
        if (existing && existing.sceneId === identity.sceneId && existing.signature === identity.signature) continue;
        const encoded = await this.renderFrame(project, frame);
        if (this.#closed || this.#paused || generation !== this.#generation) return;
        if (!encoded.ok) continue;
        // A source can change while a worker is rendering, even without another prepare call.
        const current = this.#identity(project, frame);
        if (!current || current.sceneId !== identity.sceneId || current.signature !== identity.signature) continue;
        this.#store(key, identity, encoded.body);
      }
      this.#cursor = total;
    } finally {
      this.#running = false;
      const latest = this.#latest;
      if (!this.#closed && !this.#paused && latest && latest.generation === this.#generation
        && generation !== this.#generation) {
        void this.#fill(latest.generation, latest.projectId, latest.project, latest.total);
      }
    }
  }

  /** @param {string} projectId @param {number} frame */
  #key(projectId, frame) { return `${createHash('sha256').update(projectId).digest('hex')}-${frame}`; }

  /** @param {import('../project/io.js').Project} project @param {number} frame */
  #identity(project, frame) {
    const resolved = resolveSceneFrame(project.scenes, frame);
    if (!resolved) return null;
    const scene = resolved.scene;
    const outgoing = resolved.held ? null : incomingWipeSource(project.scenes, project.scenes.indexOf(scene), resolved.localFrame);
    const signature = this.#signature(project, scene, outgoing, this.identitySalt(project));
    return signature === null ? null : { sceneId: scene.scene.id, signature };
  }

  /** Recheck file metadata on access. Hash file bytes only when metadata changes.
   * @param {import('../project/io.js').ProjectScene} entry */
  #assetHash(entry) {
    try {
      const files = entry.scene.layers.map((layer) => {
        const path = join(entry.scene.source.directory, ...layer.file.split('/'));
        const stat = statSync(path, { bigint: true });
        const stamp = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(String).join(':');
        let cached = this.#fileHashes.get(path);
        if (!cached || cached.stamp !== stamp) {
          cached = { stamp, hash: createHash('sha256').update(readFileSync(path)).digest('hex') };
          if (this.#fileHashes.size >= 4096) this.#fileHashes.clear();
          this.#fileHashes.set(path, cached);
        }
        return [layer.file, cached.hash];
      });
      const key = JSON.stringify(files);
      const previous = this.#assetHashes.get(entry);
      if (previous?.files === key) return previous.hash;
      const hash = createHash('sha256').update(key).digest('hex');
      this.#assetHashes.set(entry, { files: key, hash });
      return hash;
    } catch {
      // An unreadable source cannot safely reuse a picture.
      return null;
    }
  }

  /** The shared renderer shows complete rasters at the outgoing endpoint with no pen.
   * Keep the full outgoing identity when completion cannot be established.
   * @param {import('../project/io.js').ProjectScene} entry @param {string} assets */
  #endpointHash(entry, assets) {
    const previous = this.#endpointHashes.get(entry);
    if (previous?.assets === assets) return previous.hash;
    const inputs = completedRasterFrameInputs(entry.timeline, entry.scene.layers);
    const hash = inputs === null ? null : createHash('sha256')
      .update(JSON.stringify([entry.scene.source, assets, inputs])).digest('hex');
    this.#endpointHashes.set(entry, { assets, hash });
    return hash;
  }

  /** @param {import('../project/io.js').Project} project
   * @param {import('../project/io.js').ProjectScene} scene
   * @param {import('../project/io.js').ProjectScene | null} outgoing @param {string} salt */
  #signature(project, scene, outgoing, salt) {
    const assets = this.#assetHash(scene);
    const outgoingAssets = outgoing ? this.#assetHash(outgoing) : null;
    if (assets === null || (outgoing && outgoingAssets === null)) return null;
    const endpoint = outgoing && outgoingAssets ? this.#endpointHash(outgoing, outgoingAssets) : null;
    const dependency = outgoing ? (endpoint ? ['endpoint', endpoint] : ['scene', outgoing, outgoingAssets]) : null;
    return createHash('sha256').update(JSON.stringify([project.size, scene, assets, salt, dependency])).digest('hex');
  }

  /** @param {string} projectId @param {import('../project/io.js').Project} project @param {number} total */
  #countReady(projectId, project, total) {
    let count = 0;
    const salt = this.identitySalt(project);
    const signatures = project.scenes.map((scene, index) => ({
      base: this.#signature(project, scene, null, salt),
      wipe: index > 0 ? this.#signature(project, scene, project.scenes[index - 1], salt) : null,
    }));
    const prefix = createHash('sha256').update(projectId).digest('hex') + '-';
    for (const [key, entry] of this.#entries) {
      if (!key.startsWith(prefix)) continue;
      const frame = Number(key.slice(prefix.length));
      if (frame >= total) continue;
      const resolved = resolveSceneFrame(project.scenes, frame);
      if (!resolved || resolved.scene.scene.id !== entry.sceneId) continue;
      const index = project.scenes.indexOf(resolved.scene);
      const outgoing = resolved.held ? null : incomingWipeSource(project.scenes, index, resolved.localFrame);
      if ((outgoing ? signatures[index].wipe : signatures[index].base) === entry.signature) count++;
    }
    return count;
  }
  /** @param {string} key @param {{ sceneId: string, signature: string }} identity @param {Buffer} data */
  #store(key, identity, data) {
    if (data.byteLength > this.#limit) return;
    const old = this.#entries.get(key);
    if (old) this.#remove(key, old);
    while (this.#bytes + data.byteLength > this.#limit && this.#entries.size > 0) {
      const oldest = [...this.#entries.entries()].sort((a, b) => a[1].used - b[1].used)[0];
      if (!oldest) break;
      this.#remove(oldest[0], oldest[1]);
    }
    const path = join(this.#directory, `${key}.png`);
    writeFileSync(path, data);
    const bytes = statSync(path).size;
    this.#entries.set(key, { path, bytes, ...identity, used: Date.now() });
    this.#bytes += bytes;
  }

  /** @param {string} key @param {CacheEntry} entry */
  #remove(key, entry) {
    this.#entries.delete(key);
    this.#bytes -= entry.bytes;
    rmSync(entry.path, { force: true });
  }
}
