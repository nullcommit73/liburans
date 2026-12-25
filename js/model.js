// Domain rules. Pure functions only, so they can be tested with Node.

export const APP_TZ = 'Asia/Jakarta';
export const ZONES = { WIB: 7, WITA: 8, WIT: 9 };
export const PERIOD_TYPES = {
  akhir_tahun: 'Libur Akhir Tahun',
  naik_kelas: 'Libur Naik Kelas',
  lainnya: 'Libur Lainnya'
};
export const SAME_PLACE_METERS = 200;
export const WRAPPED_DAYS = 14;

// Seeded once, at the owner's request, for this season only. Users may edit or delete it.
export const PRESET_PERIOD = {
  id: 'preset-akhir-tahun-2026',
  type: 'akhir_tahun',
  name: 'Libur Akhir Tahun',
  description: '',
  start: '2026-12-14',
  end: '2027-01-10',
  createdAt: 0
};

/* ---------- dates: always "YYYY-MM-DD" strings, arithmetic in UTC ---------- */

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isTime(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function addDays(s, n) {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function diffDays(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

export function todayJakarta(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TZ, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function formatDate(s, opts = { day: 'numeric', month: 'long', year: 'numeric' }) {
  return new Intl.DateTimeFormat('id-ID', { ...opts, timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'));
}

export function formatRange(a, b) {
  if (!b || a === b) return formatDate(a);
  return `${formatDate(a)} – ${formatDate(b)}`;
}

/* ---------- periods ---------- */

export function validatePeriod(p) {
  const errors = {};
  if (!PERIOD_TYPES[p.type]) errors.type = 'Pilih jenis liburan.';
  if (p.type === 'lainnya' && !String(p.name || '').trim()) errors.name = 'Isi nama periode.';
  if (!isDate(p.start)) errors.start = 'Isi tanggal mulai.';
  if (!isDate(p.end)) errors.end = 'Isi tanggal selesai.';
  if (isDate(p.start) && isDate(p.end) && p.start > p.end) errors.end = 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
  return errors;
}

export function periodStatus(p, today = todayJakarta()) {
  if (today < p.start) return 'akan datang';
  if (today > p.end) return 'selesai';
  return 'sedang berlangsung';
}

export function inRange(date, p) {
  return date >= p.start && date <= p.end;
}

export function periodsForDate(date, periods) {
  return isDate(date) ? periods.filter((p) => inRange(date, p)) : [];
}

export function overlapping(period, periods) {
  return periods.filter((p) => p.id !== period.id && p.start <= period.end && period.start <= p.end);
}

// A trip counts for a period only if it was assigned to it AND it departs inside the range.
export function tripPeriod(trip, periods) {
  const p = periods.find((x) => x.id === trip.periodId);
  return p && inRange(trip.startDate, p) ? p : null;
}

export function tripsOfPeriod(period, trips) {
  return trips
    .filter((t) => t.periodId === period.id && inRange(t.startDate, period))
    .sort(byDate);
}

export function byDate(a, b) {
  return (a.startDate + (a.startTime || '99')).localeCompare(b.startDate + (b.startTime || '99')) || a.createdAt - b.createdAt;
}

/* ---------- wrapped window ---------- */

export function wrappedWindow(period, today = todayJakarta()) {
  const opens = addDays(period.end, 1);
  const last = addDays(period.end, WRAPPED_DAYS);
  const state = today < opens ? 'locked' : today > last ? 'expired' : 'open';
  return { opens, last, state, daysToOpen: Math.max(0, diffDays(today, opens)), daysLeft: state === 'open' ? diffDays(today, last) + 1 : 0 };
}

/* ---------- geometry ---------- */

export function haversine(a, b) {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(points) {
  let m = 0;
  for (let i = 1; i < points.length; i++) m += haversine(points[i - 1], points[i]);
  return m;
}

export function formatDistance(m) {
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  return `${km.toLocaleString('id-ID', { maximumFractionDigits: km < 100 ? 1 : 0 })} km`;
}

export function legDistance(trip) {
  const pergi = pathLength(trip.legs.pergi);
  const pulang = pathLength(trip.legs.pulang);
  return { pergi, pulang, total: pergi + pulang };
}

export function allPoints(trip) {
  return [...trip.legs.pergi, ...trip.legs.pulang];
}

// Point type follows its position: departure, stops, destination.
export function typePoints(points) {
  return points.map((p, i) => ({
    ...p,
    order: i + 1,
    type: i === 0 ? 'keberangkatan' : i === points.length - 1 ? 'tujuan' : 'perhentian'
  }));
}

export function reverseLeg(points) {
  return typePoints(points.slice().reverse());
}

/* ---------- time ---------- */

// Minutes between departure and arrival, or null when the data is not enough.
export function tripDuration(t) {
  if (!isTime(t.startTime) || !isTime(t.endTime) || !isDate(t.startDate)) return null;
  const stamp = (date, time, zone) => Date.parse(`${date}T${time}:00Z`) - (ZONES[zone] ?? 7) * 3600000;
  const mins = (stamp(t.endDate || t.startDate, t.endTime, t.endZone) - stamp(t.startDate, t.startTime, t.startZone)) / 60000;
  return mins > 0 ? mins : null;
}

export function formatDuration(mins) {
  if (mins == null) return '';
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = Math.round(mins % 60);
  return [d && `${d} hari`, h && `${h} jam`, m && `${m} menit`].filter(Boolean).join(' ') || '0 menit';
}

export function validateTrip(t, periods) {
  const errors = {};
  if (!String(t.title || '').trim()) errors.title = 'Isi judul perjalanan.';
  if (!isDate(t.startDate)) errors.startDate = 'Pilih tanggal berangkat.';
  if (t.endDate && !isDate(t.endDate)) errors.endDate = 'Tanggal pulang tidak valid.';
  if (isDate(t.startDate) && isDate(t.endDate) && t.endDate < t.startDate) errors.endDate = 'Tanggal pulang tidak boleh sebelum berangkat.';
  if (t.legs.pergi.length < 2) errors.points = 'Rute pergi butuh titik keberangkatan dan minimal satu tujuan.';
  if (t.legs.pulang.length === 1) errors.points = 'Rute pulang butuh minimal dua titik, atau kosongkan.';
  if (isTime(t.startTime) && isTime(t.endTime) && isDate(t.startDate) && !errors.endDate && tripDuration(t) == null) {
    errors.endTime = 'Jam tiba lebih awal dari jam berangkat. Kalau lewat tengah malam, isi tanggal pulang.';
  }
  const matches = periodsForDate(t.startDate, periods);
  if (matches.length > 1 && !matches.some((p) => p.id === t.periodId) && t.periodId !== '') {
    errors.periodId = 'Tanggal ini masuk beberapa periode. Pilih salah satu.';
  }
  return errors;
}

/* ---------- statistics ---------- */

// Start points are the saved home, or, without one, each trip's first departure.
export function startPoints(trips, home) {
  if (home) return [home];
  return trips.map((t) => t.legs.pergi[0]).filter(Boolean);
}

export function nearAny(point, list, meters = SAME_PLACE_METERS) {
  return list.some((h) => haversine(point, h) <= meters);
}

export function clusterPlaces(trips, home) {
  const starts = startPoints(trips, home);
  const places = [];
  for (const t of trips) {
    for (const p of allPoints(t)) {
      if (nearAny(p, starts)) continue;
      let c = places.find((x) => haversine(x, p) <= SAME_PLACE_METERS);
      if (!c) places.push((c = { lat: p.lat, lng: p.lng, label: p.label, admin: p.admin || null, trips: new Set() }));
      c.trips.add(t.id);
    }
  }
  return places.map((c) => ({ ...c, visits: c.trips.size }));
}

export function activeDates(trips, period) {
  const set = new Set();
  for (const t of trips) {
    const end = t.endDate || t.startDate;
    for (let d = t.startDate; d <= end && d <= period.end; d = addDays(d, 1)) {
      if (d >= period.start) set.add(d);
    }
  }
  return [...set].sort();
}

function maxBy(list, score) {
  let best = null;
  for (const item of list) if (!best || score(item) > score(best)) best = item;
  return best;
}

export function computeStats(period, allTrips, home) {
  const trips = tripsOfPeriod(period, allTrips);
  const places = clusterPlaces(trips, home);
  const distance = trips.reduce((s, t) => {
    const d = legDistance(t);
    return { pergi: s.pergi + d.pergi, pulang: s.pulang + d.pulang, total: s.total + d.total };
  }, { pergi: 0, pulang: 0, total: 0 });
  const durations = trips.map(tripDuration).filter((x) => x != null);

  const perDay = {};
  for (const t of trips) perDay[t.startDate] = (perDay[t.startDate] || 0) + 1;
  const busiest = maxBy(Object.entries(perDay), (e) => e[1]);

  const top = maxBy(places, (p) => p.visits);
  const regions = (key) => [...new Set(trips.flatMap(allPoints).map((p) => p.admin && p.admin[key]).filter(Boolean))].sort();

  return {
    trips,
    totalTrips: trips.length,
    activeDates: activeDates(trips, period),
    places,
    stops: trips.reduce((n, t) => n + allPoints(t).filter((p) => p.type === 'perhentian').length, 0),
    distance,
    durationTotal: durations.length ? durations.reduce((a, b) => a + b, 0) : null,
    durationCount: durations.length,
    longest: maxBy(trips, (t) => legDistance(t).total),
    mostPoints: maxBy(trips, (t) => allPoints(t).length),
    busiest: busiest && busiest[1] > 1 ? { date: busiest[0], count: busiest[1] } : null,
    first: trips[0] || null,
    last: trips[trips.length - 1] || null,
    topPlace: top && top.visits > 1 ? top : null,
    favorites: trips.filter((t) => t.favorite),
    stories: trips.filter((t) => t.story || t.notes),
    photos: trips.flatMap((t) => (t.photos || []).filter((f) => f.kind === 'foto').map((f) => ({ ...f, trip: t }))),
    gps: trips.flatMap((t) => (t.photos || []).filter((f) => f.kind === 'gps').map((f) => ({ ...f, trip: t }))),
    cities: regions('kota'),
    provinces: regions('provinsi')
  };
}

export function personalTitle(stats) {
  if (stats.provinces.length > 1) return `Melintasi ${stats.provinces.length} provinsi`;
  if (stats.cities.length > 1) return `Singgah di ${stats.cities.length} kota dan kabupaten`;
  if (stats.cities.length === 1) return `Jejak di ${stats.cities[0]}`;
  return `${stats.totalTrips} perjalanan tercatat`;
}

/* ---------- validation of stored or imported records ---------- */

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
export const isId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);

export function cleanPoint(p) {
  if (!p || !num(p.lat, -90, 90) || !num(p.lng, -180, 180)) return null;
  const admin = p.admin && typeof p.admin === 'object' ? { kota: str(p.admin.kota, 120), provinsi: str(p.admin.provinsi, 120) } : null;
  return { label: str(p.label, 160) || 'Titik', lat: p.lat, lng: p.lng, admin };
}

export function cleanPeriod(p) {
  if (!p || !isId(p.id) || Object.keys(validatePeriod(p)).length) return null;
  return {
    id: p.id, type: p.type, name: str(p.name, 80).trim() || PERIOD_TYPES[p.type],
    description: str(p.description, 500), start: p.start, end: p.end, createdAt: Number(p.createdAt) || 0
  };
}

export function cleanTrip(t) {
  if (!t || !isId(t.id) || !isDate(t.startDate) || !t.legs) return null;
  const leg = (l) => typePoints((Array.isArray(l) ? l : []).map(cleanPoint).filter(Boolean));
  const zone = (z) => (ZONES[z] ? z : 'WIB');
  return {
    id: t.id,
    title: str(t.title, 120) || 'Tanpa judul',
    startDate: t.startDate,
    endDate: isDate(t.endDate) && t.endDate >= t.startDate ? t.endDate : '',
    periodId: isId(t.periodId) ? t.periodId : '',
    startTime: isTime(t.startTime) ? t.startTime : '',
    startZone: zone(t.startZone),
    endTime: isTime(t.endTime) ? t.endTime : '',
    endZone: zone(t.endZone),
    story: str(t.story, 4000),
    notes: str(t.notes, 2000),
    transport: str(t.transport, 200),
    favorite: t.favorite === true,
    legs: { pergi: leg(t.legs.pergi), pulang: leg(t.legs.pulang) },
    photos: (Array.isArray(t.photos) ? t.photos : [])
      .filter((f) => f && isId(f.id))
      .map((f) => ({ id: f.id, kind: f.kind === 'gps' ? 'gps' : 'foto', caption: str(f.caption, 200) })),
    createdAt: Number(t.createdAt) || 0,
    updatedAt: Number(t.updatedAt) || 0
  };
}
