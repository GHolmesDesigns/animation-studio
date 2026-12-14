// Project soundtrack uploads and edits (decision 0103).
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROJECT_LIMITS } from '../project/project-schema.js';
import { readWavHeader } from '../scene/wav.js';
import { resolveBinary, runBinary } from '../project/export-ffmpeg.js';
import { applyStudioProjectEdit, clearStudioProjectCache, openStudioProject } from './projects.js';
import { studioError } from './paths.js';

/** @param {string} projectsDir @param {string} projectId @param {string} source */
export function importStudioMusic(projectsDir, projectId, source, options = {}) {
  const opened = openStudioProject(projectsDir, projectId);
  if (!opened.ok) return opened;
  const result = applyStudioProjectEdit(projectsDir, projectId, (session) => {
    const imported = session.importMusic(source);
    return imported.ok ? { ok: true } : { ok: false, errors: imported.errors };
  }, { label: 'Add music track', nowTicks: options.nowTicks });
  if (!result.ok) return result;
  clearStudioProjectCache();
  const latest = openStudioProject(projectsDir, projectId);
  if (!latest.ok || latest.project.music === null) return { ok: false, errors: [studioError('music.missing', '/music', 'The music track did not save.')] };
  return { ok: true, summary: latest.summary, music: { ...latest.project.music } };
}

/** @param {string} projectsDir @param {string} projectId @param {number} gainDb @param {{ nowTicks?: number }} [options] */
export function setStudioMusicGain(projectsDir, projectId, gainDb, options = {}) {
  const result = applyStudioProjectEdit(projectsDir, projectId, (session) => session.setMusicGain(gainDb), {
    label: 'Change music level', nowTicks: options.nowTicks,
  });
  if (result.ok) clearStudioProjectCache();
  return result;
}

/** @param {string} projectsDir @param {string} projectId @param {{ nowTicks?: number }} [options] */
export function removeStudioMusic(projectsDir, projectId, options = {}) {
  const result = applyStudioProjectEdit(projectsDir, projectId, (session) => session.removeMusic(), {
    label: 'Remove music track', nowTicks: options.nowTicks,
  });
  if (result.ok) clearStudioProjectCache();
  return result;
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {any} ctx */
export async function postStudioMusic(req, res, ctx) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-music-'));
  const upload = join(dir, 'upload');
  const converted = join(dir, 'converted.wav');
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      const bytes = Buffer.from(chunk);
      length += bytes.length;
      if (length > ctx.uploadBytes) {
        ctx.sendErrors(res, 400, [studioError('limit.exceeded', '/music', `Music upload is larger than ${ctx.uploadBytes} bytes.`)]);
        return;
      }
      chunks.push(bytes);
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.length === 0) { ctx.sendErrors(res, 400, [studioError('music.unsupported', '/music', 'Choose an MP3 or WAV file.')]); return; }
    writeFileSync(upload, bytes);
    let wavPath = upload;
    const wav = readWavHeader(bytes);
    if (!wav.ok) {
      const ffprobe = resolveBinary('ffprobe');
      const ffmpeg = resolveBinary('ffmpeg');
      if (!ffprobe || !ffmpeg) { ctx.sendErrors(res, 400, [studioError('music.ffmpeg-missing', '/music', 'FFmpeg and ffprobe are required to import MP3 music.')]); return; }
      const probed = await runBinary(ffprobe, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration', '-of', 'json', upload], { timeoutMs: 10_000 });
      let metadata;
      try { metadata = probed.ok ? JSON.parse(probed.stdout.toString('utf8')) : null; } catch { metadata = null; }
      const stream = metadata?.streams?.[0];
      const duration = Number(metadata?.format?.duration);
      const sampleRate = Number(stream?.sample_rate);
      const channels = Number(stream?.channels);
      if (stream?.codec_name !== 'mp3' || !Number.isFinite(duration) || duration <= 0
        || !Number.isInteger(sampleRate) || sampleRate < 8_000 || sampleRate > 192_000
        || !Number.isInteger(channels) || channels < 1 || channels > 2) {
        ctx.sendErrors(res, 400, [studioError('music.unsupported', '/music', 'The upload is not a readable MP3 or PCM WAV file.')]); return;
      }
      if (Math.ceil(duration * 44_100 * 2 * 2) + 44 > ctx.uploadBytes) {
        ctx.sendErrors(res, 400, [studioError('limit.exceeded', '/music', `The converted WAV would be larger than ${ctx.uploadBytes} bytes.`)]); return;
      }
      const convertedResult = await runBinary(ffmpeg, ['-nostdin', '-v', 'error', '-i', upload, '-map', '0:a:0', '-vn', '-sn', '-dn', '-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2', '-f', 'wav', '-fs', String(ctx.uploadBytes), converted], { timeoutMs: 120_000 });
      if (!convertedResult.ok || !existsSync(converted) || !statSync(converted).isFile() || statSync(converted).size > ctx.uploadBytes || !readWavHeader(readFileSync(converted)).ok) {
        ctx.sendErrors(res, 400, [studioError('music.conversion-failed', '/music', 'Could not convert the MP3 to a bounded PCM WAV file.')]); return;
      }
      wavPath = converted;
    }
    const filename = req.headers['x-file-name'];
    const safeName = typeof filename === 'string' ? filename.replace(/[^A-Za-z0-9_.-]+/g, '-').slice(0, 100) : 'music.wav';
    const stem = safeName.replace(/\.(?:mp3|wav)$/i, '') || 'music';
    const staged = join(dir, `${stem}.wav`);
    writeFileSync(staged, readFileSync(wavPath));
    const imported = importStudioMusic(ctx.projectsDir, ctx.projectId, staged, { nowTicks: ctx.nowTicks });
    if (!imported.ok) { ctx.sendErrors(res, 400, imported.errors); return; }
    ctx.sendJson(res, 200, { ok: true, project: imported.summary, music: imported.music });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
