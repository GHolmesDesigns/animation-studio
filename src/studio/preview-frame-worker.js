// @ts-check
import { parentPort } from 'node:worker_threads';
import { encodeStudioPreviewFrame, renderStudioPreviewFrame } from './preview.js';
import { scaleNearest } from '../project/export-compose.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { normalizeLayerTransform, transformedLayerBounds } from '../scene/layer-transform.js';

if (parentPort === null) throw new Error('Preview rendering worker needs a parent port.');

parentPort.on('message', (request) => {
  try {
    const hand = { resolve: () => request.hand };
    let encoded;
    if (request.layerId !== undefined) {
      // Inspect a single layer through the same renderer without changing the project.
      const project = { ...request.project, scenes: request.project.scenes.map((entry) => {
        if (entry.scene.id !== request.sceneId) return entry;
        const hidden = entry.scene.layers.filter((layer) => layer.id !== request.layerId).map((layer) => layer.id);
        return { ...entry, timeline: { ...entry.timeline, composeHidden: hidden, appears: [] } };
      }) };
      const frame = renderStudioPreviewFrame(project, request.frame, { omitPen: true, sceneId: request.sceneId });
      if (!frame.ok) encoded = frame;
      else {
        const scene = project.scenes.find((entry) => entry.scene.id === request.sceneId)?.scene;
        const layer = scene?.layers.find((entry) => entry.id === request.layerId);
        if (!scene || !layer) throw Error('Layer not found.');
        const bounds = transformedLayerBounds(layer.bounds, normalizeLayerTransform(layer.transform));
        const left = Math.max(0, Math.min(frame.width - 1, Math.floor(bounds.x * frame.width / scene.canvas.width)));
        const top = Math.max(0, Math.min(frame.height - 1, Math.floor(bounds.y * frame.height / scene.canvas.height)));
        const right = Math.max(left + 1, Math.min(frame.width, Math.ceil((bounds.x + bounds.width) * frame.width / scene.canvas.width)));
        const bottom = Math.max(top + 1, Math.min(frame.height, Math.ceil((bounds.y + bounds.height) * frame.height / scene.canvas.height)));
        const cropWidth = right - left, cropHeight = bottom - top;
        const crop = new Uint8Array(cropWidth * cropHeight * 4);
        for (let y = 0; y < cropHeight; y++) {
          const start = ((top + y) * frame.width + left) * 4;
          crop.set(frame.data.subarray(start, start + cropWidth * 4), y * cropWidth * 4);
        }
        const scale = Math.min(1, 144 / cropWidth, 96 / cropHeight);
        const width = Math.max(1, Math.round(cropWidth * scale));
        const height = Math.max(1, Math.round(cropHeight * scale));
        const pixels = scaleNearest(crop, cropWidth, cropHeight, width, height);
        encoded = { ok: true, body: encodePng(pixels, width, height) };
      }
    } else {
      encoded = encodeStudioPreviewFrame(request.project, request.frame, 'png', { hand, omitPen: request.omitPen === true, sceneId: request.sceneId });
    }
    if (!encoded.ok) {
      parentPort.postMessage({ id: request.id, ok: false, errors: encoded.errors });
      return;
    }
    const body = Uint8Array.from(encoded.body);
    parentPort.postMessage({ id: request.id, ok: true, body }, [body.buffer]);
  } catch (error) {
    parentPort.postMessage({
      id: request.id,
      ok: false,
      errors: [{ code: 'preview.failed', path: '/frame', message: error instanceof Error ? error.message : String(error) }],
    });
  }
});
