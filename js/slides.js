// Turns statistics into slide content. The screen and the image export both read this.
import {
  formatRange, formatDate, formatDistance, formatDuration, legDistance, allPoints, personalTitle, nearAny, startPoints, computeStats
} from './model.js';

// With mask on, departure or home points lose their name, region and position.
export function buildSlides(period, trips, home, { mask = false } = {}) {
  const real = computeStats(period, trips, home);
  if (!real.totalTrips) return [];
  const hidden = mask ? startPoints(real.trips, home) : [];
  const secret = (p) => mask && nearAny(p, hidden);
  const name = (p) => (secret(p) ? 'Titik awal' : p.label);
  const visible = (points) => points.filter((p) => !secret(p));

  // Region lists come from the visible points only.
  const regions = (key) => [...new Set(real.trips.flatMap(allPoints).filter((p) => !secret(p)).map((p) => p.admin?.[key]).filter(Boolean))].sort();
  const s = { ...real, cities: regions('kota'), provinces: regions('provinsi') };
  const routes = s.trips.flatMap((t) => ['pergi', 'pulang'].map((leg) => ({ leg, points: visible(t.legs[leg]) }))).filter((r) => r.points.length);
  const routeText = (t) => `${name(t.legs.pergi[0])} → ${name(t.legs.pergi.at(-1))}`;
  const range = formatRange(period.start, period.end);
  const slides = [];
  const push = (slide) => slides.push(slide);

  push({ key: 'cover', kicker: period.name, title: personalTitle(s), sub: range });

  const numbers = [
    { value: s.totalTrips, label: 'perjalanan' },
    { value: s.activeDates.length, label: 'hari di jalan' },
    { value: s.places.length, label: 'lokasi' },
    { value: s.stops, label: 'perhentian' }
  ];
  if (s.distance.total > 0) numbers.push({ value: formatDistance(s.distance.total), label: 'jarak garis lurus' });
  if (s.durationTotal != null) numbers.push({ value: formatDuration(s.durationTotal), label: `durasi dari ${s.durationCount} perjalanan` });
  push({ key: 'angka', kicker: 'Ringkasan', title: 'Sepanjang liburan', numbers });

  if (routes.length) {
    const lines = [];
    if (s.provinces.length) lines.push({ text: s.provinces.join(', '), sub: 'provinsi' });
    if (s.cities.length) lines.push({ text: s.cities.join(', '), sub: 'kota dan kabupaten' });
    push({ key: 'peta', kicker: 'Peta', title: 'Jejakmu', map: routes, lines });
  }

  const routeLines = [];
  if (s.longest && legDistance(s.longest).total > 0) {
    routeLines.push({ text: s.longest.title, sub: `rute terpanjang, ${formatDistance(legDistance(s.longest).total)}` });
  }
  if (s.distance.pergi > 0) routeLines.push({ text: formatDistance(s.distance.pergi), sub: 'total jarak pergi' });
  if (s.distance.pulang > 0) routeLines.push({ text: formatDistance(s.distance.pulang), sub: 'total jarak pulang' });
  if (s.mostPoints) routeLines.push({ text: s.mostPoints.title, sub: `titik terbanyak, ${allPoints(s.mostPoints).length} titik` });
  push({ key: 'rute', kicker: 'Rute', title: 'Arah berlayar', lines: routeLines });
  push({
    key: 'daftar', kicker: 'Daftar pelayaran', title: 'Semua perjalanan',
    lines: s.trips.map((t) => ({ text: t.title, sub: `${formatDate(t.startDate)} · ${routeText(t)}` }))
  });

  const time = [{ text: formatDate(s.first.startDate), sub: 'perjalanan pertama' }];
  if (s.last.id !== s.first.id) time.push({ text: formatDate(s.last.startDate), sub: 'perjalanan terakhir' });
  if (s.busiest) time.push({ text: formatDate(s.busiest.date), sub: `hari paling aktif, ${s.busiest.count} perjalanan` });
  const clocked = s.trips.filter((t) => t.startTime).map((t) => ({ t: t.startTime, z: t.startZone })).sort((a, b) => a.t.localeCompare(b.t));
  if (clocked.length) time.push({ text: `${clocked[0].t} ${clocked[0].z}`, sub: 'jam berangkat paling pagi' });
  if (s.durationTotal != null) time.push({ text: formatDuration(s.durationTotal), sub: 'total durasi tercatat' });
  push({ key: 'waktu', kicker: 'Waktu', title: 'Kapan kamu jalan', lines: time });

  const marks = s.favorites.map((t) => ({ text: t.title, sub: 'favorit pilihanmu' }));
  if (s.topPlace && !secret(s.topPlace)) marks.push({ text: s.topPlace.label, sub: `paling sering didatangi, ${s.topPlace.visits} perjalanan` });
  // Private notes are never used here, only the trip story.
  for (const t of s.trips.filter((x) => x.story).slice(0, 4)) {
    marks.push({ text: t.story.length > 160 ? `${t.story.slice(0, 157).trim()}...` : t.story, sub: `dari cerita "${t.title}"` });
  }
  if (marks.length) push({ key: 'momen', kicker: 'Momen', title: 'Yang kamu tandai', lines: marks });

  const caption = (f) => ({ id: f.id, caption: f.caption || f.trip.title });
  const chosen = [...s.photos].sort((a, b) => Number(b.trip.favorite) - Number(a.trip.favorite));
  if (chosen.length) push({ key: 'foto', kicker: 'Foto', title: 'Potongan perjalanan', photos: chosen.slice(0, 6).map(caption) });
  if (s.gps.length) push({ key: 'speedo', kicker: 'GPS Speedometer', title: 'Lampiran perjalanan', photos: s.gps.slice(0, 4).map(caption) });

  push({
    key: 'tutup', kicker: range, title: 'Sampai liburan berikutnya',
    sub: `${s.totalTrips} perjalanan di ${period.name} sudah masuk buku catatan.`
  });
  return slides;
}
