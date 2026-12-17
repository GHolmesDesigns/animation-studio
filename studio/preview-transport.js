// @ts-check
// Playback uses a media clock when available. Rendering never advances that clock.
const FPS = 30;

/** @typedef {{ element: HTMLMediaElement, src: string, duration: number, loop?: boolean }} PreviewTrack */
/** @typedef {{ voice?: PreviewTrack, music?: PreviewTrack }} PreviewTracks */

/** Give each saved sound its own media source when content is replaced.
 * @param {string} base @param {'narration' | 'music'} track @param {string} sha256 @param {string} origin */
export function previewAudioUrl(base, track, sha256, origin) {
  const url = new URL(base + '/' + track + '/audio', origin);
  url.searchParams.set('sha256', sha256);
  return url.href;
}

export class PreviewAudioClock {
  #now;
  #status;
  #generation = 0;
  #tracks = [];
  #master = null;
  #ready = false;
  #starting = false;
  #anchorMs = 0;
  #anchorSeconds = 0;
  #lastSeconds = 0;
  #offset = 0;
  #lastMediaTime = 0;
  #loopDuration = 0;

  /** @param {{ now: () => number, onStatus: (message: string) => void }} options */
  constructor({ now, onStatus }) {
    this.#now = now;
    this.#status = onStatus;
  }

  /** @param {number} seconds @param {PreviewTracks} tracks */
  start(seconds, tracks) {
    this.stop();
    const generation = this.#generation;
    this.#anchorMs = this.#now();
    this.#anchorSeconds = seconds;
    this.#lastSeconds = seconds;
    this.#status('');
    const candidates = [tracks.voice, tracks.music].filter((track) => track && (track.loop || seconds < track.duration));
    this.#master = candidates[0]?.element ?? null;
    this.#starting = this.#master !== null;
    for (const track of candidates) {
      if (!track) continue;
      const { element, src, duration, loop } = track;
      const position = loop && duration > 0 ? seconds % duration : seconds;
      const clearPending = () => {
        element.removeEventListener('loadedmetadata', prepare);
        element.removeEventListener('seeked', play);
      };
      const failed = () => {
        if (generation !== this.#generation) return;
        clearPending();
        if (element === this.#master) {
          const time = this.read();
          this.#ready = false;
          this.#starting = false;
          this.#master = null;
          this.#anchorSeconds = time;
          this.#lastSeconds = time;
          this.#anchorMs = this.#now();
        }
        this.#status('Sound is unavailable. Playback continues without the missing sound.');
      };
      const play = () => {
        clearPending();
        if (generation !== this.#generation) return;
        try {
          Promise.resolve(element.play()).then(() => {
            if (generation !== this.#generation || element !== this.#master) return;
            this.#lastMediaTime = element.currentTime;
            this.#starting = false;
            this.#ready = true;
          }).catch(failed);
        } catch { failed(); }
      };
      const prepare = () => {
        clearPending();
        if (generation !== this.#generation) return;
        try {
          // A fresh source can discard a seek made before its metadata loads.
          element.currentTime = position;
          if (element.seeking) element.addEventListener('seeked', play);
          else play();
        } catch { failed(); }
      };
      element.addEventListener('error', failed);
      this.#tracks.push({ element, failed, clearPending });
      try {
        if (element.src !== src) element.src = src;
        element.loop = Boolean(loop);
        if (element === this.#master) {
          this.#offset = seconds - position;
          this.#lastMediaTime = position;
          this.#loopDuration = loop ? duration : 0;
        }
        if (element.readyState === 0) element.addEventListener('loadedmetadata', prepare);
        else prepare();
      } catch { failed(); }
    }
  }

  read() {
    if (this.#starting) return this.#lastSeconds;
    let seconds;
    const media = this.#master;
    if (this.#ready && media && !media.paused && !media.ended) {
      const time = media.currentTime;
      if (this.#loopDuration > 0 && (time < this.#lastMediaTime
        || (this.#now() - this.#anchorMs) / 1000 > this.#loopDuration / 2)) {
        // A background tab may miss several complete music loops between ticks.
        const expected = this.#anchorSeconds + (this.#now() - this.#anchorMs) / 1000;
        const wraps = Math.max(0, Math.round((expected - this.#offset - time) / this.#loopDuration));
        this.#offset += wraps * this.#loopDuration;
      }
      this.#lastMediaTime = time;
      seconds = this.#offset + time;
      this.#anchorSeconds = seconds;
      this.#anchorMs = this.#now();
    } else {
      if (this.#ready) {
        this.#ready = false;
        if (!media?.ended) {
          this.#anchorSeconds = this.#lastSeconds;
          this.#anchorMs = this.#now();
        }
      }
      seconds = this.#anchorSeconds + (this.#now() - this.#anchorMs) / 1000;
    }
    this.#lastSeconds = Math.max(this.#lastSeconds, seconds);
    return this.#lastSeconds;
  }

  stop() {
    this.#generation++;
    for (const { element, failed, clearPending } of this.#tracks) {
      clearPending();
      element.removeEventListener('error', failed);
      element.pause();
    }
    this.#tracks = [];
    this.#master = null;
    this.#ready = false;
    this.#starting = false;
  }
}

/** Serialize requests and keep only the newest desired frame while a request is open. */
export class PreviewFrameQueue {
  #load;
  #display;
  #error;
  #desired = null;
  #active = null;
  #epoch = 0;
  #attempt = null;
  #displayed = null;
  #invalidated = false;
  #pictureState;
  #settle = null;

  /** @param {{ load: (frame: number, signal: AbortSignal) => Promise<unknown>, display: (image: any, frame: number, valid: () => boolean) => void | boolean | Promise<void | boolean>, onError?: () => void, onPictureState?: (state: { desired: number | null, displayed: number | null, updating: boolean }) => void }} options */
  constructor({ load, display, onError = () => {}, onPictureState = () => {} }) {
    this.#load = load;
    this.#display = display;
    this.#error = onError;
    this.#pictureState = onPictureState;
  }

  #notify() {
    this.#pictureState({
      desired: this.#desired,
      displayed: this.#displayed,
      updating: this.#desired !== null && (this.#invalidated || this.#desired !== this.#displayed),
    });
  }

  /** Playback may display a completed frame while the next desired frame advances. */
  request(frame) {
    if (this.#desired !== frame) {
      this.#settle?.(false);
      this.#settle = null;
    }
    this.#desired = frame;
    this.#notify();
    this.#pump();
  }

  /** An exact seek or pause invalidates any older response. */
  seek(frame, force = false) {
    this.#settle?.(false);
    this.#settle = null;
    this.#epoch++;
    this.#active?.abort();
    this.#active = null;
    this.#desired = frame;
    this.#attempt = null;
    if (force) this.#invalidated = true;
    this.#notify();
    if (!this.#invalidated && this.#displayed === frame) return Promise.resolve(true);
    const done = new Promise((resolve) => { this.#settle = resolve; });
    this.#pump();
    return done;
  }

  /** A saved edit can change the picture without changing its time. */
  invalidate() {
    this.#settle?.(false);
    this.#settle = null;
    this.#epoch++;
    this.#active?.abort();
    this.#active = null;
    this.#attempt = null;
    this.#invalidated = true;
    this.#notify();
  }

  /** Discard the previous project's image and any pending result. */
  clear() {
    this.#settle?.(false);
    this.#settle = null;
    this.#epoch++;
    this.#active?.abort();
    this.#active = null;
    this.#desired = null;
    this.#displayed = null;
    this.#invalidated = false;
    this.#attempt = null;
    this.#notify();
  }

  #pump() {
    const frame = this.#desired;
    if (this.#active || frame === null || (!this.#invalidated && frame === this.#displayed) || frame === this.#attempt) return;
    const epoch = this.#epoch;
    const controller = new AbortController();
    this.#active = controller;
    this.#attempt = frame;
    const valid = () => epoch === this.#epoch;
    Promise.resolve().then(() => valid() ? this.#load(frame, controller.signal) : null).then(async (image) => {
      if (epoch !== this.#epoch) return;
      if (image === null) return;
      const displayed = await this.#display(image, frame, valid);
      if (!valid() || displayed === false) return;
      this.#displayed = frame;
      this.#invalidated = false;
      this.#notify();
      if (this.#desired === frame) { this.#settle?.(true); this.#settle = null; }
    }).catch(() => {
      if (epoch !== this.#epoch) return;
      if (this.#desired === frame) { this.#settle?.(false); this.#settle = null; this.#error(); }
    }).finally(() => {
      if (this.#active === controller) this.#active = null;
      this.#pump();
    });
  }
}

/** Space belongs to the focused control while it has focus. */
export function isPlaybackShortcut(event) {
  if (event.code !== 'Space' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const target = event.target;
  return !target?.closest?.('input, textarea, select, button, summary, a[href], [role="button"], [role="checkbox"], [role="switch"], [role="slider"], [contenteditable]:not([contenteditable="false"]), dialog, [role="dialog"]');
}

export class PreviewPlayback {
  #clock;
  #schedule;
  #cancel;
  #onFrame;
  #handle = null;
  #duration = 0;

  /** @param {{ clock: PreviewAudioClock, schedule: (callback: () => void) => number,
   * cancel: (handle: number) => void, onFrame: (frame: number, playing: boolean) => void }} options */
  constructor({ clock, schedule, cancel, onFrame }) {
    this.#clock = clock;
    this.#schedule = schedule;
    this.#cancel = cancel;
    this.#onFrame = onFrame;
  }

  get playing() { return this.#handle !== null; }

  /** @param {number} frame @param {number} duration @param {PreviewTracks} tracks */
  play(frame, duration, tracks) {
    if (this.playing || duration < 1) return;
    this.#duration = duration;
    const start = frame >= duration - 1 ? 0 : Math.max(0, frame);
    this.#clock.start(start / FPS, tracks);
    this.#handle = this.#schedule(() => this.#tick());
    this.#onFrame(start, true);
  }

  #tick() {
    if (!this.playing) return;
    const seconds = this.#clock.read();
    if (seconds >= this.#duration / FPS) {
      this.#finish(this.#duration - 1);
      return;
    }
    this.#handle = this.#schedule(() => this.#tick());
    this.#onFrame(Math.min(this.#duration - 1, Math.floor(seconds * FPS)), true);
  }

  pause() {
    if (!this.playing) return;
    this.#finish(Math.min(this.#duration - 1, Math.floor(this.#clock.read() * FPS)));
  }

  #finish(frame) {
    if (this.#handle !== null) this.#cancel(this.#handle);
    this.#handle = null;
    this.#clock.stop();
    this.#onFrame(frame, false);
  }
}
