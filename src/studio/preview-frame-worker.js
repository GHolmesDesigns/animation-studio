// @ts-check
import { parentPort } from 'node:worker_threads';
import { encodeStudioPreviewFrame } from './preview.js';

if (parentPort === null) throw new Error('Preview rendering worker needs a parent port.');

parentPort.on('message', (request) => {
  try {
    const hand = { resolve: () => request.hand };
    const encoded = encodeStudioPreviewFrame(request.project, request.frame, 'png', { hand, omitPen: request.omitPen === true });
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
