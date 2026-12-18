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
import { handContentIdentity } from './hand.js';

/** Temporary, bounded preview pictures. The directory is removed with the studio server. */
export const DEFAULT_PREVIEW_CACHE_LIMIT = 128 * 1024 * 1024;

/**
 * Read and hash the same layer bytes. A snapshot carries these bytes to the
 * renderer, so an external A→B→A replacement cannot change the rendered input.
 * @param {import('../project/io.js').ProjectScene} entry
 * @param {boolean} retain
 * @param {Map<string, string>} [hashes] shared only within a scan
 */
function readLayerSources(entry, retain, hashes = undefined) {
  const files = [];
  /** @type {Map<string, { bytes?: Buffer, hash: string }>} */
  const contents = new Map();
  for (const layer of entry.scene.layers) {
    let content = contents.get(layer.file);
    if (!content) {
      const path = join(entry.scene.source.directory, ...layer.file.split('/'));
      const known = retain ? undefined : hashes?.get(path);
      if (known) content = { hash: known };
      else {
        const bytes = readFileSync(path);
        const hash = createHash('sha256').update(bytes).digest('hex');
        if (!retain) hashes?.set(path, hash);
        content = retain ? { bytes, hash } : { hash };
      }
      contents.set(layer.file, content);
    }
    files.push([layer.file, content.hash]);
  }
  return {
    hash: createHash('sha256').update(JSON.stringify(files)).digest('hex'),
    bytes: retain ? Object.fromEntries([...contents].map(([file, content]) => [file, content.bytes])) : null,
  };
}

/** @typedef {{ path: string, bytes: number, sceneId: string, signature: string, used: number }} CacheEntry */
/** @typedef {{ hand: import('./hand.js').HandResolution | undefined, salt: string }} PreviewHandContext */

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
  /** @type {{ projectId: string, project: import('../project/io.js').Project, generation: number, salt: string } | null} */
  #running = null;
  /** @type {{ projectId: string, project: import('../project/io.js').Project, total: number, generation: number } | null} */
  #latest = null;
  #cancelRender;
  /** @type {{ resolve: (size?: import('../scene/frame-sizes.js').FrameSize) => import('./hand.js').HandResolution } | undefined} */
  #handStore;
  /** @type {WeakMap<import('../project/io.js').ProjectScene, { assets: string, hash: string | null }>} */
  #endpointHashes = new WeakMap();

  /** @param {{ limitBytes?: number, directory?: string, render?: (project: import('../project/io.js').Project, frame: number, hand?: import('./hand.js').HandResolution) => ReturnType<typeof encodeStudioPreviewFrame> | Promise<ReturnType<typeof encodeStudioPreviewFrame>>, handStore?: { resolve: (size?: import('../scene/frame-sizes.js').FrameSize) => import('./hand.js').HandResolution }, cancelRender?: () => void, identitySalt?: (project: import('../project/io.js').Project) => string }} [options] */
  constructor(options = {}) {
    this.#limit = options.limitBytes ?? DEFAULT_PREVIEW_CACHE_LIMIT;
    if (!Number.isInteger(this.#limit) || this.#limit < 1) throw new RangeError('Preview cache limit must be positive bytes.');
    this.#directory = options.directory ?? mkdtempSync(join(tmpdir(), 'animation-studio-preview-'));
    this.#handStore = options.handStore;
    this.renderFrame = options.render ?? ((project, frame, hand) => encodeStudioPreviewFrame(project, frame, 'png',
      hand ? { hand: { resolve: () => hand } } : {}));
    this.identitySalt = options.identitySalt ?? (() => '');
    this.#cancelRender = options.cancelRender;
  }

  /** @type {(project: import('../project/io.js').Project, frame: number, hand?: import('./hand.js').HandResolution) => ReturnType<typeof encodeStudioPreviewFrame> | Promise<ReturnType<typeof encodeStudioPreviewFrame>>} */
  renderFrame;
  /** @type {(project: import('../project/io.js').Project) => string} */
  identitySalt;

  /** @param {string} projectId @param {import('../project/io.js').Project} project @param {number} startFrame @param {PreviewHandContext} [context] */
  prepare(projectId, project, startFrame = 0, context = undefined) {
    if (this.#closed) return;
    const wasPaused = this.#paused;
    this.#paused = false;
    const scan = this.#scan(project, context);
    const jobKey = `${projectId}:${createHash('sha256').update(JSON.stringify([project.size, project.scenes, scan.assets, scan.salt])).digest('hex')}`;
    const total = ticksToFrame(videoDurationTicks(project));
    this.#status = { ready: this.#countReady(projectId, project, total, scan), total };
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
    void this.#fill(generation, projectId, project, total, scan);
  }

  /** A playback miss can arrive on every frame. Keep the active job running
   * for the same cached project; reads and render snapshots still check sources.
   * @param {string} projectId @param {import('../project/io.js').Project} project
   * @param {number} startFrame @param {PreviewHandContext} [context] */
  prepareForPlayback(projectId, project, startFrame, context = this.captureHand(project)) {
    const active = this.#running;
    if (!this.#paused && active && active.projectId === projectId && active.project === project
      && active.generation === this.#generation && active.salt === context.salt) return;
    this.prepare(projectId, project, startFrame, context);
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

  /** @param {string} projectId @param {import('../project/io.js').Project} project @param {number} frame @param {PreviewHandContext} [context] */
  read(projectId, project, frame, context = undefined) {
    const key = this.#key(projectId, frame);
    const expected = this.#identity(project, frame, context);
    const entry = this.#entries.get(key);
    if (!entry || !expected || entry.sceneId !== expected.sceneId || entry.signature !== expected.signature) {
      if (entry) this.#remove(key, entry);
      return null;
    }
    entry.used = Date.now();
    return readFileSync(entry.path);
  }

  /** @param {string} projectId @param {import('../project/io.js').Project} project @param {PreviewHandContext} [context] */
  status(projectId, project, context = undefined) {
    const total = ticksToFrame(videoDurationTicks(project));
    return { ...this.#status, ready: this.#countReady(projectId, project, total, this.#scan(project, context)), total };
  }

  /** Render a foreground picture from the same captured inputs used for its cache identity.
   * @param {string} projectId @param {import('../project/io.js').Project} project @param {number} frame
   * @param {(project: import('../project/io.js').Project, frame: number, hand?: import('./hand.js').HandResolution) => ReturnType<typeof encodeStudioPreviewFrame>} render @param {PreviewHandContext} [context] */
  renderAndStore(projectId, project, frame, render, context = undefined) {
    const captured = context ?? this.captureHand(project);
    const identity = this.#identity(project, frame, captured);
    const snapshot = identity ? this.#snapshot(project, frame, identity, captured) : null;
    const encoded = render(snapshot?.project ?? project, frame, snapshot?.hand ?? captured.hand);
    if (snapshot && identity && encoded.ok) {
      const current = this.#identity(project, frame, context);
      if (current && current.sceneId === identity.sceneId && current.signature === identity.signature) {
        this.#store(this.#key(projectId, frame), identity, encoded.body);
      }
    }
    return encoded;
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

  async #fill(generation, projectId, project, total, scan = this.#scan(project)) {
    this.#running = { projectId, project, generation, salt: scan.salt };
    try {
      // Start near the requested frame, then wrap so earlier invalid ranges are prepared too.
      const start = total > 0 ? this.#cursor % total : 0;
      for (let offset = 0; offset < total; offset++) {
        const frame = (start + offset) % total;
        await yieldToRequests();
        if (this.#closed || this.#paused || generation !== this.#generation) return;
        this.#cursor = frame + 1;
        const key = this.#key(projectId, frame);
        const identity = this.#scannedIdentity(project, frame, scan);
        if (!identity) continue;
        const existing = this.#entries.get(key);
        if (existing && existing.sceneId === identity.sceneId && existing.signature === identity.signature) continue;
        const snapshot = this.#snapshot(project, frame, identity);
        if (!snapshot) { scan = this.#scan(project); continue; }
        const encoded = await this.renderFrame(snapshot.project, frame, snapshot.hand);
        if (this.#closed || this.#paused || generation !== this.#generation) return;
        if (!encoded.ok) continue;
        // A source can change while a worker is rendering, even without another prepare call.
        const current = this.#identity(project, frame);
        if (!current || current.sceneId !== identity.sceneId || current.signature !== identity.signature) {
          scan = this.#scan(project);
          continue;
        }
        this.#store(key, identity, encoded.body);
      }
      this.#cursor = total;
    } finally {
      this.#running = null;
      const latest = this.#latest;
      if (!this.#closed && !this.#paused && latest && latest.generation === this.#generation
        && generation !== this.#generation) {
        void this.#fill(latest.generation, latest.projectId, latest.project, latest.total);
      }
    }
  }

  /** Capture one request's resolved pen and identity for cache access and rendering.
   * Background renders capture and recheck their own inputs.
   * @param {import('../project/io.js').Project} project */
  captureHand(project) {
    const hand = this.#handStore?.resolve(project.size);
    return Object.freeze({ hand, salt: JSON.stringify([this.identitySalt(project), handContentIdentity(hand)]) });
  }

  /** Hash each distinct source once per scan. Cache reads and newly rendered
   * pictures still verify current bytes independently.
   * @param {import('../project/io.js').Project} project */
  #scan(project, context = this.captureHand(project)) {
    /** @type {Map<string, string>} */
    const hashes = new Map();
    const assets = project.scenes.map((scene) => this.#assetHash(scene, hashes));
    const salt = context.salt;
    const signatures = project.scenes.map((scene, index) => ({
      base: this.#signature(project, scene, null, salt, { assets: assets[index], outgoingAssets: null }),
      wipe: index > 0 ? this.#signature(project, scene, project.scenes[index - 1], salt,
        { assets: assets[index], outgoingAssets: assets[index - 1] }) : null,
    }));
    return { assets, salt, signatures };
  }

  #scannedIdentity(project, frame, scan) {
    const resolved = resolveSceneFrame(project.scenes, frame);
    if (!resolved) return null;
    const index = project.scenes.indexOf(resolved.scene);
    const outgoing = resolved.held ? null : incomingWipeSource(project.scenes, index, resolved.localFrame);
    const signature = outgoing ? scan.signatures[index].wipe : scan.signatures[index].base;
    return signature === null ? null : { sceneId: resolved.scene.scene.id, signature };
  }

  /** @param {string} projectId @param {number} frame */
  #key(projectId, frame) { return `${createHash('sha256').update(projectId).digest('hex')}-${frame}`; }

  /** @param {import('../project/io.js').Project} project @param {number} frame */
  #identity(project, frame, context = this.captureHand(project)) {
    const resolved = resolveSceneFrame(project.scenes, frame);
    if (!resolved) return null;
    const scene = resolved.scene;
    const outgoing = resolved.held ? null : incomingWipeSource(project.scenes, project.scenes.indexOf(scene), resolved.localFrame);
    const signature = this.#signature(project, scene, outgoing, context.salt);
    return signature === null ? null : { sceneId: scene.scene.id, signature };
  }

  /** Capture only the scenes the shared renderer can read for this frame.
   * @param {import('../project/io.js').Project} project @param {number} frame
   * @param {{ sceneId: string, signature: string }} expected */
  #snapshot(project, frame, expected, context = this.captureHand(project)) {
    const resolved = resolveSceneFrame(project.scenes, frame);
    if (!resolved) return null;
    const scene = resolved.scene;
    const outgoing = resolved.held ? null : incomingWipeSource(project.scenes, project.scenes.indexOf(scene), resolved.localFrame);
    try {
      const current = readLayerSources(scene, true);
      const previous = outgoing ? readLayerSources(outgoing, true) : null;
      const signature = this.#signature(project, scene, outgoing, context.salt, {
        assets: current.hash, outgoingAssets: previous?.hash ?? null,
      });
      if (signature !== expected.signature || !current.bytes || (outgoing && !previous?.bytes)) return null;
      const scenes = project.scenes.map((entry) => {
        const bytes = entry === scene ? current.bytes : entry === outgoing ? previous?.bytes : null;
        return bytes ? { ...entry, scene: { ...entry.scene, source: { ...entry.scene.source, layerBytes: bytes } } } : entry;
      });
      return { project: { ...project, scenes }, hand: context.hand };
    } catch {
      // Unreadable or changing sources are never safe to cache.
      return null;
    }
  }

  /** Hash actual bytes on access, including changes that preserve file metadata.
   * @param {import('../project/io.js').ProjectScene} entry */
  #assetHash(entry, hashes = undefined) {
    try {
      return readLayerSources(entry, false, hashes).hash;
    } catch {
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
   * @param {import('../project/io.js').ProjectScene | null} outgoing @param {string} salt
   * @param {{ assets: string | null, outgoingAssets: string | null }} [captured] */
  #signature(project, scene, outgoing, salt, captured = undefined) {
    const assets = captured ? captured.assets : this.#assetHash(scene);
    const outgoingAssets = captured ? captured.outgoingAssets : outgoing ? this.#assetHash(outgoing) : null;
    if (assets === null || (outgoing && outgoingAssets === null)) return null;
    const endpoint = outgoing && outgoingAssets ? this.#endpointHash(outgoing, outgoingAssets) : null;
    const dependency = outgoing ? (endpoint ? ['endpoint', endpoint] : ['scene', outgoing, outgoingAssets]) : null;
    return createHash('sha256').update(JSON.stringify([project.size, scene, assets, salt, dependency])).digest('hex');
  }

  /** @param {string} projectId @param {import('../project/io.js').Project} project @param {number} total */
  #countReady(projectId, project, total, scan = this.#scan(project)) {
    let count = 0;
    const { signatures } = scan;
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
