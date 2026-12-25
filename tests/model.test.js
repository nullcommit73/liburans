import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';

const period = (start, end, id = 'p1') => ({ id, type: 'lainnya', name: 'Uji', start, end });
const pt = (lat, lng, label = 'x') => ({ lat, lng, label });
const trip = (over = {}) => ({
  id: 't1', title: 'Uji', startDate: '2026-12-20', endDate: '', periodId: 'p1', startTime: '', endTime: '',
  startZone: 'WIB', endZone: 'WIB', createdAt: 1, photos: [],
  legs: { pergi: m.typePoints([pt(-6.2, 106.8), pt(-6.9, 107.6)]), pulang: [] }, ...over
});

test('period validation: same day ok, reversed and impossible dates rejected', () => {
  assert.deepEqual(m.validatePeriod(period('2026-12-20', '2026-12-20')), {});
  assert.ok(m.validatePeriod(period('2026-12-21', '2026-12-20')).end);
  assert.ok(m.validatePeriod(period('2026-02-30', '2026-03-02')).start);
  assert.ok(m.validatePeriod({ ...period('2026-01-01', '2026-01-02'), name: ' ' }).name);
});

test('range is inclusive and crosses the new year', () => {
  const p = period('2026-12-14', '2027-01-10');
  for (const d of ['2026-12-14', '2026-12-31', '2027-01-01', '2027-01-10']) assert.equal(m.inRange(d, p), true, d);
  for (const d of ['2026-12-13', '2027-01-11']) assert.equal(m.inRange(d, p), false, d);
});

test('overlap: a trip counts once, in the chosen period', () => {
  const a = period('2026-12-14', '2026-12-25', 'a');
  const b = period('2026-12-20', '2027-01-05', 'b');
  assert.equal(m.overlapping(a, [a, b]).length, 1);
  const t = trip({ periodId: 'b' });
  assert.equal(m.tripsOfPeriod(a, [t]).length, 0);
  assert.equal(m.tripsOfPeriod(b, [t]).length, 1);
  assert.ok(m.validateTrip(trip({ periodId: undefined }), [a, b]).periodId);
});

test('moving period dates drops trips outside and keeps the assignment', () => {
  const t = trip();
  assert.equal(m.tripsOfPeriod(period('2026-12-21', '2026-12-30'), [t]).length, 0);
  assert.equal(m.tripsOfPeriod(period('2026-12-20', '2026-12-30'), [t]).length, 1);
});

test('wrapped opens the day after and lasts 14 calendar days', () => {
  const p = m.PRESET_PERIOD;
  assert.equal(m.wrappedWindow(p, '2027-01-10').state, 'locked');
  assert.deepEqual([m.wrappedWindow(p, '2027-01-11').state, m.wrappedWindow(p, '2027-01-11').daysLeft], ['open', 14]);
  assert.equal(m.wrappedWindow(p, '2027-01-24').state, 'open');
  assert.equal(m.wrappedWindow(p, '2027-01-25').state, 'expired');
  assert.equal(m.wrappedWindow({ ...p, end: '2027-01-20' }, '2027-01-25').state, 'open');
});

test('today follows Asia/Jakarta, not UTC', () => {
  assert.equal(m.todayJakarta(new Date('2027-01-10T16:59:59Z')), '2027-01-10');
  assert.equal(m.todayJakarta(new Date('2027-01-10T17:00:00Z')), '2027-01-11');
});

test('duration: zones, midnight, missing data', () => {
  assert.equal(m.tripDuration(trip({ startTime: '08:00', endTime: '10:35' })), 155);
  assert.equal(m.tripDuration(trip({ startTime: '08:00', endTime: '11:00', endZone: 'WITA' })), 120);
  assert.equal(m.tripDuration(trip({ startTime: '23:00', endTime: '01:00', endDate: '2026-12-21' })), 120);
  assert.equal(m.tripDuration(trip({ startTime: '23:00', endTime: '01:00' })), null);
  assert.equal(m.tripDuration(trip({ startTime: '08:00' })), null);
  assert.ok(m.validateTrip(trip({ startTime: '23:00', endTime: '01:00' }), []).endTime);
  assert.equal(m.formatDuration(155), '2 jam 35 menit');
});

test('distance and units', () => {
  const d = m.haversine(pt(-6.1754, 106.8272), pt(-6.9175, 107.6191));
  assert.ok(d > 110000 && d < 125000, String(d));
  assert.equal(m.formatDistance(450.4), '450 m');
  assert.match(m.formatDistance(12345), /^12,3 km$/);
  assert.equal(m.pathLength([pt(0, 0)]), 0);
});

test('stats: start points excluded, 200 m merge, days clipped to the period', () => {
  const p = period('2026-12-14', '2026-12-21');
  const home = pt(-6.2, 106.8, 'Rumah');
  const dest = pt(-6.9, 107.6, 'Braga');
  const near = pt(-6.9009, 107.6, 'Braga dekat');
  const t1 = trip({ endDate: '2026-12-23', legs: { pergi: m.typePoints([home, dest]), pulang: m.typePoints([dest, home]) } });
  const t2 = trip({ id: 't2', legs: { pergi: m.typePoints([home, near]), pulang: [] } });
  const s = m.computeStats(p, [t1, t2], home);
  assert.equal(s.places.length, 1);
  assert.equal(s.topPlace.visits, 2);
  assert.deepEqual(s.activeDates, ['2026-12-20', '2026-12-21']);
  assert.ok(s.distance.pulang > 0 && s.distance.total > s.distance.pergi);
  assert.equal(s.durationTotal, null);
});

test('stats with no trips invent nothing', () => {
  const s = m.computeStats(period('2026-01-01', '2026-01-02'), [], null);
  assert.equal(s.totalTrips, 0);
  assert.equal(s.longest, null);
  assert.equal(s.busiest, null);
  assert.equal(s.topPlace, null);
});

test('reverse leg retypes points', () => {
  const back = m.reverseLeg(m.typePoints([pt(1, 1, 'a'), pt(2, 2, 'b'), pt(3, 3, 'c')]));
  assert.deepEqual(back.map((p) => [p.label, p.type]), [['c', 'keberangkatan'], ['b', 'perhentian'], ['a', 'tujuan']]);
});

test('damaged records are rejected or repaired', () => {
  assert.equal(m.cleanPeriod({ id: 'x', type: 'lainnya', name: 'a', start: 'kemarin', end: '2026-01-01' }), null);
  assert.equal(m.cleanTrip({ id: '../x', startDate: '2026-01-01', legs: {} }), null);
  const t = m.cleanTrip({ id: 'ok', startDate: '2026-01-01', legs: { pergi: [pt(999, 0), pt(1, 1)] }, favorite: 'yes' });
  assert.equal(t.legs.pergi.length, 1);
  assert.equal(t.favorite, false);
});
