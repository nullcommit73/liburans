// Turns one segment (two points and a mode) into a path: road engine, rail graph or a drawn arc.
import { MODES, haversine } from './model.js';
import { arc, decode, encode, lineLength, simplify } from './geo.js';
import { buildGraph, routeRail } from './rail.js';

export const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
const GAP_MS = 1100; // the public server asks for at most one request per second

let chain = Promise.resolve();
let lastStart = 0;
let graph;

function queued(work) {
  const run = chain.then(async () => {
    const wait = lastStart + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastStart = Date.now();
    return work();
  });
  chain = run.catch(() => {});
  return run;
}

async function road(from, to, mode) {
  const { costing, options } = MODES[mode];
  const body = {
    locations: [{ lat: from.lat, lon: from.lng }, { lat: to.lat, lon: to.lng }],
    costing, costing_options: { [costing]: options }, units: 'kilometers'
  };
  const data = await queued(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      // GET keeps this a "simple" request, so the browser sends no preflight.
      const res = await fetch(`${VALHALLA}?json=${encodeURIComponent(JSON.stringify(body))}`, { signal: controller.signal });
      if (res.status === 429) throw new Error('Server rute lagi rame. Tunggu sebentar, terus coba lagi.');
      if (!res.ok) throw new Error('Rutenya ga ketemu untuk moda ini. Geser titiknya ke dekat jalan.');
      return await res.json();
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('Server rute kelamaan jawab. Coba lagi.');
      if (err instanceof TypeError) throw new Error('Ga bisa nyambung ke server rute. Cek internet.');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  });
  const line = data.trip.legs.flatMap((l) => decode(l.shape, 6));
  return { line, m: data.trip.summary.length * 1000, src: 'valhalla' };
}

async function rail(from, to, mode) {
  graph ||= fetch('data/rail-id.json')
    .then((res) => { if (!res.ok) throw new Error('Data rel gagal dimuat.'); return res.json(); })
    .then(buildGraph)
    .catch((err) => { graph = null; throw err instanceof TypeError ? new Error('Data rel belum bisa diambil. Cek internet.') : err; });
  const found = routeRail(await graph, [from.lat, from.lng], [to.lat, to.lng], MODES[mode].types);
  return { ...found, src: 'rail' };
}

const pack = ({ line, m, src }) => ({ line: encode(simplify(line, m > 100000 ? 12 : 4)), m: Math.round(m), src });

export function straightPath(from, to) {
  return { line: encode([[from.lat, from.lng], [to.lat, to.lng]]), m: Math.round(haversine(from, to)), src: 'straight' };
}

export async function routeSegment(from, to, mode) {
  const info = MODES[mode];
  if (!info) throw new Error('Pilih moda dulu.');
  if (info.engine === 'arc') {
    const line = arc([from.lat, from.lng], [to.lat, to.lng]);
    return pack({ line, m: haversine(from, to), src: 'arc' });
  }
  return pack(await (info.engine === 'rail' ? rail(from, to, mode) : road(from, to, mode)));
}

// How far the route wanders compared with a straight line.
export const detour = (from, to, path) => (path ? lineLength(decode(path.line)) / Math.max(1, haversine(from, to)) : 1);
