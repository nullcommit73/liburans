// The game-style shell: map, HUD, dock, slide-in panel and a hash router.
import { h, fill, reducedMotion } from './util.js';
import { init, state, setProfile, getMeta, setMeta } from './store.js';
import { todayJakarta, periodStatus, wrappedWindow, diffDays, formatDate, formatDistance, legDistance, tripSegments, routeState, MODES } from './model.js';
import { initStage, stageMap, setScene, tripRoutes, badge, refit, theme } from './stage.js';
import { icon } from './icons.js';
import { sfx, isMuted, setMuted } from './sound.js';
import { periodView, periodFormView, periodListView } from './views/period.js';
import { tripFormView } from './views/trip-form.js';
import { tripView } from './views/trip-detail.js';
import { exploreView } from './views/explore.js';
import { dataView } from './views/data.js';
import { tripListView, wrappedListView, profileView, helpView } from './views/pages.js';
import { wrappedView } from './wrapped.js';

const routes = [
  [/^\/$/, null, 'Peta', 'peta'],
  [/^\/trip$/, tripListView, 'Daftar trip', 'trip'],
  [/^\/trip-baru$/, tripFormView, 'Catat trip', 'trip'],
  [/^\/trip\/([\w-]+)$/, tripView, 'Trip', 'trip'],
  [/^\/trip\/([\w-]+)\/edit$/, tripFormView, 'Edit trip', 'trip'],
  [/^\/kalender$/, exploreView, 'Kalender', 'trip'],
  [/^\/periode$/, periodListView, 'Periode liburan', 'periode'],
  [/^\/periode-baru$/, periodFormView, 'Periode baru', 'periode'],
  [/^\/periode\/([\w-]+)$/, periodView, 'Periode', 'periode'],
  [/^\/periode\/([\w-]+)\/edit$/, periodFormView, 'Edit periode', 'periode'],
  [/^\/wrapped$/, wrappedListView, 'Wrapped', 'wrapped'],
  [/^\/wrapped\/([\w-]+)$/, wrappedView, 'Wrapped', 'wrapped'],
  [/^\/data$/, dataView, 'Data & backup', 'data'],
  [/^\/bantuan$/, helpView, 'Cara pakai', ''],
  [/^\/profil$/, profileView, 'Profil', '']
];

const $ = (id) => document.getElementById(id);
const main = $('main');
const panel = $('panel');
const title = $('panel-title');
let cleanups = [];
let started = false;
const filter = { period: '', hidden: new Set() };

/* ---------- home map ---------- */

function homeScene() {
  const trips = state.trips.filter((t) => !filter.period || t.periodId === filter.period);
  const shown = trips.map((t) => {
    if (!filter.hidden.size) return t;
    // Filtering by mode keeps only the matching segments of each trip.
    return { ...t, paths: Object.fromEntries(Object.entries(t.paths || {}).filter(([key]) => !filter.hidden.has(key.split(':')[0]))) };
  });
  setScene({ routes: shown.flatMap(tripRoutes), markers: shown.map((t) => badge(t, () => { location.hash = `#/trip/${t.id}`; })).filter(Boolean) });
}

/* ---------- HUD ---------- */

function hud() {
  const today = todayJakarta();
  const current = state.periods.find((p) => periodStatus(p) === 'sedang berlangsung')
    || state.periods.find((p) => wrappedWindow(p).state === 'open')
    || [...state.periods].reverse().find((p) => periodStatus(p) === 'akan datang');
  const km = state.trips.reduce((n, t) => n + legDistance(t).total, 0);
  const name = state.profile.name || 'Traveler';

  fill($('profile'),
    h('span', { class: 'avatar' }, state.profile.avatar ? h('img', { src: state.profile.avatar, alt: '' }) : name[0].toUpperCase()),
    h('span', { class: 'who' },
      h('strong', {}, name),
      h('span', { class: 'coin' }, icon('route'), formatDistance(km)),
      h('span', { class: 'muted' }, `${state.trips.length} trip`)));

  let line = formatDate(today, { day: 'numeric', month: 'short', year: 'numeric' });
  let chip = null;
  if (current) {
    const status = periodStatus(current);
    chip = status === 'sedang berlangsung' ? `Hari ${diffDays(current.start, today) + 1}/${diffDays(current.start, current.end) + 1} · ${current.name}`
      : status === 'akan datang' ? `${diffDays(today, current.start)} hari lagi · ${current.name}` : `Wrapped kebuka · ${current.name}`;
  }
  fill($('date'), h('span', { class: 'clock' }, icon('calendar'), line), chip && h('a', { class: 'bonus', href: status(current) }, chip));

  const manual = state.trips.filter((t) => routeState(t) === 'manual');
  const open = state.periods.find((p) => wrappedWindow(p).state === 'open' && state.trips.some((t) => t.periodId === p.id));
  const stale = state.trips.length && state.changedAt > state.lastBackup && Date.now() - state.lastBackup > 3 * 86400000;
  const notice = state.broken ? ['broken', `${state.broken} data rusak ga ditampilin. Datanya belum dihapus.`, 'Lihat', '#/data']
    : open ? ['wrapped', `Wrapped ${open.name} udah kebuka!`, 'Tonton', `#/wrapped/${open.id}`]
      : manual.length ? ['srm', `${manual.length} trip masih garis manual.`, 'Pindah ke SRM', `#/trip/${manual[0].id}/edit?srm=1`]
        : stale ? ['backup', 'Ada data yang belum dibackup.', 'Backup', '#/data']
          : !state.trips.length ? ['start', 'Peta masih kosong. Catat trip pertama!', 'Gas', '#/trip-baru'] : null;
  const box = $('notice');
  const dismissed = sessionStorage.getItem('liburans-dismissed');
  box.hidden = !notice || dismissed === notice[0];
  if (!box.hidden) {
    fill(box, h('p', {}, notice[1]), h('a', { class: 'btn small accent', href: notice[3] }, notice[2]),
      h('button', { type: 'button', class: 'round small', 'aria-label': 'Tutup pemberitahuan', onclick: () => { sessionStorage.setItem('liburans-dismissed', notice[0]); box.hidden = true; } }, icon('close')));
  }

  const counts = { trip: manual.length, wrapped: state.periods.filter((p) => wrappedWindow(p).state === 'open').length };
  for (const link of $('dock').querySelectorAll('a')) {
    const badgeEl = link.querySelector('.count');
    const n = counts[link.dataset.tab] || 0;
    badgeEl.textContent = n;
    badgeEl.hidden = !n;
  }
}

const status = (p) => (wrappedWindow(p).state === 'open' ? `#/wrapped/${p.id}` : `#/periode/${p.id}`);

/* ---------- filter popup ---------- */

function paintFilter() {
  const used = [...new Set(state.trips.flatMap(tripSegments).map((s) => s.mode).filter((m) => MODES[m]))];
  fill($('filter'),
    h('label', {}, 'Periode',
      h('select', { value: filter.period, onchange: (e) => { filter.period = e.target.value; homeScene(); } },
        h('option', { value: '' }, 'Semua'), state.periods.map((p) => h('option', { value: p.id }, p.name)))),
    used.length ? h('fieldset', {}, h('legend', {}, 'Moda'), used.map((m) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: !filter.hidden.has(m), onchange: (e) => { if (e.target.checked) filter.hidden.delete(m); else filter.hidden.add(m); homeScene(); } }),
      MODES[m].label))) : h('p', { class: 'muted' }, 'Filter moda muncul setelah ada rute.'));
}

/* ---------- router ---------- */

function render() {
  cleanups.forEach((f) => f());
  cleanups = [];
  const [path, search = ''] = (location.hash.slice(1) || '/').split('?');
  const found = routes.find(([re]) => re.test(path));
  fill(main);
  main.scrollTop = 0;
  $('filter').hidden = true;
  const [re, view, name, tab] = found || [/.*/, (root) => { root.append(h('p', {}, 'Halaman ga ada.'), h('a', { class: 'btn', href: '#/' }, 'Balik ke peta')); }, 'Ga ketemu', ''];
  document.title = `${name} · liburans`;
  title.textContent = name;
  for (const link of $('dock').querySelectorAll('a')) {
    if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  panel.hidden = !view || view === wrappedView;
  if (path.startsWith('/trip-baru') || path.endsWith('/edit')) panel.dataset.size = 'half';
  hud();
  // Every page starts from the whole map; views that need something else redraw it.
  if (view !== wrappedView) homeScene();
  if (!view) return;
  view(main, path.match(re).slice(1), cleanups, new URLSearchParams(search));
  if (started && view !== wrappedView) main.focus({ preventScroll: true });
  started = true;
}

/* ---------- chrome ---------- */

const dark = matchMedia('(prefers-color-scheme: dark)');
let drawn = '';
function applyTheme() {
  // Dark is the default look; the saved choice wins.
  const next = localStorage.getItem('liburans-theme') || 'dark';
  document.documentElement.dataset.theme = next;
  fill($('theme'), icon(next === 'dark' ? 'sun' : 'moon'));
  $('theme').setAttribute('aria-label', next === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap');
  document.querySelector('meta[name=theme-color]').content = next === 'dark' ? '#18222d' : '#aed3e6';
  if (drawn && drawn !== next) stageMap()?.setTheme(next);
  drawn = next;
}

function paintMute() {
  fill($('mute'), icon(isMuted() ? 'mute' : 'sound'));
  $('mute').setAttribute('aria-pressed', String(isMuted()));
}

function chrome() {
  $('theme').addEventListener('click', () => { localStorage.setItem('liburans-theme', theme() === 'dark' ? 'light' : 'dark'); applyTheme(); });
  $('mute').addEventListener('click', () => { setMuted(!isMuted()); paintMute(); });
  dark.addEventListener('change', applyTheme);
  paintMute();
  for (const el of document.querySelectorAll('[data-icon]')) el.prepend(icon(el.dataset.icon));
  $('zoom-in').addEventListener('click', () => stageMap()?.map.zoomIn());
  $('zoom-out').addEventListener('click', () => stageMap()?.map.zoomOut());
  $('filter-btn').addEventListener('click', () => {
    const box = $('filter');
    box.hidden = !box.hidden;
    $('filter-btn').setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) { paintFilter(); if (location.hash && location.hash !== '#/') location.hash = '#/'; }
  });
  $('panel-close').addEventListener('click', () => { location.hash = '#/'; });
  $('grab').addEventListener('click', () => {
    const order = ['half', 'full', 'peek'];
    panel.dataset.size = order[(order.indexOf(panel.dataset.size) + 1) % order.length];
    setTimeout(refit, 320);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden && !document.querySelector('dialog[open]')) location.hash = '#/';
  });
  document.addEventListener('click', (e) => { if (e.target.closest('.btn, .dock a, .round, .icon, .tabs button')) sfx('click'); });
  window.addEventListener('profile', hud);
  document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); (panel.hidden ? $('dock').querySelector('a') : main).focus(); });
}

async function onboarding() {
  if (await getMeta('onboarded')) return;
  await setMeta('onboarded', true);
  if (state.profile.name) return;
  const input = h('input', { type: 'text', maxlength: '24', placeholder: 'Nama panggilan', 'aria-label': 'Nama panggilan' });
  const dialog = h('dialog', { class: 'dialog' },
    h('h2', {}, 'Selamat datang di liburans'),
    h('p', {}, 'Catat trip liburanmu di peta. Rutenya ngikutin jalan dan rel, dan setelah liburan ada Wrapped-nya.'),
    input,
    h('ol', {}, h('li', {}, 'Tambah titik lewat cari atau ketuk peta.'), h('li', {}, 'Pencet "Gas convert rute".'), h('li', {}, 'Simpan, lalu tunggu Wrapped.')),
    h('div', { class: 'row end' },
      h('a', { class: 'btn ghost', href: '#/bantuan', onclick: () => dialog.close() }, 'Panduan lengkap'),
      h('button', { type: 'button', class: 'btn accent', onclick: () => dialog.close() }, 'Mulai')));
  dialog.addEventListener('close', async () => {
    if (input.value.trim()) { await setProfile({ ...state.profile, name: input.value }); hud(); }
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
}

function hideLoader() {
  const loader = $('loader');
  if (!loader) return;
  loader.classList.add('done');
  setTimeout(() => loader.remove(), reducedMotion() ? 0 : 450);
}

applyTheme();
chrome();
init().then(async () => {
  const view = initStage($('map'));
  window.addEventListener('hashchange', render);
  render();
  // Show the map once its first frame is ready, but never wait longer than this.
  const wait = new Promise((r) => { if (view) view.map.once('load', r); else r(); setTimeout(r, 3500); });
  await wait;
  hideLoader();
  onboarding();
}).catch((err) => {
  console.error(err);
  hideLoader();
  panel.hidden = false;
  title.textContent = 'Penyimpanan ga bisa dibuka';
  fill(main, h('p', {}, 'Browser ini nolak penyimpanan lokal. Coba di luar mode privat, terus muat ulang.'));
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
