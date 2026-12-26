// MapLibre wrapper with a game-like style on OpenFreeMap vector tiles.
import { h } from './util.js';

const lib = () => window.maplibregl;
if (lib()) lib().setWorkerUrl(new URL('../vendor/maplibre/maplibre-gl-csp-worker.js', import.meta.url).href);

export const INDONESIA = [[-11.2, 95], [6.3, 141.1]];

const PALETTE = {
  dark: {
    sea: '#18222d', land: '#2b2e36', green: '#2c3a37', urban: '#31343d', building: '#3a3e48', border: '#6d7486',
    motorway: '#c24e66', trunk: '#b4633f', secondary: '#866536', street: '#474c59', rail: '#7d8797', text: '#e9eef2', halo: '#141b23', water: '#7f9bb5'
  },
  light: {
    sea: '#aed3e6', land: '#f0f1ea', green: '#d7e6cb', urban: '#e8e7df', building: '#dddcd3', border: '#8d93a1',
    motorway: '#f27a8d', trunk: '#f2a468', secondary: '#f0ca6b', street: '#ffffff', rail: '#8a93a3', text: '#1f2b36', halo: '#ffffff', water: '#3d6a85'
  }
};

const EMPTY = { type: 'FeatureCollection', features: [] };
const zoomed = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];

export function buildStyle(theme, routes = EMPTY) {
  const c = PALETTE[theme] || PALETTE.dark;
  const src = { source: 'omt' };
  const road = (id, classes, color, width, minzoom = 4) => ({
    id, type: 'line', ...src, 'source-layer': 'transportation', minzoom,
    filter: ['match', ['get', 'class'], classes, true, false],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width }
  });
  const label = (id, layer, filter, size, color, extra = {}) => ({
    id, type: 'symbol', ...src, 'source-layer': layer, filter,
    ...(extra.minzoom ? { minzoom: extra.minzoom } : {}),
    layout: {
      'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
      'text-font': [extra.bold ? 'Noto Sans Bold' : 'Noto Sans Regular'],
      'text-size': size, 'text-max-width': 8, ...(extra.layout || {})
    },
    paint: { 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': 1.6 }
  });
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      routes: { type: 'geojson', data: routes }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': c.land } },
      { id: 'green', type: 'fill', ...src, 'source-layer': 'landcover', filter: ['match', ['get', 'class'], ['wood', 'grass'], true, false], paint: { 'fill-color': c.green } },
      { id: 'urban', type: 'fill', ...src, 'source-layer': 'landuse', filter: ['match', ['get', 'class'], ['residential', 'commercial'], true, false], paint: { 'fill-color': c.urban } },
      { id: 'water', type: 'fill', ...src, 'source-layer': 'water', paint: { 'fill-color': c.sea } },
      { id: 'river', type: 'line', ...src, 'source-layer': 'waterway', minzoom: 9, paint: { 'line-color': c.sea, 'line-width': zoomed(9, 0.6, 16, 4) } },
      { id: 'building', type: 'fill', ...src, 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': c.building } },
      { id: 'border', type: 'line', ...src, 'source-layer': 'boundary', filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': c.border, 'line-width': zoomed(3, 0.5, 10, 1.4), 'line-dasharray': [3, 2] } },
      road('street', ['minor', 'service', 'tertiary'], c.street, zoomed(11, 0.5, 16, 7), 11),
      road('secondary', ['secondary'], c.secondary, zoomed(8, 0.6, 16, 9), 8),
      road('trunk', ['trunk', 'primary'], c.trunk, zoomed(5, 0.6, 10, 2, 16, 11), 5),
      road('motorway-glow', ['motorway'], c.motorway, zoomed(5, 3, 10, 7, 16, 18), 5),
      road('motorway', ['motorway'], c.motorway, zoomed(5, 1, 10, 2.6, 16, 12), 5),
      road('rail', ['rail', 'transit'], c.rail, zoomed(8, 0.5, 16, 2.5), 8),
      label('water-name', 'water_name', ['all', ['==', ['geometry-type'], 'Point']], 12, c.water),
      label('road-name', 'transportation_name', ['has', 'name'], 11, c.text, { minzoom: 13, layout: { 'symbol-placement': 'line' } }),
      label('station', 'poi', ['==', ['get', 'class'], 'railway'], 11, c.text, { minzoom: 12 }),
      label('village', 'place', ['match', ['get', 'class'], ['village', 'suburb'], true, false], 11, c.text, { minzoom: 11 }),
      label('town', 'place', ['==', ['get', 'class'], 'town'], 12, c.text, { minzoom: 8 }),
      label('city', 'place', ['==', ['get', 'class'], 'city'], zoomed(4, 11, 10, 16), c.text, { bold: true, minzoom: 4 }),
      label('state', 'place', ['==', ['get', 'class'], 'state'], 12, c.water, { bold: true, minzoom: 6 }),
      { id: 'city-ring', type: 'circle', ...src, 'source-layer': 'place', minzoom: 5, maxzoom: 11, filter: ['==', ['get', 'class'], 'city'], paint: { 'circle-radius': 4, 'circle-color': c.land, 'circle-stroke-color': c.text, 'circle-stroke-width': 2.2, 'circle-translate': [0, -13] } },
      { id: 'route-glow', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': zoomed(4, 9, 14, 18), 'line-blur': 9, 'line-opacity': theme === 'dark' ? 0.6 : 0.3 } },
      { id: 'route-case', type: 'line', source: 'routes', filter: ['!', ['get', 'dashed']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.halo, 'line-width': zoomed(4, 5, 14, 9) } },
      { id: 'route-line', type: 'line', source: 'routes', filter: ['!', ['get', 'dashed']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': zoomed(4, 3, 14, 6) } },
      { id: 'route-dash', type: 'line', source: 'routes', filter: ['get', 'dashed'], layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': zoomed(4, 2.5, 14, 4), 'line-dasharray': [2, 2] } }
    ]
  };
}

export const toGeo = (routes) => ({
  type: 'FeatureCollection',
  features: routes.filter((r) => r.line.length > 1).map((r) => ({
    type: 'Feature',
    properties: { color: r.color, dashed: !!r.dashed },
    geometry: { type: 'LineString', coordinates: r.line.map(([lat, lng]) => [lng, lat]) }
  }))
});

export function boundsOf(line) {
  let [s, w, n, e] = [90, 180, -90, -180];
  for (const [lat, lng] of line) { s = Math.min(s, lat); n = Math.max(n, lat); w = Math.min(w, lng); e = Math.max(e, lng); }
  return [[w, s], [e, n]];
}

// Returns null when the browser cannot draw WebGL maps; callers keep working without one.
export function createMap(container, { theme = 'dark', interactive = true, snapshot = false } = {}) {
  const notice = h('p', { class: 'map-notice', role: 'status', hidden: true });
  const fail = (text) => { notice.textContent = text; notice.hidden = false; };
  const canvas = h('div', { class: 'map-canvas' });
  container.replaceChildren(canvas, notice);
  let map;
  try {
    map = new (lib().Map)({
      container: canvas, style: buildStyle(theme), bounds: boundsOf(INDONESIA), interactive,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 18, fadeDuration: 150,
      canvasContextAttributes: { preserveDrawingBuffer: snapshot }
    });
  } catch {
    fail('Peta ga bisa digambar di browser ini (WebGL mati). Catatan trip tetap bisa dipakai.');
    return null;
  }
  map.addControl(new (lib().AttributionControl)({ compact: true, customAttribution: '© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles' }), 'bottom-right');
  map.touchZoomRotate.disableRotation();
  // Keep the credit folded on small maps; the (i) button still opens it.
  if (container.clientWidth < 700 || !interactive) {
    const fold = () => container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    fold();
    map.once('load', fold);
    map.once('idle', fold);
  }
  map.on('error', (e) => { if (/fetch|tile|HTTP|AJAX/i.test(String(e.error?.message))) fail('Gambar peta gagal dimuat. Cek internet. Rute dan titik tetap aman.'); });
  map.on('sourcedata', (e) => { if (e.sourceId === 'omt' && e.tile) notice.hidden = true; });

  let data = EMPTY;
  let marks = [];
  // The container can change size when panels open.
  const watch = new ResizeObserver(() => map.resize());
  watch.observe(container);

  const apply = () => map.getSource('routes')?.setData(data);
  map.on('styledata', apply);

  return {
    map,
    setRoutes(routes) { data = toGeo(routes); apply(); },
    setTheme(next) { map.setStyle(buildStyle(next, data)); },
    // items: {lat, lng, el, draggable, onDrag(lat, lng), anchor}
    setMarkers(items) {
      marks.forEach((m) => m.remove());
      marks = items.map((item) => {
        const marker = new (lib().Marker)({ element: item.el, draggable: !!item.draggable, anchor: item.anchor || 'center' })
          .setLngLat([item.lng, item.lat]).addTo(map);
        if (item.onDrag) marker.on('dragend', () => { const p = marker.getLngLat().wrap(); item.onDrag(p.lat, p.lng); });
        return marker;
      });
    },
    fit(line, { padding = 48, duration = 700, maxZoom = 14.5 } = {}) {
      if (!line.length) return;
      // Padding larger than the map would make MapLibre skip the move.
      const size = [container.clientWidth, container.clientHeight];
      const pad = typeof padding === 'number' ? { top: padding, right: padding, bottom: padding, left: padding } : { ...padding };
      if (pad.left + pad.right > size[0] - 40) pad.left = pad.right = 20;
      if (pad.top + pad.bottom > size[1] - 40) pad.top = pad.bottom = 20;
      map.fitBounds(boundsOf(line), { padding: pad, duration, maxZoom });
    },
    destroy() {
      watch.disconnect();
      marks.forEach((m) => m.remove());
      map.remove();
    }
  };
}
