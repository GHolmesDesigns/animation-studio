// A known visibility problem never excuses a failed action or saved-value check.
export function classifyEditorTask({ id, visibilityFailures, error }, knownVisibilityFailures) {
  const hasError = error !== null && error !== undefined;
  const pass = !hasError && visibilityFailures === 0;
  const listed = knownVisibilityFailures.has(id);
  const known = listed && !hasError && visibilityFailures > 0;
  return { pass, known, stale: listed && pass, unexpected: !pass && !known };
}
