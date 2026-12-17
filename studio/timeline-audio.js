// @ts-check
// Voice words and saved-audio envelopes share the timeline's project clock.
import { formatMoment, TICKS_PER_SECOND } from './time.js';
import { isSpokenNarrationWord } from './object-timing.js';

/** @typedef {{ index: number, text: string, startTicks: number, endTicks?: number }} Word */
/** @typedef {{ text: string, ticks: number, index: number | null, x: number, width: number }} WordLabel */
/** @typedef {{ durationTicks: number, peaks: number[] }} Waveform */
/** @typedef {'voice' | 'music'} AudioTrack */

/** Keep labels at their spoken starts and omit those that cannot fit.
 * @param {Word[]} words @param {Array<{ cueTicks: number, phrase: string | null }>} scenes
 * @param {'whole' | 'scene' | 'custom'} mode @param {number} scale @param {number} width
 * @param {(text: string) => number} measure @returns {WordLabel[]} */
export function layoutVoiceWords(words, scenes, mode, scale, width, measure) {
  if (!Number.isFinite(scale) || scale <= 0 || width <= 0) return [];
  const spoken = words.filter((word) => isSpokenNarrationWord(word.text));
  const labels = mode === 'whole'
    ? scenes.flatMap((scene) => {
      const near = spoken.find((word) => Math.abs(word.startTicks - scene.cueTicks) <= 60);
      const first = near ?? spoken.find((word) => word.startTicks >= scene.cueTicks);
      const at = first ? spoken.indexOf(first) : -1;
      const text = scene.phrase?.trim() || (first ? spoken.slice(at, at + 3).map((word) => word.text).join(' ') : '');
      return text ? [{ text, ticks: first?.startTicks ?? scene.cueTicks, index: first?.index ?? null }] : [];
    })
    : spoken.map((word) => ({ text: word.text, ticks: word.startTicks, index: word.index }));
  /** @type {WordLabel[]} */
  const result = [];
  let right = -4;
  for (const label of labels) {
    const x = label.ticks / TICKS_PER_SECOND * scale;
    const labelWidth = Math.ceil(measure(label.text)) + 13;
    if (x < right + 4 || x + labelWidth > width) continue;
    result.push({ ...label, x, width: labelWidth });
    right = x + labelWidth;
  }
  return result;
}

/** Find saved scene starts strictly inside spoken words without changing the project.
 * @param {Word[]} words @param {Array<{ id: string, name: string, cueTicks: number }>} scenes */
export function sceneWordOverlaps(words, scenes) {
  return scenes.flatMap((scene) => {
    const word = words.find((entry) => isSpokenNarrationWord(entry.text)
      && typeof entry.endTicks === 'number' && entry.startTicks < scene.cueTicks && scene.cueTicks < entry.endTicks);
    return word ? [{ sceneId: scene.id, sceneName: scene.name, ticks: scene.cueTicks, word: word.text }] : [];
  });
}

/** Draw at most one peak per pixel. @param {number[]} peaks @param {number} durationTicks
 * @param {number} scale @param {number} width @param {number} height */
export function waveformPath(peaks, durationTicks, scale, width, height) {
  if (!peaks.length || durationTicks <= 0 || scale <= 0 || width <= 0) return '';
  const columns = new Map();
  for (let i = 0; i < peaks.length; i += 1) {
    const x = Math.floor(i / peaks.length * durationTicks / TICKS_PER_SECOND * scale);
    if (x >= width) break;
    columns.set(x, Math.max(columns.get(x) ?? 0, peaks[i]));
  }
  const center = height / 2;
  return [...columns].map(([x, peak]) => {
    const amplitude = Math.max(0.5, Math.min(center - 1, peak / 32768 * (center - 1)));
    return 'M' + x + ' ' + (center - amplitude).toFixed(1) + 'v' + (amplitude * 2).toFixed(1);
  }).join('');
}

/** The mix repeats the source from zero and fades at the video end.
 * @param {number} sourceTicks @param {number} videoTicks @param {number} fadeOutTicks */
export function musicTrackTiming(sourceTicks, videoTicks, fadeOutTicks) {
  const fade = Math.max(0, Math.min(videoTicks, fadeOutTicks));
  return {
    repeats: sourceTicks > 0 ? Math.ceil(videoTicks / sourceTicks) : 0,
    fadeStartTicks: videoTicks - fade,
    fadeTicks: fade,
  };
}

/** Fetch by project and verify the response still describes the requested audio.
 * @param {(path: string) => Promise<Response>} fetchImpl */
export function createWaveformLoader(fetchImpl) {
  /** @type {Map<string, Promise<Waveform>>} */
  const cache = new Map();
  /** @param {string} projectId @param {AudioTrack} track @param {string} sha256 */
  function load(projectId, track, sha256) {
    const key = projectId + ':' + track + ':' + sha256;
    const hit = cache.get(key);
    if (hit) return hit;
    const request = fetchImpl('/api/projects/' + encodeURIComponent(projectId) + '/audio-waveform/' + track)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || body?.ok !== true || body.sha256 !== sha256
          || !Number.isInteger(body.durationTicks) || body.durationTicks <= 0
          || !Array.isArray(body.peaks) || !body.peaks.length || body.peaks.length > 4096
          || !body.peaks.every((n) => Number.isInteger(n) && n >= 0 && n <= 32768)) {
          throw Error('The waveform could not be loaded.');
        }
        return { durationTicks: body.durationTicks, peaks: body.peaks };
      });
    if (cache.size >= 16) cache.delete(/** @type {string} */ (cache.keys().next().value));
    cache.set(key, request);
    void request.catch(() => { if (cache.get(key) === request) cache.delete(key); });
    return request;
  }
  return { load };
}

const SVG = 'http://www.w3.org/2000/svg';
let svgId = 0;
/** @param {Document} doc @param {Waveform} waveform @param {number} scale @param {number} width
 * @param {number} videoTicks @param {{ loop?: boolean, fadeOutTicks?: number }} clip */
function drawWaveform(doc, waveform, scale, width, videoTicks, clip) {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'timeline-waveform');
  svg.setAttribute('viewBox', '0 0 ' + width + ' 28');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', '28');
  svg.setAttribute('aria-hidden', 'true');
  const trackWidth = waveform.durationTicks / TICKS_PER_SECOND * scale;
  const path = doc.createElementNS(SVG, 'path');
  path.setAttribute('d', waveformPath(waveform.peaks, waveform.durationTicks, scale, Math.min(width, trackWidth), 28));
  path.setAttribute('class', 'timeline-waveform-path');
  if (clip.loop && trackWidth > 0) {
    const defs = doc.createElementNS(SVG, 'defs');
    const pattern = doc.createElementNS(SVG, 'pattern');
    const id = 'audio-repeat-' + ++svgId;
    pattern.setAttribute('id', id);
    pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    pattern.setAttribute('width', String(trackWidth));
    pattern.setAttribute('height', '28');
    pattern.append(path);
    const edge = doc.createElementNS(SVG, 'path');
    edge.setAttribute('d', 'M0 0v28');
    edge.setAttribute('class', 'timeline-repeat-edge');
    pattern.append(edge);
    defs.append(pattern);
    svg.append(defs);
    const fill = doc.createElementNS(SVG, 'rect');
    fill.setAttribute('width', String(width)); fill.setAttribute('height', '28');
    fill.setAttribute('fill', 'url(#' + id + ')');
    svg.append(fill);
    const timing = musicTrackTiming(waveform.durationTicks, videoTicks, clip.fadeOutTicks ?? 0);
    const fade = timing.fadeTicks / TICKS_PER_SECOND * scale;
    if (fade > 0) {
      const gradient = doc.createElementNS(SVG, 'linearGradient');
      const fadeId = 'audio-fade-' + ++svgId;
      gradient.setAttribute('id', fadeId);
      for (const [offset, opacity] of [['0%', '0'], ['100%', '1']]) {
        const stop = doc.createElementNS(SVG, 'stop');
        stop.setAttribute('offset', offset); stop.setAttribute('stop-color', 'var(--canvas)');
        stop.setAttribute('stop-opacity', opacity); gradient.append(stop);
      }
      defs.append(gradient);
      const overlay = doc.createElementNS(SVG, 'rect');
      overlay.setAttribute('x', String(Math.max(0, width - fade)));
      overlay.setAttribute('width', String(fade)); overlay.setAttribute('height', '28');
      overlay.setAttribute('fill', 'url(#' + fadeId + ')'); svg.append(overlay);
    }
  } else svg.append(path);
  return svg;
}

/** @typedef {{ projectId: string | null, loader: ReturnType<typeof createWaveformLoader>,
 * voiceControls: HTMLElement | null, voiceStatus: HTMLElement | null, voiceProgress: HTMLElement | null,
 * musicControls: HTMLElement | null, musicStatus: HTMLElement | null,
 * onAddVoice: () => void, onAddMusic: () => void, onLoadWords: () => void, onSelectWord?: (index: number) => void, open: { voice: boolean, music: boolean } }} AudioRows */

/** @param {Document} doc @param {HTMLElement} track @param {AudioTrack} kind
 * @param {{ audio: AudioRows, view: import('./scene-timing.js').SceneTimingView, scale: number,
 * width: number, mode: 'whole' | 'scene' | 'custom', selectedWord: number | null,
 * onSeek: (frame: number) => void }} options */
export function renderAudioTrack(doc, track, kind, options) {
  const { audio, view, scale, width, mode, selectedWord, onSeek } = options;
  const ref = kind === 'voice' ? view.narration : view.music;
  const present = ref?.status === 'present';
  const visual = doc.createElement('div');
  visual.className = 'timeline-audio-visual';
  track.append(visual);
  if (!present) {
    const add = doc.createElement('button');
    add.type = 'button'; add.className = 'control timeline-audio-add';
    add.textContent = kind === 'voice' ? 'Add narration' : 'Add music';
    add.addEventListener('click', kind === 'voice' ? audio.onAddVoice : audio.onAddMusic);
    visual.append(add);
  } else {
    const wave = doc.createElement('div');
    wave.className = 'timeline-audio-wave';
    wave.textContent = 'Loading waveform…';
    visual.append(wave);
    const clip = view.mixPlan?.clips?.find((item) => item.track === kind) ?? {};
    if (audio.projectId && typeof ref.sha256 === 'string') {
      void audio.loader.load(audio.projectId, kind, ref.sha256).then((waveform) => {
        wave.replaceChildren(drawWaveform(doc, waveform, scale, width, view.durationTicks, clip));
      }, () => {
        wave.textContent = 'Waveform unavailable.';
        const retry = doc.createElement('button');
        retry.type = 'button'; retry.className = 'control'; retry.textContent = 'Retry';
        retry.addEventListener('click', () => {
          void audio.loader.load(/** @type {string} */ (audio.projectId), kind, ref.sha256).then(
            (waveform) => wave.replaceChildren(drawWaveform(doc, waveform, scale, width, view.durationTicks, clip)),
            () => { wave.textContent = 'Waveform unavailable.'; },
          );
        });
        wave.append(retry);
      });
    }
    if (kind === 'voice') {
      const words = Array.isArray(ref.words) ? ref.words : [];
      if (!words.length) {
        const note = doc.createElement('span');
        note.className = 'timeline-audio-note'; note.textContent = 'No narration words yet.';
        visual.append(note);
        const load = doc.createElement('button');
        load.type = 'button'; load.className = 'control timeline-words-load'; load.textContent = 'Load words file';
        load.addEventListener('click', audio.onLoadWords);
        visual.append(load);
      } else {
        const canvas = doc.createElement('canvas');
        const context = canvas.getContext('2d');
        if (context) context.font = '700 12px Arial';
        const labels = layoutVoiceWords(words, view.scenes, mode, scale, width,
          (text) => context?.measureText(text).width ?? text.length * 7);
        for (const label of labels) {
          const button = doc.createElement('button');
          button.type = 'button'; button.className = 'timeline-voice-word';
          button.style.left = label.x + 'px'; button.style.width = label.width + 'px';
          button.textContent = label.text;
          button.setAttribute('aria-label', label.text + ', ' + formatMoment(label.ticks));
          if (label.index !== null && label.index === selectedWord) {
            button.className += ' timeline-voice-linked'; button.setAttribute('aria-current', 'true');
          }
          button.addEventListener('click', () => {
            onSeek(Math.round(label.ticks / (TICKS_PER_SECOND / 30)));
            if (label.index !== null) audio.onSelectWord?.(label.index);
          });
          visual.append(button);
        }
      }
      for (const overlap of sceneWordOverlaps(words, view.scenes)) {
        const x = overlap.ticks / TICKS_PER_SECOND * scale;
        if (x < 0 || x >= width) continue;
        const mark = doc.createElement('span');
        mark.className = 'timeline-voice-scene-overlap';
        mark.style.left = x + 'px';
        const label = overlap.sceneName + ' starts inside “' + overlap.word + '” at ' + formatMoment(overlap.ticks) + '.';
        mark.setAttribute('role', 'img');
        mark.setAttribute('aria-label', label);
        mark.title = label;
        visual.append(mark);
      }
      if (ref.durationTicks > view.durationTicks) {
        const end = doc.createElement('span');
        end.className = 'timeline-video-end'; end.textContent = 'Video ends';
        end.style.right = '0'; end.title = 'Narration continues past the video.';
        visual.append(end);
      }
    } else {
      const note = doc.createElement('span');
      note.className = 'timeline-audio-note';
      note.textContent = (typeof ref.file === 'string' ? ref.file.split('/').pop() : 'Music')
        + ' · Repeats · Fades out at the end';
      visual.append(note);
    }
  }
  const details = doc.createElement('details');
  details.className = 'timeline-audio-tools';
  details.open = audio.open[kind];
  const summary = doc.createElement('summary');
  summary.textContent = kind === 'voice' ? 'Narration controls' : 'Music controls';
  details.append(summary);
  details.addEventListener('toggle', () => { audio.open[kind] = details.open; });
  const nodes = kind === 'voice'
    ? [audio.voiceControls, audio.voiceStatus, audio.voiceProgress]
    : [audio.musicControls, audio.musicStatus];
  for (const node of nodes) if (node) details.append(node);
  track.append(details);
}
