// Turns statistics into slide content. The story screen and the image export both read this.
import {
  formatRange, formatDate, formatDistance, formatDuration, legDistance, allPoints, personalTitle, nearAny, startPoints,
  computeStats, tripSegments, segLine, MODES, LEGACY_COLOR
} from './model.js';

const HIDE_RADIUS = 600; // meters of route cut away around a masked start point

// A trip as coloured pieces, with anything close to a masked point removed.
export function tripPieces(trip, hidden = []) {
  const pieces = [];
  for (const seg of tripSegments(trip)) {
    const color = MODES[seg.mode]?.color || LEGACY_COLOR;
    let run = [];
    const flush = () => { if (run.length > 1) pieces.push({ color, line: run }); run = []; };
    for (const [lat, lng] of segLine(seg)) {
      if (hidden.length && nearAny({ lat, lng }, hidden, HIDE_RADIUS)) flush();
      else run.push([lat, lng]);
    }
    flush();
  }
  return pieces;
}

// With mask on, departure or home points lose their name, region and position.
export function buildSlides(period, trips, home, { mask = false } = {}) {
  const real = computeStats(period, trips, home);
  if (!real.totalTrips) return [];
  const hidden = mask ? startPoints(real.trips, home) : [];
  const secret = (p) => mask && nearAny(p, hidden);
  const name = (p) => (secret(p) ? 'Titik awal' : p.label);

  // Region lists come from the visible points only.
  const regions = (key) => [...new Set(real.trips.flatMap(allPoints).filter((p) => !secret(p)).map((p) => p.admin?.[key]).filter(Boolean))].sort();
  const s = { ...real, cities: regions('kota'), provinces: regions('provinsi') };
  const replay = s.trips.map((t) => ({ title: t.title, date: formatDate(t.startDate), pieces: tripPieces(t, hidden) })).filter((r) => r.pieces.length);
  const routeText = (t) => `${name(t.legs.pergi[0])} ke ${name(t.legs.pergi.at(-1))}`;
  const range = formatRange(period.start, period.end);
  const slides = [];
  const push = (slide) => slides.push(slide);

  push({ key: 'cover', kicker: period.name, title: personalTitle(s), sub: range });

  const numbers = [
    { value: s.totalTrips, label: 'trip' },
    { value: s.activeDates.length, label: 'hari di jalan' },
    { value: s.places.length, label: 'tempat' },
    { value: s.stops, label: 'perhentian' }
  ];
  if (s.durationTotal != null) numbers.push({ value: formatDuration(s.durationTotal), label: `di jalan, dari ${s.durationCount} trip` });
  push({ key: 'angka', kicker: 'Hitungan liburan', title: 'Segini banyaknya', numbers });

  if (s.distance.total > 0) {
    push({
      key: 'jarak', kicker: 'Jarak tempuh', title: formatDistance(s.distance.total),
      sub: s.estimated ? 'Sebagian masih perkiraan garis lurus.' : 'Dihitung dari rute yang kamu lewati.'
    });
  }
  if (s.modes.length) {
    const top = s.modes[0];
    push({
      key: 'moda', kicker: 'Tunggangan utama', title: MODES[top.mode].short,
      bars: s.modes.slice(0, 6).map((m) => ({ label: MODES[m.mode].short, value: formatDistance(m.m), share: m.m / top.m, color: MODES[m.mode].color }))
    });
  }
  if (replay.length) {
    const lines = [];
    if (s.provinces.length) lines.push({ text: s.provinces.join(', '), sub: 'provinsi' });
    if (s.cities.length) lines.push({ text: s.cities.join(', '), sub: 'kota dan kabupaten' });
    push({ key: 'peta', kicker: 'Putar ulang', title: 'Jejak liburanmu', replay, lines });
  }

  if (s.longest && legDistance(s.longest).total > 0) {
    push({
      key: 'rute', kicker: 'Trip paling jauh', title: s.longest.title, sub: routeText(s.longest),
      lines: [{ text: formatDistance(legDistance(s.longest).total), sub: formatDate(s.longest.startDate) }]
    });
  }
  push({
    key: 'daftar', kicker: 'Semua trip', title: 'Satu per satu',
    lines: s.trips.map((t) => ({ text: t.title, sub: `${formatDate(t.startDate)} · ${routeText(t)}` }))
  });

  const time = [{ text: formatDate(s.first.startDate), sub: 'trip pertama' }];
  if (s.last.id !== s.first.id) time.push({ text: formatDate(s.last.startDate), sub: 'trip terakhir' });
  if (s.busiest) time.push({ text: formatDate(s.busiest.date), sub: `hari paling rame, ${s.busiest.count} trip` });
  const clocked = s.trips.filter((t) => t.startTime).map((t) => ({ t: t.startTime, z: t.startZone })).sort((a, b) => a.t.localeCompare(b.t));
  if (clocked.length) time.push({ text: `${clocked[0].t} ${clocked[0].z}`, sub: 'berangkat paling pagi' });
  push({ key: 'waktu', kicker: 'Waktu', title: 'Kapan kamu jalan', lines: time });

  const marks = s.favorites.map((t) => ({ text: t.title, sub: 'favorit kamu' }));
  if (s.topPlace && !secret(s.topPlace)) marks.push({ text: s.topPlace.label, sub: `paling sering didatangi, ${s.topPlace.visits} trip` });
  // Private notes are never used here, only the trip story.
  for (const t of s.trips.filter((x) => x.story).slice(0, 4)) {
    marks.push({ text: t.story.length > 160 ? `${t.story.slice(0, 157).trim()}...` : t.story, sub: `dari cerita "${t.title}"` });
  }
  if (marks.length) push({ key: 'momen', kicker: 'Momen', title: 'Yang kamu tandain', lines: marks });

  const caption = (f) => ({ id: f.id, caption: f.caption || f.trip.title });
  const chosen = [...s.photos].sort((a, b) => Number(b.trip.favorite) - Number(a.trip.favorite));
  if (chosen.length) push({ key: 'foto', kicker: 'Foto', title: 'Potongan trip', photos: chosen.slice(0, 6).map(caption) });
  if (s.gps.length) push({ key: 'speedo', kicker: 'GPS Speedometer', title: 'Bukti ngebutnya', photos: s.gps.slice(0, 4).map(caption) });

  push({
    key: 'tutup', kicker: range, title: 'Sampai liburan berikutnya',
    sub: `${s.totalTrips} trip di ${period.name} udah masuk catatan.`
  });
  return slides;
}
