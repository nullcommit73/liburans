// Leaflet + OpenStreetMap tiles, and Nominatim search with a polite queue.
import { h } from './util.js';
import { formatDistance, pathLength } from './model.js';

const L = window.L;

export const MAP_CONFIG = {
  tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
  search: 'https://nominatim.openstreetmap.org',
  maxZoom: 19,
  indonesia: [[-11.2, 95], [6.3, 141.1]]
};

export function createMap(container) {
  const notice = h('p', { class: 'map-notice', role: 'status', hidden: true });
  const canvas = h('div', { class: 'map-canvas' });
  const fullBtn = h('button', { type: 'button', class: 'map-btn' }, 'Layar penuh');
  const resetBtn = h('button', { type: 'button', class: 'map-btn' }, 'Seluruh Indonesia');
  container.classList.add('map');
  container.replaceChildren(canvas, h('div', { class: 'map-tools' }, resetBtn, fullBtn), notice);

  const map = L.map(canvas, { maxZoom: MAP_CONFIG.maxZoom, zoomSnap: 0.25, worldCopyJump: true });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  const tiles = L.tileLayer(MAP_CONFIG.tiles, { maxZoom: MAP_CONFIG.maxZoom, attribution: MAP_CONFIG.attribution }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  map.fitBounds(MAP_CONFIG.indonesia);

  let failed = 0;
  tiles.on('tileerror', () => {
    if (++failed < 3) return;
    notice.textContent = 'Gambar peta gagal dimuat. Periksa koneksi. Titik dan rute tetap tersimpan.';
    notice.hidden = false;
  });
  tiles.on('tileload', () => { failed = 0; notice.hidden = true; });

  resetBtn.addEventListener('click', () => map.fitBounds(MAP_CONFIG.indonesia));
  const setFull = (on) => {
    container.classList.toggle('full', on);
    fullBtn.textContent = on ? 'Tutup layar penuh' : 'Layar penuh';
    setTimeout(() => map.invalidateSize(), 60);
  };
  // A CSS overlay instead of the Fullscreen API, which iPhone Safari lacks for plain elements.
  fullBtn.addEventListener('click', () => setFull(!container.classList.contains('full')));
  const onKey = (e) => { if (e.key === 'Escape' && container.classList.contains('full')) setFull(false); };
  document.addEventListener('keydown', onKey);

  // The container may not be in the page yet. Frame the map once it has a real size.
  let framed = false;
  const resize = new ResizeObserver(() => {
    map.invalidateSize();
    if (framed || !container.clientWidth) return;
    framed = true;
    if (map.wanted) map.fitBounds(map.wanted.bounds, map.wanted.options);
    else map.fitBounds(MAP_CONFIG.indonesia);
  });
  resize.observe(container);

  return {
    map,
    layer,
    destroy() {
      resize.disconnect();
      document.removeEventListener('keydown', onKey);
      map.stop();
      // Leaflet 1.9 still fires a pending zoom-transition timer after remove(); this flag makes it a no-op.
      map._animatingZoom = false;
      map.remove();
    }
  };
}

export function pin(number, leg) {
  return L.divIcon({ className: `pin pin-${leg}`, html: String(Number(number) || ''), iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14] });
}

function popup(point) {
  return h('div', {},
    h('strong', {}, point.label),
    h('br'),
    point.admin && [point.admin.kota, point.admin.provinsi].filter(Boolean).join(', '),
    h('br'),
    `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`);
}

export function drawLeg(layer, points, leg, { markers = true, draggable = false, onMove } = {}) {
  if (points.length > 1) {
    L.polyline(points.map((p) => [p.lat, p.lng]), { className: `route route-${leg}`, weight: 4 })
      .bindTooltip(`${leg === 'pergi' ? 'Pergi' : 'Pulang'}: ${formatDistance(pathLength(points))} (garis lurus)`, { sticky: true })
      .addTo(layer);
  }
  if (!markers) return;
  points.forEach((p, i) => {
    const marker = L.marker([p.lat, p.lng], { icon: pin(i + 1, leg), draggable, title: p.label, alt: p.label }).addTo(layer);
    marker.bindPopup(popup(p));
    if (onMove) marker.on('dragend', () => onMove(i, marker.getLatLng().wrap()));
  });
}

export function fitPoints(map, points) {
  if (!points.length) return;
  map.wanted = { bounds: L.latLngBounds(points.map((p) => [p.lat, p.lng])), options: { paddingTopLeft: [32, 64], paddingBottomRight: [32, 36], maxZoom: 15 } };
  map.fitBounds(map.wanted.bounds, map.wanted.options);
}

/* ---------- Nominatim: submit-only search, at most one request per 1.1 s, cached ---------- */

const CACHE_KEY = 'liburans-geo';
let chain = Promise.resolve();
let lastStart = 0;

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
}

function writeCache(key, value) {
  const cache = readCache();
  cache[key] = value;
  const keys = Object.keys(cache);
  if (keys.length > 120) delete cache[keys[0]];
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* storage full */ }
}

function request(path, params) {
  const url = `${MAP_CONFIG.search}/${path}?${new URLSearchParams({ format: 'jsonv2', addressdetails: '1', 'accept-language': 'id', ...params })}`;
  const hit = readCache()[url];
  if (hit) return Promise.resolve(hit);
  const run = chain.then(async () => {
    const wait = lastStart + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastStart = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(res.status === 429 ? 'Layanan pencarian sedang membatasi permintaan.' : 'Layanan pencarian bermasalah.');
      const data = await res.json();
      writeCache(url, data);
      return data;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('Pencarian terlalu lama, coba lagi.');
      if (err instanceof TypeError) throw new Error('Tidak bisa terhubung ke layanan pencarian.');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  });
  chain = run.catch(() => {});
  return run;
}

export function adminOf(address = {}) {
  return {
    kota: address.city || address.regency || address.county || address.town || address.municipality || '',
    provinsi: address.state || ''
  };
}

export async function searchPlaces(query) {
  const rows = await request('search', { q: query, limit: '6', countrycodes: 'id' });
  return rows.map((r) => ({
    label: r.name || String(r.display_name || '').split(',')[0],
    detail: r.display_name || '',
    lat: Number(r.lat),
    lng: Number(r.lon),
    admin: adminOf(r.address)
  })).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
}

export async function reverseLookup(lat, lng) {
  const r = await request('reverse', { lat: lat.toFixed(5), lon: lng.toFixed(5), zoom: '16' });
  if (!r || r.error) return null;
  return { label: r.name || String(r.display_name || '').split(',')[0], admin: adminOf(r.address) };
}
