// Checks that the outside services answer and allow browser calls. Writes data/probe.json.
import { mkdir, writeFile } from 'node:fs/promises';

const ORIGIN = 'https://nullcommit73.github.io';
const route = (costing, options) => `https://valhalla1.openstreetmap.de/route?json=${encodeURIComponent(JSON.stringify({
  locations: [{ lat: -6.2644, lon: 107.0219 }, { lat: -6.2457, lon: 106.8713 }], costing, costing_options: options
}))}`;
const checks = {
  tilejson: 'https://tiles.openfreemap.org/planet',
  glyphs: 'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Bold/0-255.pbf',
  photon: 'https://photon.komoot.io/api/?q=Stasiun%20LRT%20Jati%20Mulya&limit=3&bbox=94.9,-11.2,141.1,6.3',
  photonReverse: 'https://photon.komoot.io/reverse?lat=-6.2457&lon=106.8713',
  motor: route('motorcycle', { motorcycle: { use_tolls: 0 } }),
  toll: route('auto', { auto: { use_tolls: 1 } }),
  walk: route('pedestrian', {})
};
const out = {};
for (const [name, url] of Object.entries(checks)) {
  try {
    const res = await fetch(url, { headers: { Origin: ORIGIN, Referer: `${ORIGIN}/liburans/`, 'User-Agent': 'liburans-probe' } });
    const body = Buffer.from(await res.arrayBuffer());
    const item = { status: res.status, cors: res.headers.get('access-control-allow-origin'), bytes: body.length };
    if (/json/.test(res.headers.get('content-type') || '')) {
      const json = JSON.parse(body.toString());
      if (json.trip) item.sample = { km: json.trip.summary.length, toll: json.trip.summary.has_toll, shape: json.trip.legs[0].shape.slice(0, 40) };
      else if (json.features) item.sample = json.features.slice(0, 2);
      else item.sample = { tiles: json.tiles, layers: (json.vector_layers || []).map((l) => l.id) };
    }
    out[name] = item;
  } catch (err) {
    out[name] = { error: String(err) };
  }
  await new Promise((r) => setTimeout(r, 1500));
}
await mkdir('data', { recursive: true });
await writeFile('data/probe.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
