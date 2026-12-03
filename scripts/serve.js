#!/usr/bin/env node
// @ts-check
// Local studio page: open, preview and export pilot projects (decision 0013).
import { createStudioServer } from '../src/studio/http.js';
import { DEFAULT_PORT, DEFAULT_PROJECTS_DIR } from '../src/studio/config.js';
import { TICKS_PER_SECOND } from '../src/scene/timeline.js';

// History age is integer ticks supplied here. src/studio/history.js does not read the clock.
const studio = createStudioServer({
  nowTicks() {
    return Math.trunc(Date.now() / 1000) * TICKS_PER_SECOND;
  },
});

try {
  const { host, port } = await studio.listen();
  console.log(`Animation Studio listening on http://${host}:${port}`);
  console.log(`Projects folder: ${studio.config.projectsDir}`);
  console.log(`Defaults: PORT=${DEFAULT_PORT}, STUDIO_PROJECTS_DIR=${DEFAULT_PROJECTS_DIR}`);
  console.log('Bind: 127.0.0.1 only (not reachable from other machines).');
} catch (error) {
  const err = /** @type {Error & { code?: string }} */ (error);
  if (err.code === 'EADDRINUSE') {
    console.error(err.message);
    process.exit(1);
  }
  console.error(err.message);
  process.exit(1);
}
