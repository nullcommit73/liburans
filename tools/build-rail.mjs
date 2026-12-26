// Downloads Indonesia's railways from OpenStreetMap (Overpass) and writes data/rail-id.json.
// Runs in GitHub Actions; see .github/workflows/rail-data.yml.
import { mkdir, writeFile } from 'node:fs/promises';
import { encode, simplify } from '../js/geo.js';
import { buildGraph, routeRail, RAIL_TYPES } from '../js/rail.js';

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const QUERY = `[out:json][timeout:240];
area["ISO3166-1"="ID"][admin_level=2]->.id;
way(area.id)["railway"~"^(rail|light_rail|subway|monorail|narrow_gauge)$"]["service"!~"^(yard|spur)$"];
out body;
>;
out skel qt;`;

async function download() {
  let last;
  for (let attempt = 0; attempt < 9; attempt++) {
    const url = SERVERS[attempt % SERVERS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': 'liburans-rail-build (https://github.com/nullcommit73/liburans)' },
        body: new URLSearchParams({ data: QUERY }),
        signal: AbortSignal.timeout(300000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.elements.length < 1000) throw new Error(`only ${data.elements.length} elements: ${data.remark || ''}`);
      return data.elements;
    } catch (err) {
      last = err;
      console.log(`${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 20000));
    }
  }
  throw last;
}

const elements = await download();
const nodes = new Map(elements.filter((e) => e.type === 'node').map((n) => [n.id, [n.lat, n.lon]]));
const ways = elements.filter((e) => e.type === 'way');

const uses = new Map();
for (const w of ways) w.nodes.forEach((n, i) => uses.set(n, (uses.get(n) || 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1)));

const typeOf = (t) => (t.highspeed === 'yes' ? RAIL_TYPES.fast
  : t.railway === 'light_rail' ? RAIL_TYPES.light
    : t.railway === 'subway' ? RAIL_TYPES.subway
      : t.railway === 'monorail' ? RAIL_TYPES.mono : RAIL_TYPES.rail);

const ids = new Map();
const idOf = (n) => { if (!ids.has(n)) ids.set(n, ids.size); return ids.get(n); };
const edges = [];
for (const w of ways) {
  let from = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    if (i < w.nodes.length - 1 && uses.get(w.nodes[i]) < 2) continue;
    const line = w.nodes.slice(from, i + 1).map((n) => nodes.get(n)).filter(Boolean);
    if (line.length > 1) edges.push([idOf(w.nodes[from]), idOf(w.nodes[i]), typeOf(w.tags || {}), encode(simplify(line, 4))]);
    from = i;
  }
}

const data = { v: 1, built: new Date().toISOString().slice(0, 10), source: '© OpenStreetMap contributors (ODbL)', e: edges };
await mkdir('data', { recursive: true });
await writeFile('data/rail-id.json', JSON.stringify(data));

// Sample routes, so a bad build is visible in data/rail-report.json.
const graph = buildGraph(data);
const samples = [
  ['LRT Jati Mulya - Cawang', [-6.2644, 107.0219], [-6.2457, 106.8713], [RAIL_TYPES.light]],
  ['KRL Bekasi - Manggarai', [-6.2362, 106.9995], [-6.2099, 106.8502], [RAIL_TYPES.rail]],
  ['MRT Lebak Bulus - Bundaran HI', [-6.2893, 106.7749], [-6.1917, 106.8228], [RAIL_TYPES.subway]],
  ['Kereta Gambir - Bandung', [-6.1767, 106.8306], [-6.9147, 107.6023], [RAIL_TYPES.rail]],
  ['Kereta Bandung - Surabaya Gubeng', [-6.9147, 107.6023], [-7.2654, 112.752], [RAIL_TYPES.rail]],
  ['Whoosh Halim - Tegalluar', [-6.2458, 106.8859], [-6.9669, 107.7152], [RAIL_TYPES.fast]]
];
const report = { built: data.built, ways: ways.length, edges: edges.length, samples: {} };
for (const [name, a, b, types] of samples) {
  try {
    const r = routeRail(graph, a, b, types);
    report.samples[name] = { km: Math.round(r.m / 100) / 10, points: r.line.length };
  } catch (err) {
    report.samples[name] = { error: err.message };
  }
}
await writeFile('data/rail-report.json', JSON.stringify(report, null, 2));
console.log(report);
