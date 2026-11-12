import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProposalSession, analyzeLineArt, proposePaths } from './index.js';
import { orderProposedPaths, penTravelOf } from './line-art.js';
import { decodePng } from './png-decode.js';
import { checkAnalysis } from './propose-paths.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const FIXTURE = join(repo, 'fixtures', 'flattened-line-art', 'source.png');

// Geometry of the fixture as the tracer found it, before this card's draw-order
// pass. A later order may reverse an open path or rotate a closed one, and must
// not move a point.
const TRACED = Object.freeze({
  pth_001: [[60.5, 40.5], [180.5, 40.5], [180.5, 104.5], [179.5, 104.5], [179.5, 105.5], [60.5, 105.5], [60.5, 40.5]],
  pth_002: [[260.5, 112.5], [260.5, 100.5], [200.5, 100.5], [200.5, 138.5], [225.5, 138.5]],
  pth_003: [[45.5, 112.5], [195.5, 112.5], [195.5, 123.5], [194.5, 123.5], [194.5, 124.5], [45.5, 124.5], [45.5, 112.5]],
  pth_004: [[260.5, 112.5], [260.5, 137.5], [259.5, 137.5], [259.5, 138.5], [225.5, 138.5]],
  pth_005: [[260.5, 112.5], [285.5, 112.5], [285.5, 147.5], [284.5, 147.5], [284.5, 148.5], [225.5, 148.5], [225.5, 138.5]],
  pth_006: [[1.5, 160.5], [317.5, 160.5]],
});

/** @param {Array<[number, number]>} actual @param {ReadonlyArray<ReadonlyArray<number>>} traced @param {boolean} closed */
function sameGeometry(actual, traced, closed) {
  const asText = (pts) => JSON.stringify(pts);
  if (!closed) {
    return asText(actual) === asText(traced) || asText(actual) === asText([...traced].reverse());
  }
  const ring = traced.slice(0, -1);
  const directions = [ring, [...ring].reverse()];
  for (const dir of directions) {
    for (let i = 0; i < dir.length; i += 1) {
      const rot = [...dir.slice(i), ...dir.slice(0, i)];
      if (asText(actual) === asText([...rot, rot[0]])) return true;
    }
  }
  return false;
}

/** Positive when a closed ring runs clockwise on the page. @param {Array<[number, number]>} points */
function clockwiseArea(points) {
  const ring = points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1] ? points.slice(0, -1) : points;
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const j = (i + 1) % ring.length;
    sum += ring[i][0] * ring[j][1] - ring[j][0] * ring[i][1];
  }
  return sum;
}

/** @param {number} width @param {number} height @param {(line: (x0: number, y0: number, x1: number, y1: number) => void) => void} draw */
function inkSheet(width, height, draw) {
  const data = new Uint8Array(width * height * 4);
  const ink = (x, y) => {
    if (x >= 0 && y >= 0 && x < width && y < height) data.set([20, 20, 20, 255], (y * width + x) * 4);
  };
  const line = (x0, y0, x1, y1) => {
    for (let y = Math.min(y0, y1) - 1; y <= Math.max(y0, y1) + 1; y += 1) {
      for (let x = Math.min(x0, x1) - 1; x <= Math.max(x0, x1) + 1; x += 1) ink(x, y);
    }
  };
  draw(line);
  return { width, height, channels: 4, data };
}

const fixtureArt = () => analyzeLineArt(decodePng(readFileSync(FIXTURE)));

test('on the flattened fixture each shape is finished before the next, and nothing else about the paths changes', () => {
  const result = fixtureArt();
  assert.equal(result.ok, true);
  // Screen, the two cards (one shape: they meet), the laptop base, then the desk.
  assert.deepEqual(result.paths.map((p) => p.id), ['pth_001', 'pth_002', 'pth_004', 'pth_005', 'pth_003', 'pth_006']);
  const cardIds = ['pth_002', 'pth_004', 'pth_005'];
  const cardAt = cardIds.map((id) => result.paths.findIndex((p) => p.id === id)).sort((a, b) => a - b);
  assert.deepEqual(cardAt, [cardAt[0], cardAt[0] + 1, cardAt[0] + 2], 'the card strokes stay together');

  // pth_004 was traced from the upper junction down to the lower one. The pen
  // is already at the lower junction, so the path is reversed to start there.
  const reversed = result.paths.find((p) => p.id === 'pth_004');
  assert.deepEqual(reversed.points[0], [225.5, 138.5]);
  assert.deepEqual(reversed.points.at(-1), [260.5, 112.5]);

  for (const path of result.paths) {
    assert.equal(sameGeometry(path.points, TRACED[path.id], path.closed), true, `${path.id} geometry`);
  }
  assert.deepEqual(result.regions.map((r) => ({
    id: r.id, reason: r.reason, point: r.point, branches: r.branches, pathIds: r.pathIds,
  })), [
    { id: 'rev_001', reason: 't-junction', point: [260.5, 112.5], branches: 3, pathIds: ['pth_002', 'pth_004', 'pth_005'] },
    { id: 'rev_002', reason: 't-junction', point: [225.5, 138.5], branches: 3, pathIds: ['pth_002', 'pth_004', 'pth_005'] },
  ]);
  assert.deepEqual(
    result.paths.filter((p) => p.regionIds.length > 0).map((p) => p.id).sort(),
    ['pth_002', 'pth_004', 'pth_005'],
  );
  assert.equal(result.stats.penTravel, penTravelOf(result.paths));
  assert.ok(result.stats.penTravel < result.tracePenTravel, `pen travel ${result.stats.penTravel} should be under the trace order ${result.tracePenTravel}`);
});

test('groups on a grid come out top to bottom, then left to right', () => {
  const bitmap = inkSheet(220, 120, (line) => {
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const x = 8 + col * 70;
        const y = 8 + row * 62;
        line(x, y, x + 28, y);
        line(x + 28, y, x + 28, y + 18);
        line(x + 28, y + 18, x, y + 18);
        line(x, y + 18, x, y);
      }
    }
  });
  const result = analyzeLineArt(bitmap);
  assert.equal(result.ok, true);
  assert.equal(result.paths.length, 6, 'each box is its own closed path');
  const center = (path) => {
    const xs = path.points.map((p) => p[0]);
    const ys = path.points.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys)];
  };
  const tops = result.paths.map(center);
  const rows = [tops.slice(0, 3), tops.slice(3)];
  for (const row of rows) {
    assert.ok(row.every((p) => Math.abs(p[1] - row[0][1]) < 2), `a row shares a top: ${row}`);
    assert.deepEqual(row.map((p) => p[0]), [...row.map((p) => p[0])].sort((a, b) => a - b), 'left to right inside the row');
  }
  assert.ok(rows[0][0][1] < rows[1][0][1], 'the upper row is drawn before the lower row');
  assert.ok(result.paths.every((p) => p.closed && clockwiseArea(p.points) > 0));
});

test('the next stroke starts at the end nearer the pen, and that reverses a path traced the other way', () => {
  const result = orderProposedPaths([
    { id: 'pth_001', closed: false, clusterIds: [1], points: [[0, 0], [10, 0]] },
    { id: 'pth_002', closed: false, clusterIds: [1], points: [[30, 0], [14, 0]] },
  ]);
  assert.deepEqual(result.paths.map((p) => p.id), ['pth_001', 'pth_002']);
  assert.deepEqual(result.paths[0].points, [[0, 0], [10, 0]]);
  assert.deepEqual(result.paths[1].points, [[14, 0], [30, 0]], 'the far end was nearer, so the path is reversed');
  assert.equal(result.penTravel, 4);
});

test('an equal hop is broken by the end coordinates, and then by the path id', () => {
  const byCoordinate = orderProposedPaths([
    { id: 'pth_001', closed: false, clusterIds: [1], points: [[0, 0], [0, 10]] },
    { id: 'pth_009', closed: false, clusterIds: [1], points: [[10, 10], [30, 10]] },
    { id: 'pth_002', closed: false, clusterIds: [1], points: [[0, 20], [0, 40]] },
  ]);
  // Both candidates sit 10 px from the pen. The higher end (smaller y) wins over the smaller id.
  assert.deepEqual(byCoordinate.paths.map((p) => p.id), ['pth_001', 'pth_009', 'pth_002']);

  const byId = orderProposedPaths([
    { id: 'pth_001', closed: false, clusterIds: [1], points: [[0, 0], [0, 10]] },
    { id: 'pth_003', closed: false, clusterIds: [1], points: [[10, 10], [30, 10]] },
    { id: 'pth_002', closed: false, clusterIds: [1], points: [[10, 10], [10, 30]] },
  ]);
  assert.deepEqual(byId.paths.map((p) => p.id), ['pth_001', 'pth_002', 'pth_003']);
});

test('two closed contours are both drawn clockwise, including one that was traced the other way', () => {
  const clockwise = [[0, 0], [20, 0], [20, 10], [0, 10], [0, 0]];
  const counter = [[100, 0], [100, 10], [120, 10], [120, 0], [100, 0]];
  const result = orderProposedPaths([
    { id: 'pth_002', closed: true, clusterIds: [], points: counter },
    { id: 'pth_001', closed: true, clusterIds: [], points: clockwise },
  ]);
  assert.deepEqual(result.paths.map((p) => p.id), ['pth_001', 'pth_002'], 'the left contour is drawn first');
  assert.ok(result.paths.every((p) => clockwiseArea(p.points) > 0));
  assert.deepEqual(result.paths[1].points[0], [100, 0], 'the reversed contour still starts at its top-left corner');
});

test('paths that touch stay one shape even when a nearer shape sits between their boxes', () => {
  const result = orderProposedPaths([
    { id: 'pth_top', closed: false, clusterIds: [], points: [[0, 0], [10, 0]] },
    { id: 'pth_stem', closed: false, clusterIds: [], points: [[10, 0], [10, 50]] },
    { id: 'pth_foot', closed: false, clusterIds: [], points: [[0, 50], [10, 50]] },
    { id: 'pth_other', closed: false, clusterIds: [], points: [[40, 20], [70, 20]] },
  ]);
  const order = result.paths.map((p) => p.id);
  const shape = ['pth_top', 'pth_stem', 'pth_foot'].map((id) => order.indexOf(id)).sort((a, b) => a - b);
  assert.deepEqual(shape, [shape[0], shape[0] + 1, shape[0] + 2], 'the touching strokes are not split around the other shape');
  const other = order.indexOf('pth_other');
  assert.ok(other < shape[0] || other > shape[2]);
});

test('one path reports no pen travel, and one group reports only the travel inside it', () => {
  const alone = orderProposedPaths([
    { id: 'pth_001', closed: false, clusterIds: [], points: [[1, 2], [8, 2]] },
  ]);
  assert.equal(alone.paths.length, 1);
  assert.equal(alone.penTravel, 0);
  assert.deepEqual(alone.paths[0].points, [[1, 2], [8, 2]]);

  const bitmap = inkSheet(40, 20, (line) => line(4, 10, 30, 10));
  const traced = analyzeLineArt(bitmap);
  assert.equal(traced.ok, true);
  assert.equal(traced.paths.length, 1);
  assert.equal(traced.stats.penTravel, 0);

  const group = orderProposedPaths([
    { id: 'pth_002', closed: false, clusterIds: [7], points: [[12, 4], [20, 4]] },
    { id: 'pth_001', closed: false, clusterIds: [7], points: [[0, 4], [8, 4]] },
  ]);
  assert.equal(group.paths.length, 2);
  assert.equal(group.penTravel, 4, 'the only hop is the gap inside the group');
});

test('the same paths order the same way every time', () => {
  const input = [
    { id: 'pth_002', closed: false, clusterIds: [1], points: [[30, 0], [14, 0]] },
    { id: 'pth_001', closed: true, clusterIds: [], points: [[0, 20], [0, 30], [10, 30], [10, 20], [0, 20]] },
  ];
  assert.deepEqual(orderProposedPaths(input), orderProposedPaths(input.map((p) => ({ ...p, points: p.points.map((pt) => [pt[0], pt[1]]) }))));
  const first = fixtureArt();
  const second = fixtureArt();
  assert.equal(JSON.stringify(first), JSON.stringify(second));
});

test('approve() is still refused while a review region is unresolved', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'order-approve-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const session = new ProposalSession();
  assert.equal(session.propose({ sourcePath: FIXTURE, outDir: join(dir, 'proposal') }).ok, true);
  const refused = session.approve();
  assert.equal(refused.ok, false);
  assert.ok(refused.errors.every((e) => e.code === 'approve.unresolved-review'));
  assert.equal(session.approvedPlan, null);
});

test('a proposal without pen travel is rejected, and the written fixture records the ordered travel', (t) => {
  const bitmap = inkSheet(24, 16, (line) => line(2, 8, 20, 8));
  const good = analyzeLineArt(bitmap);
  assert.equal(good.ok, true);
  assert.equal(checkAnalysis(good, 24, 16), null);
  const missing = JSON.parse(JSON.stringify(good));
  delete missing.stats.penTravel;
  assert.match(checkAnalysis(missing, 24, 16), /statistics/);

  const dir = mkdtempSync(join(tmpdir(), 'order-write-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, 'proposal');
  const written = proposePaths({ sourcePath: FIXTURE, outDir: out });
  assert.equal(written.ok, true, JSON.stringify(written.errors));
  const proposal = JSON.parse(readFileSync(join(out, 'proposal.json'), 'utf8'));
  const handoff = JSON.parse(readFileSync(join(out, 'handoff.json'), 'utf8'));
  assert.equal(proposal.stats.penTravel, fixtureArt().stats.penTravel);
  assert.deepEqual(handoff.drawOrder, ['pth_001', 'pth_002', 'pth_004', 'pth_005', 'pth_003', 'pth_006']);
  assert.equal(proposal.method.version, 2);
});
