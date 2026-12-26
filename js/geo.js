// Geometry helpers. Lines are arrays of [lat, lng]. Pure functions, used by the app and by Node tests.

const R = 6371008.8;
const RAD = Math.PI / 180;

export function meters(a, b) {
  const dLat = (b[0] - a[0]) * RAD;
  const dLng = (b[1] - a[1]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineLength(line) {
  let m = 0;
  for (let i = 1; i < line.length; i++) m += meters(line[i - 1], line[i]);
  return m;
}

// Google polyline format. Valhalla uses precision 6, storage uses 5.
export function encode(line, precision = 5) {
  const f = 10 ** precision;
  let out = '';
  let pLat = 0;
  let pLng = 0;
  const chunk = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) { out += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>>= 5; }
    out += String.fromCharCode(n + 63);
  };
  for (const [lat, lng] of line) {
    const y = Math.round(lat * f);
    const x = Math.round(lng * f);
    chunk(y - pLat);
    chunk(x - pLng);
    pLat = y;
    pLng = x;
  }
  return out;
}

export function decode(text, precision = 5) {
  const f = 10 ** precision;
  const line = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const chunk = () => {
    let shift = 0;
    let result = 0;
    let b;
    do {
      b = text.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i < text.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < text.length) {
    lat += chunk();
    lng += chunk();
    line.push([lat / f, lng / f]);
  }
  return line;
}

// Nearest position on a line: distance from p, and distance along the line to that position.
export function project(p, line) {
  const k = Math.cos(p[0] * RAD);
  let best = { d: Infinity, at: 0, seg: 0, point: line[0] };
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const bx = (b[1] - a[1]) * k;
    const by = b[0] - a[0];
    const len = bx * bx + by * by;
    const t = len ? Math.max(0, Math.min(1, ((p[1] - a[1]) * k * bx + (p[0] - a[0]) * by) / len)) : 0;
    const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = meters(p, q);
    const seg = meters(a, b);
    if (d < best.d) best = { d, at: run + seg * t, seg: i, point: q };
    run += seg;
  }
  return best;
}

// Douglas-Peucker with a tolerance in meters.
export function simplify(line, tolerance) {
  if (line.length < 3) return line.slice();
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop();
    let far = 0;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const d = project(line[i], [line[from], line[to]]).d;
      if (d > far) { far = d; at = i; }
    }
    if (far > tolerance) {
      keep[at] = 1;
      stack.push([from, at], [at, to]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

// A bowed line for flights and ferries. It is a drawing, not a real path.
export function arc(a, b, steps = 48, bulge = 0.18) {
  const mid = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * bulge, (a[1] + b[1]) / 2 - (b[0] - a[0]) * bulge];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    return [u * u * a[0] + 2 * u * t * mid[0] + t * t * b[0], u * u * a[1] + 2 * u * t * mid[1] + t * t * b[1]];
  });
}

// The part of a line from its start to the given distance.
export function sliceLine(line, distance) {
  const out = [line[0]];
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const seg = meters(line[i - 1], line[i]);
    if (run + seg >= distance) {
      const t = seg ? (distance - run) / seg : 0;
      out.push([line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]);
      return out;
    }
    run += seg;
    out.push(line[i]);
  }
  return out;
}
