// IndexedDB storage plus an in-memory copy that the views read from.
import { PRESET_PERIOD, cleanPeriod, cleanTrip, cleanPoint, cleanProfile, isId } from './model.js';

const DB_NAME = 'liburans';
const STORES = ['periods', 'trips', 'files', 'meta'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
let db;

export const state = { periods: [], trips: [], home: null, profile: { name: '', avatar: '' }, broken: 0, lastBackup: 0, changedAt: 0 };

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      for (const name of STORES) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(stores, mode, work) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const out = work((name) => t.objectStore(name));
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Penyimpanan dibatalkan'));
  });
}

const getAll = (name) => tx([name], 'readonly', (s) => s(name).getAll());
const get = (name, id) => tx([name], 'readonly', (s) => s(name).get(id));
const put = (name, value) => tx([name], 'readwrite', (s) => { s(name).put(value); });
const del = (name, id) => tx([name], 'readwrite', (s) => { s(name).delete(id); });

export const getMeta = async (id) => (await get('meta', id))?.value;
export const setMeta = (id, value) => put('meta', { id, value });

async function reload() {
  const [periods, trips] = await Promise.all([getAll('periods'), getAll('trips')]);
  state.periods = periods.map(cleanPeriod).filter(Boolean).sort((a, b) => b.start.localeCompare(a.start));
  state.trips = trips.map(cleanTrip).filter(Boolean);
  // Damaged records stay in the database; they are only left out of the views.
  state.broken = periods.length + trips.length - state.periods.length - state.trips.length;
  state.home = cleanPoint(await getMeta('home'));
  state.profile = cleanProfile(await getMeta('profile'));
  state.lastBackup = (await getMeta('lastBackup')) || 0;
  state.changedAt = (await getMeta('changedAt')) || 0;
}

export async function init() {
  db = await open();
  if (!(await getMeta('seeded'))) {
    await put('periods', PRESET_PERIOD);
    await setMeta('seeded', true);
  }
  await reload();
  await removeOrphanFiles();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}

async function touched() {
  await setMeta('changedAt', Date.now());
  await reload();
}

export async function savePeriod(period) {
  await put('periods', period);
  await touched();
}

export async function deletePeriod(id) {
  await del('periods', id);
  await touched();
}

export async function saveTrip(trip) {
  await put('trips', trip);
  await touched();
}

export async function deleteTrip(id) {
  await del('trips', id);
  await touched();
}

export async function setHome(point) {
  await setMeta('home', point);
  state.home = point;
}

export async function setProfile(profile) {
  state.profile = cleanProfile(profile);
  await setMeta('profile', state.profile);
  await setMeta('changedAt', Date.now());
}

export async function saveFile(blob) {
  const id = newId();
  await put('files', { id, blob });
  return id;
}

export const getFile = async (id) => (await get('files', id))?.blob || null;

// Files no trip and no draft points to. Runs at start so "undo delete" keeps its photos.
async function removeOrphanFiles() {
  const used = new Set((await getAll('trips')).flatMap((t) => (t.photos || []).map((f) => f.id)));
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith('liburans-draft-')) continue;
    try { for (const f of JSON.parse(localStorage.getItem(key)).photos || []) used.add(f.id); } catch { /* unreadable draft */ }
  }
  const keys = await tx(['files'], 'readonly', (s) => s('files').getAllKeys());
  for (const k of keys) if (!used.has(k)) await del('files', k);
}

/* ---------- backup ---------- */

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

export async function exportData() {
  const files = [];
  for (const t of state.trips) {
    for (const f of t.photos) {
      const blob = await getFile(f.id);
      if (blob) files.push({ id: f.id, data: await toDataUrl(blob) });
    }
  }
  return { app: 'liburans', version: 2, exportedAt: new Date().toISOString(), periods: state.periods, trips: state.trips, home: state.home, profile: state.profile, files };
}

export async function markBackup() {
  state.lastBackup = Date.now();
  await setMeta('lastBackup', state.lastBackup);
}

function dataUrlToBlob(url) {
  const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(typeof url === 'string' ? url : '');
  if (!m || !IMAGE_TYPES.includes(m[1])) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

// Validates everything before anything is written.
export function parseBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('File ini bukan JSON yang valid.'); }
  if (!raw || raw.app !== 'liburans' || ![1, 2].includes(raw.version) || !Array.isArray(raw.periods) || !Array.isArray(raw.trips)) {
    throw new Error('File ini bukan backup liburans.');
  }
  const periods = raw.periods.map(cleanPeriod).filter(Boolean);
  const trips = raw.trips.map(cleanTrip).filter(Boolean);
  const files = (Array.isArray(raw.files) ? raw.files : [])
    .map((f) => ({ id: f?.id, blob: dataUrlToBlob(f?.data) }))
    .filter((f) => isId(f.id) && f.blob);
  const skipped = raw.periods.length - periods.length + raw.trips.length - trips.length;
  return { periods, trips, files, home: cleanPoint(raw.home), profile: cleanProfile(raw.profile), skipped };
}

export async function restore(data, mode) {
  await tx(STORES, 'readwrite', (s) => {
    if (mode === 'replace') { s('periods').clear(); s('trips').clear(); s('files').clear(); s('meta').delete('home'); }
    data.periods.forEach((p) => s('periods').put(p));
    data.trips.forEach((t) => s('trips').put(t));
    data.files.forEach((f) => s('files').put(f));
    if (data.profile?.name && (mode === 'replace' || !state.profile.name)) s('meta').put({ id: 'profile', value: data.profile });
    if (data.home && (mode === 'replace' || !state.home)) s('meta').put({ id: 'home', value: data.home });
  });
  await touched();
}
