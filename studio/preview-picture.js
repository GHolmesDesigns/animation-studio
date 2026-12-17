// @ts-check

/** Update the picture indicator only when its visible or accessible state changes.
 * @param {HTMLElement | null} stage @param {HTMLElement | null} indicator
 * @param {boolean} updating @param {boolean} playing */
export function updatePreviewPictureStatus(stage, indicator, updating, playing) {
  if (stage && stage.classList.contains('is-updating') !== updating) {
    stage.classList.toggle('is-updating', updating);
  }
  if (!indicator) return;
  // Playback can change frames many times per second.
  const live = playing ? 'off' : 'polite';
  if (indicator.getAttribute('aria-live') !== live) indicator.setAttribute('aria-live', live);
  if (updating && indicator.textContent !== 'Updating picture') indicator.textContent = 'Updating picture';
  if (indicator.hidden === updating) indicator.hidden = !updating;
}

/** Remove a picture when the project has no frames to show.
 * @param {HTMLImageElement} image */
export function hidePreviewPicture(image) {
  image.hidden = true;
  image.removeAttribute('src');
}

/** Ordinary video controls end on the last frame. Only a scoped inspection
 * at the project end needs the additional boundary position.
 * @param {number} duration @param {number} frame @param {boolean} inspection */
export function previewClockMaximum(duration, frame, inspection) {
  return inspection && frame === duration ? duration : Math.max(0, duration - 1);
}
