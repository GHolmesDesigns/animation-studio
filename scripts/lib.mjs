// Pure helpers for the fragment-based release flow. No I/O, so they are unit-testable.

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const CHANGE_HEADINGS = ['Added', 'Changed', 'Fixed', 'Deprecated', 'Removed', 'Security'];

export function parseVersion(v) {
  const m = SEMVER.exec(String(v).trim());
  if (!m) throw new Error(`Invalid version: "${v}"`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

export function bumpVersion(version, kind) {
  const [major, minor, patch] = parseVersion(version);
  if (kind === 'minor') return `${major}.${minor + 1}.0`;
  if (kind === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Unsupported bump "${kind}". Use --patch or --minor.`);
}

/** Split a fragment into { heading: body } sections (### headings). */
export function fragmentSections(text) {
  const sections = {};
  let current = null;
  for (const line of text.split('\n')) {
    const m = /^###\s+(.+?)\s*$/.exec(line);
    if (m) {
      current = m[1];
      sections[current] = '';
    } else if (current) {
      sections[current] += `${line}\n`;
    }
  }
  return sections;
}

/** Returns a list of problems; empty means the fragment is valid. */
export function validateFragment(text) {
  const problems = [];
  if (/(?<!\d)\d+\.\d+\.\d+(?!\d)/.test(text)) {
    problems.push('Fragment contains a version-like number. Fragments never carry a version.');
  }
  const sections = fragmentSections(text);
  const change = CHANGE_HEADINGS.filter((h) => h in sections);
  if (change.length === 0) {
    problems.push(`Needs at least one change heading: ${CHANGE_HEADINGS.map((h) => `### ${h}`).join(', ')}.`);
  }
  for (const h of change) {
    if (!/^\s*[-*]\s+\S/m.test(sections[h])) problems.push(`"### ${h}" has no bullets.`);
  }
  if (!('Breaking changes' in sections)) {
    problems.push('Missing "### Breaking changes" heading (write "None." if there are none).');
  } else if (sections['Breaking changes'].trim() === '') {
    problems.push('"### Breaking changes" is empty. State the change or write "None.".');
  }
  for (const h of Object.keys(sections)) {
    if (h !== 'Breaking changes' && !CHANGE_HEADINGS.includes(h)) problems.push(`Unknown heading "### ${h}".`);
  }
  return problems;
}

export function hasBreakingChanges(text) {
  const body = (fragmentSections(text)['Breaking changes'] ?? '').trim();
  return body !== '' && !/^none\.?$/i.test(body);
}

export function renderEntry(version, date, fragment) {
  return `## [${version}] - ${date}\n\n${fragment.trim()}\n`;
}

export function releasedVersions(changelog) {
  return [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)].map((m) => m[1]);
}

export function topVersion(changelog) {
  return releasedVersions(changelog)[0] ?? null;
}

/** Insert a new entry above the newest existing one, keeping the header intact. */
export function insertEntry(changelog, entry) {
  const idx = changelog.search(/^## \[/m);
  if (idx === -1) return `${changelog.trimEnd()}\n\n${entry}`;
  return `${changelog.slice(0, idx)}${entry}\n${changelog.slice(idx)}`;
}

export function setPackageVersion(packageJsonText, version) {
  const next = packageJsonText.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`);
  if (next === packageJsonText && !packageJsonText.includes(`"version": "${version}"`)) {
    throw new Error('Could not update the version field in package.json.');
  }
  return next;
}

export function isDocsOnlyPath(path) {
  return path.startsWith('docs/') || /^[^/]+\.md$/.test(path);
}
