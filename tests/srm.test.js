import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as m from '../js/model.js';
import { encode, decode, arc } from '../js/geo.js';
import { buildGraph, routeRail } from '../js/rail.js';
import { buildSlides } from '../js/slides.js';

const pt = (lat, lng, extra = {}) => ({ label: 'x', lat, lng, ...extra });
const trip = (points, extra = {}) => ({
  id: 't', title: 'Uji', startDate: '2026-12-20', periodId: 'p', srm: true, paths: {}, photos: [], createdAt: 1,
  legs: { pergi: m.typePoints(points), pulang: [] }, ...extra
});

test('polyline encode and decode round-trip', () => {
  const line = [[-6.2644, 107.0219], [-6.2457, 106.8713]];
  assert.deepEqual(decode(encode(line)), line);
});

test('a path applies only to the exact points and mode', () => {
  const t = trip([pt(-6.2, 106.8), pt(-6.3, 106.9, { mode: 'mobil' })]);
  const [seg] = m.segments(t, 'pergi');
  assert.equal(m.routeState(t), 'belum');
  t.paths[seg.key] = { line: encode([[-6.2, 106.8], [-6.3, 106.9]]), m: 20000, src: 'valhalla' };
  assert.equal(m.routeState(t), 'rute');
  assert.equal(m.legDistance(t).total, 20000);
  t.legs.pergi[1].mode = 'motor';
  assert.equal(m.routeState(t), 'belum');
});

test('helper points are not places or stops, and survive cleaning', () => {
  const t = trip([pt(-6.2, 106.8), pt(-6.25, 106.85, { via: true, mode: 'mobil' }), pt(-6.3, 106.9, { mode: 'mobil' })]);
  const clean = m.cleanTrip(t);
  assert.equal(clean.legs.pergi.length, 3);
  assert.equal(clean.legs.pergi[1].type, 'bantu');
  assert.equal(m.allPoints(clean).length, 2);
});

test('a v1 trip stays manual and keeps its straight distance', () => {
  const old = m.cleanTrip({ id: 'a', startDate: '2026-12-20', legs: { pergi: [pt(-6.2, 106.8), pt(-6.9, 107.6)], pulang: [] } });
  assert.equal(old.srm, false);
  assert.equal(m.routeState(old), 'manual');
  assert.ok(m.legDistance(old).total > 100000);
});

test('reversing keeps each segment mode', () => {
  const back = m.reverseLeg(m.typePoints([pt(1, 1), pt(2, 2, { mode: 'motor' }), pt(3, 3, { mode: 'lrt' })]));
  assert.deepEqual(back.map((p) => p.mode), ['', 'lrt', 'motor']);
});

test('rail routing on the shipped data follows real track', () => {
  const graph = buildGraph(JSON.parse(readFileSync(new URL('../data/rail-id.json', import.meta.url))));
  const lrt = routeRail(graph, [-6.2644, 107.0219], [-6.2431, 106.8561], [1, 3]);
  assert.ok(lrt.m > 14000 && lrt.m < 24000, String(lrt.m));
  assert.ok(lrt.line.length > 30);
  assert.throws(() => routeRail(graph, [-8.65, 115.2], [-8.7, 115.25], [0]), /Ga ada rel/);
});

test('arc starts and ends on the given points', () => {
  const line = arc([0, 0], [10, 10]);
  assert.deepEqual(line[0], [0, 0]);
  assert.deepEqual(line.at(-1), [10, 10]);
});

test('masked slides cut the route around the start point', () => {
  const p = { id: 'p', name: 'Uji', start: '2026-12-14', end: '2027-01-10' };
  const home = pt(-6.2, 106.8, { label: 'Rumah Rahasia' });
  const t = trip([home, pt(-6.9, 107.6, { mode: 'mobil', label: 'Braga' })], { srm: false });
  t.legs.pergi = m.typePoints([home, pt(-6.55, 107.2), pt(-6.9, 107.6, { label: 'Braga' })]);
  const slides = buildSlides(p, [t], home, { mask: true });
  assert.ok(!JSON.stringify(slides).includes('Rumah Rahasia'));
  const lines = slides.find((s) => s.replay).replay.flatMap((r) => r.pieces.flatMap((x) => x.line));
  assert.ok(lines.every(([lat, lng]) => m.haversine({ lat, lng }, home) > 600));
});
