import { h } from '../util.js';
import { periodStatus, todayJakarta, wrappedWindow, tripsOfPeriod, byDate, formatDate, diffDays } from '../model.js';
import { state } from '../store.js';
import { statusTag, tripList, wrappedCard, periodRange } from './common.js';

function focusPeriod() {
  const by = (fn) => state.periods.find(fn);
  return by((p) => wrappedWindow(p).state === 'open')
    || by((p) => periodStatus(p) === 'sedang berlangsung')
    || [...state.periods].reverse().find((p) => periodStatus(p) === 'akan datang')
    || state.periods[0];
}

function backupNotice() {
  if (!state.trips.length || state.changedAt <= state.lastBackup) return null;
  if (state.lastBackup && Date.now() - state.lastBackup < 3 * 86400000) return null;
  return h('div', { class: 'notice' },
    h('p', {}, state.lastBackup ? 'Ada perubahan yang belum dicadangkan.' : 'Data baru ada di perangkat ini. Buat cadangan supaya tidak hilang.'),
    h('a', { class: 'btn small', href: '#/data' }, 'Cadangkan'));
}

export function homeView(root) {
  const current = focusPeriod();
  const recent = [...state.trips].sort(byDate).reverse().slice(0, 5);
  let hero;

  if (current) {
    const count = tripsOfPeriod(current, state.trips).length;
    const status = periodStatus(current);
    const today = todayJakarta();
    const line = status === 'sedang berlangsung'
      ? `Hari ke-${diffDays(current.start, today) + 1} dari ${diffDays(current.start, current.end) + 1}. ${count} perjalanan tercatat.`
      : status === 'akan datang'
        ? `Mulai ${diffDays(today, current.start)} hari lagi.`
        : `Sudah selesai. ${count} perjalanan tercatat.`;
    hero = h('section', { class: 'hero' },
      h('div', {},
        statusTag(current),
        h('h1', {}, current.name),
        h('p', { class: 'hero-range' }, periodRange(current)),
        h('p', {}, line),
        h('div', { class: 'row' },
          h('a', { class: 'btn accent', href: '#/trip-baru' }, 'Catat perjalanan'),
          h('a', { class: 'btn ghost', href: `#/periode/${current.id}` }, 'Lihat periode'))),
      wrappedCard(current));
  } else {
    hero = h('section', { class: 'hero' },
      h('div', {},
        h('h1', {}, 'Belum ada periode liburan'),
        h('p', {}, 'Buat periode dulu. Perjalanan juga bisa dicatat tanpa periode.'),
        h('div', { class: 'row' },
          h('a', { class: 'btn accent', href: '#/periode-baru' }, 'Buat periode'),
          h('a', { class: 'btn ghost', href: '#/trip-baru' }, 'Catat perjalanan'))));
  }

  if (!state.trips.length) {
    hero.firstElementChild.append(h('p', { class: 'hint' }, 'liburans menyimpan perjalanan liburanmu di peta, lalu merangkumnya setelah periode selesai.'));
  }

  root.append(
    state.broken ? h('div', { class: 'notice' }, h('p', {}, `${state.broken} data rusak tidak ditampilkan. Data itu belum dihapus.`)) : '',
    backupNotice() || '',
    hero,
    h('section', {},
      h('h2', {}, 'Catatan terbaru'),
      tripList(recent, 'Belum ada perjalanan. Catatan pertama akan muncul di sini.')),
    h('section', {},
      h('div', { class: 'row between' }, h('h2', {}, 'Periode liburan'), h('a', { class: 'btn small', href: '#/periode-baru' }, 'Tambah periode')),
      state.periods.length
        ? h('ul', { class: 'logs' }, state.periods.map((p) => h('li', {},
          h('a', { class: 'log', href: `#/periode/${p.id}` },
            h('span', { class: 'log-date' }, formatDate(p.start, { month: 'short', year: '2-digit' })),
            h('span', { class: 'log-main' },
              h('strong', {}, p.name),
              h('span', { class: 'muted' }, `${periodRange(p)} · ${tripsOfPeriod(p, state.trips).length} perjalanan`)),
            statusTag(p)))))
        : h('p', { class: 'empty' }, 'Belum ada periode.')));
}
