// Measure the whole control against the viewport and each clipping ancestor.
// Scroll offsets are reported in the ancestor's content coordinates.
export function measureVisibility(element, viewport, styleOf) {
  const rect = element.getBoundingClientRect();
  const box = ({ left, top, right, bottom }) => ({ left, top, right, bottom });
  const contains = (outer, inner) => inner.left >= outer.left && inner.top >= outer.top
    && inner.right <= outer.right && inner.bottom <= outer.bottom;
  const windowBox = { left: 0, top: 0, right: viewport.width, bottom: viewport.height };
  const clips = [];
  let rendered = rect.width > 0 && rect.height > 0;
  for (let node = element; node; node = node.parentElement) {
    const style = styleOf(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'
      || Number(style.opacity) === 0) rendered = false;
    if (node === element) continue;
    const clipsX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX);
    const clipsY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY);
    if (!clipsX && !clipsY) continue;
    const bounds = node.getBoundingClientRect();
    const left = bounds.left + node.clientLeft;
    const top = bounds.top + node.clientTop;
    const clip = { left, top, right: left + node.clientWidth, bottom: top + node.clientHeight };
    const inside = (!clipsX || (rect.left >= clip.left && rect.right <= clip.right))
      && (!clipsY || (rect.top >= clip.top && rect.bottom <= clip.bottom));
    clips.push({
      panel: node.id || (typeof node.className === 'string' && node.className) || node.tagName,
      inside, bounds: clip, scrollLeft: node.scrollLeft, scrollTop: node.scrollTop,
      contentX: Math.round(rect.left - left + node.scrollLeft),
      contentY: Math.round(rect.top - top + node.scrollTop),
    });
  }
  const inWindow = contains(windowBox, rect);
  return { visible: rendered && inWindow && clips.every((clip) => clip.inside),
    rendered, inWindow, rect: box(rect), clips };
}
