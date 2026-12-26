// Routes along the railway graph in data/rail-id.json (built from OpenStreetMap).
import { decode, lineLength, project } from './geo.js';

export const RAIL_TYPES = { rail: 0, light: 1, subway: 2, mono: 3, fast: 4 };
const SNAP_LIMIT = 1500; // a station this far from any track is not on that network
const SNAP_SPREAD = 180; // also try parallel tracks this much farther than the nearest

export function buildGraph(data) {
  const edges = data.e.map(([a, b, type, text]) => {
    const line = decode(text);
    const lats = line.map((p) => p[0]);
    const lngs = line.map((p) => p[1]);
    return { a, b, type, line, len: lineLength(line), box: [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)] };
  });
  const adj = new Map();
  const link = (from, to, i) => { if (!adj.has(from)) adj.set(from, []); adj.get(from).push([to, i]); };
  edges.forEach((e, i) => { link(e.a, e.b, i); link(e.b, e.a, i); });
  return { edges, adj };
}

function candidates(graph, point, types) {
  const near = 0.02;
  const found = [];
  graph.edges.forEach((e, i) => {
    if (!types.includes(e.type)) return;
    if (point[0] < e.box[0] - near || point[0] > e.box[2] + near || point[1] < e.box[1] - near || point[1] > e.box[3] + near) return;
    const p = project(point, e.line);
    if (p.d <= SNAP_LIMIT) found.push({ i, ...p });
  });
  if (!found.length) return [];
  const best = Math.min(...found.map((c) => c.d));
  return found.filter((c) => c.d <= best + SNAP_SPREAD).sort((x, y) => x.d - y.d).slice(0, 12);
}

class Heap {
  list = [];
  push(cost, node) {
    const a = this.list;
    a.push([cost, node]);
    let i = a.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (a[up][0] <= a[i][0]) break;
      [a[up], a[i]] = [a[i], a[up]];
      i = up;
    }
  }
  pop() {
    const a = this.list;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        let low = i;
        const l = i * 2 + 1;
        if (l < a.length && a[l][0] < a[low][0]) low = l;
        if (l + 1 < a.length && a[l + 1][0] < a[low][0]) low = l + 1;
        if (low === i) break;
        [a[low], a[i]] = [a[i], a[low]];
        i = low;
      }
    }
    return top;
  }
}

// Piece of an edge between two distances along it, in travel order.
function piece(line, from, to) {
  if (from > to) return piece(line.slice().reverse(), lineLength(line) - from, lineLength(line) - to);
  const out = [];
  let run = 0;
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 1; i < line.length; i++) {
    const seg = lineLength([line[i - 1], line[i]]);
    const end = run + seg;
    if (end >= from && run <= to && seg) {
      if (!out.length) out.push(lerp(line[i - 1], line[i], Math.max(0, (from - run) / seg)));
      out.push(lerp(line[i - 1], line[i], Math.min(1, (to - run) / seg)));
    }
    run = end;
  }
  return out;
}

export function routeRail(graph, from, to, types) {
  const starts = candidates(graph, from, types);
  const ends = candidates(graph, to, types);
  if (!starts.length) throw new Error('Ga ada rel jenis ini di dekat titik awal.');
  if (!ends.length) throw new Error('Ga ada rel jenis ini di dekat titik tujuan.');

  const dist = new Map();
  const back = new Map();
  const heap = new Heap();
  const seed = (node, cost, info) => {
    if (cost >= (dist.get(node) ?? Infinity)) return;
    dist.set(node, cost);
    back.set(node, info);
    heap.push(cost, node);
  };
  const exits = new Map();
  for (const c of ends) {
    const e = graph.edges[c.i];
    for (const [node, extra] of [[e.a, c.at], [e.b, e.len - c.at]]) {
      const cost = extra + c.d * 3;
      if (!exits.has(node) || cost < exits.get(node).cost) exits.set(node, { cost, c });
    }
  }
  let best = { cost: Infinity };
  for (const s of starts) {
    const e = graph.edges[s.i];
    seed(e.a, s.at + s.d * 3, { start: s, at: 0 });
    seed(e.b, e.len - s.at + s.d * 3, { start: s, at: e.len });
    for (const t of ends) {
      if (t.i !== s.i) continue;
      const cost = Math.abs(t.at - s.at) + (s.d + t.d) * 3;
      if (cost < best.cost) best = { cost, direct: [s, t] };
    }
  }

  while (heap.list.length) {
    const [cost, node] = heap.pop();
    if (cost > dist.get(node) || cost >= best.cost) continue;
    const exit = exits.get(node);
    if (exit && cost + exit.cost < best.cost) best = { cost: cost + exit.cost, node, end: exit.c };
    for (const [next, i] of graph.adj.get(node) || []) {
      const e = graph.edges[i];
      if (types.includes(e.type)) seed(next, cost + e.len, { prev: node, i });
    }
  }
  if (best.cost === Infinity) throw new Error('Relnya ga nyambung antara dua titik ini.');

  let parts;
  if (best.direct) {
    const [s, t] = best.direct;
    parts = [piece(graph.edges[s.i].line, s.at, t.at)];
  } else {
    const endEdge = graph.edges[best.end.i];
    parts = [piece(endEdge.line, best.node === endEdge.a ? 0 : endEdge.len, best.end.at)];
    let node = best.node;
    let info = back.get(node);
    while (info.prev !== undefined) {
      const e = graph.edges[info.i];
      parts.unshift(e.a === info.prev ? e.line : e.line.slice().reverse());
      node = info.prev;
      info = back.get(node);
    }
    const startEdge = graph.edges[info.start.i];
    parts.unshift(piece(startEdge.line, info.start.at, info.at));
  }
  const line = parts.flat().filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
  return { line, m: lineLength(line) };
}
