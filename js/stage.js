// The one big map behind the HUD. Views describe a "scene" and the stage draws it.
import { createMap } from './map.js';
import { h } from './util.js';
import { icon } from './icons.js';
import { MODES, LEGACY_COLOR, tripSegments, segLine } from './model.js';

let view = null;
let clickHandler = null;
let lastLine = [];

export const theme = () => document.documentElement.dataset.theme || 'dark';

export function initStage(container) {
  view = createMap(container, { theme: theme() });
  view?.map.on('click', (e) => {
    if (!clickHandler) return;
    const { lat, lng } = e.lngLat.wrap();
    clickHandler(lat, lng);
  });
  return view;
}

export const stageMap = () => view;

export function tripRoutes(trip) {
  return tripSegments(trip).map((seg) => {
    const manual = !trip.srm;
    // Unconverted SRM segments stay invisible until the user converts them.
    if (!manual && !seg.path) return null;
    return {
      line: segLine(seg),
      color: manual ? LEGACY_COLOR : MODES[seg.mode]?.color || LEGACY_COLOR,
      dashed: manual || seg.path.src === 'straight'
    };
  }).filter(Boolean);
}

// Room the HUD and the panel take away from the visible map.
export function padding() {
  const panel = document.getElementById('panel');
  const narrow = matchMedia('(max-width: 799px)').matches;
  const open = !panel.hidden;
  if (narrow) return { top: 110, bottom: open ? Math.min(innerHeight - panel.offsetTop + 20, innerHeight * 0.66) : 100, left: 24, right: 24 };
  return { top: 120, bottom: 110, left: 60, right: open ? panel.offsetWidth + 50 : 60 };
}

export function marker(className, content, label, onClick) {
  const el = h(onClick ? 'button' : 'div', { class: `mk ${className}`, title: label, 'aria-label': label, ...(onClick ? { type: 'button' } : {}) }, content);
  if (onClick) el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return el;
}

// One badge with the vehicle icon halfway along a trip, like a unit on a game map.
export function badge(trip, onClick) {
  const segs = tripSegments(trip).filter((s) => !trip.srm || s.path);
  if (!segs.length) return null;
  const main = segs.reduce((a, b) => (b.m > a.m ? b : a));
  const line = segLine(main);
  const [lat, lng] = line.length > 2 ? line[Math.floor(line.length / 2)] : [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2];
  const mode = MODES[main.mode];
  const el = marker('mk-unit', [icon(mode?.icon || 'route'), h('span', { class: 'mk-tag' }, trip.title)], trip.title, onClick);
  el.style.setProperty('--c', mode?.color || LEGACY_COLOR);
  return { lat, lng, el };
}

export function setScene({ routes = [], markers = [], onClick = null, fit = null, keep = false } = {}) {
  clickHandler = onClick;
  if (!view) return;
  view.setRoutes(routes);
  view.setMarkers(markers);
  view.map.getCanvas().style.setProperty('cursor', onClick ? 'crosshair' : '');
  if (keep) return;
  lastLine = fit || routes.flatMap((r) => r.line);
  refit();
}

export const refit = () => { if (view && lastLine.length) view.fit(lastLine, { padding: padding() }); };

export function fitLine(line) {
  lastLine = line;
  refit();
}

export function focusPoint(lat, lng, zoom = 14) {
  if (!view) return;
  const p = padding();
  view.map.easeTo({ center: [lng, lat], zoom: Math.max(view.map.getZoom(), zoom), offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2] });
}
