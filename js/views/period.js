import { h, field, showErrors, ask, toast, fill } from '../util.js';
import {
  PERIOD_TYPES, validatePeriod, overlapping, computeStats, formatDistance, formatDuration, inRange,
  periodsForDate, tripPeriod, formatDate
} from '../model.js';
import { state, savePeriod, deletePeriod, saveTrip, newId } from '../store.js';
import { setScene, tripRoutes, badge } from '../stage.js';
import { periodStatus } from '../model.js';
import { statusTag, tripList, wrappedCard, periodRange } from './common.js';

export function periodListView(root) {
  root.append(
    h('p', {}, h('a', { class: 'btn accent', href: '#/periode-baru' }, 'Tambah periode')),
    state.periods.length
      ? h('ul', { class: 'logs' }, state.periods.map((p) => h('li', {},
        h('a', { class: 'log', href: `#/periode/${p.id}` },
          h('span', { class: 'log-date' }, formatDate(p.start, { month: 'short', year: '2-digit' })),
          h('span', { class: 'log-main' },
            h('strong', {}, p.name),
            h('span', { class: 'muted' }, `${periodRange(p)} · ${state.trips.filter((t) => t.periodId === p.id && inRange(t.startDate, p)).length} trip · ${periodStatus(p)}`))))))
      : h('p', { class: 'empty' }, 'Belum ada periode.'));
}

export function periodView(root, [id]) {
  const period = state.periods.find((p) => p.id === id);
  if (!period) { root.append(h('p', { class: 'empty' }, 'Periodenya ga ketemu.')); return; }
  const stats = computeStats(period, state.trips, state.home);

  const facts = [
    ['Trip', stats.totalTrips],
    ['Hari aktif', stats.activeDates.length],
    ['Lokasi', stats.places.length],
    [stats.estimated ? 'Jarak (sebagian perkiraan)' : 'Jarak rute', stats.totalTrips ? formatDistance(stats.distance.total) : '-'],
    ['Durasi', stats.durationTotal == null ? 'belum ada jam' : formatDuration(stats.durationTotal)]
  ];

  root.append(
    h('header', { class: 'page-head' },
      statusTag(period),
      h('h2', { class: 'big' }, period.name),
      h('p', { class: 'hero-range' }, periodRange(period)),
      period.description && h('p', {}, period.description),
      h('div', { class: 'row' },
        h('a', { class: 'btn accent', href: `#/trip-baru?periode=${period.id}` }, 'Catat trip'),
        h('a', { class: 'btn ghost', href: `#/periode/${period.id}/edit` }, 'Ubah'),
        h('button', {
          type: 'button', class: 'btn ghost',
          onclick: async () => {
            const ok = await ask('Hapus periode ini?', 'Trip ga ikut kehapus, hanya menjadi tanpa periode.', [{ label: 'Hapus periode', value: true, kind: 'danger' }]);
            if (!ok) return;
            await deletePeriod(period.id);
            toast('Periode dihapus.');
            location.hash = '#/';
          }
        }, 'Hapus'))),
    wrappedCard(period),
    h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    h('section', {}, h('h2', {}, 'Trip'), tripList(stats.trips, 'Belum ada trip di periode ini.')));

  setScene({ routes: stats.trips.flatMap(tripRoutes), markers: stats.trips.map((t) => badge(t, () => { location.hash = `#/trip/${t.id}`; })).filter(Boolean) });
}

export function periodFormView(root, [id]) {
  const existing = state.periods.find((p) => p.id === id);
  if (id && !existing) { root.append(h('p', { class: 'empty' }, 'Periodenya ga ketemu.')); return; }
  const data = existing ? { ...existing } : { id: newId(), type: 'lainnya', name: '', description: '', start: '', end: '', createdAt: Date.now() };

  const overlapNote = h('p', { class: 'notice', hidden: true });
  const checkOverlap = () => {
    const others = data.start && data.end && data.start <= data.end ? overlapping(data, state.periods) : [];
    overlapNote.hidden = !others.length;
    overlapNote.textContent = others.length
      ? `Tanggalnya tumpang tindih dengan ${others.map((p) => p.name).join(', ')}. Boleh disimpan, periode tiap trip dipilih sendiri.`
      : '';
  };
  const bind = (key) => (e) => { data[key] = e.target.value; checkOverlap(); };

  const nameInput = h('input', { type: 'text', maxlength: '80', value: data.name, oninput: bind('name') });
  const form = h('form', { class: 'form', novalidate: true },
    field('Jenis liburan', h('select', {
      value: data.type,
      onchange: (e) => {
        const wasDefault = !data.name || Object.values(PERIOD_TYPES).includes(data.name);
        data.type = e.target.value;
        if (wasDefault) { data.name = data.type === 'lainnya' ? '' : PERIOD_TYPES[data.type]; nameInput.value = data.name; }
      }
    }, Object.entries(PERIOD_TYPES).map(([v, l]) => h('option', { value: v }, l))), { id: 'type' }),
    field('Nama periode', nameInput, { id: 'name', hint: 'Wajib untuk Libur Lainnya.' }),
    field('Keterangan (opsional)', h('textarea', { rows: '2', maxlength: '500', value: data.description, oninput: bind('description') }), { id: 'description' }),
    h('div', { class: 'grid2' },
      field('Tanggal mulai', h('input', { type: 'date', value: data.start, oninput: bind('start') }), { id: 'start' }),
      field('Tanggal selesai', h('input', { type: 'date', value: data.end, oninput: bind('end') }), { id: 'end' })),
    overlapNote,
    h('div', { class: 'row end' },
      h('a', { class: 'btn ghost', href: existing ? `#/periode/${existing.id}` : '#/' }, 'Batal'),
      h('button', { type: 'submit', class: 'btn accent' }, 'Simpan periode')));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (data.type !== 'lainnya' && !data.name.trim()) data.name = PERIOD_TYPES[data.type];
    const errors = validatePeriod(data);
    showErrors(form, errors);
    if (Object.keys(errors).length) return;
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    data.name = data.name.trim();

    if (existing) {
      const leaving = state.trips.filter((t) => t.periodId === data.id && !inRange(t.startDate, data));
      if (leaving.length) {
        const ok = await ask('Ada trip di luar tanggal baru',
          `${leaving.length} trip ga lagi dihitung di periode ini (${leaving.map((t) => formatDate(t.startDate)).join(', ')}).`,
          [{ label: 'Simpan', value: true }]);
        if (!ok) { button.disabled = false; return; }
      }
    }
    await savePeriod(data);

    const loose = state.trips.filter((t) => !tripPeriod(t, state.periods) && periodsForDate(t.startDate, [data]).length);
    if (loose.length) {
      const ok = await ask('Masukkan trip lama?', `${loose.length} trip tanpa periode ada di rentang tanggal ini.`, [{ label: 'Masukkan', value: true }]);
      if (ok) for (const t of loose) await saveTrip({ ...t, periodId: data.id });
    }
    toast('Periode disimpan.');
    location.hash = `#/periode/${data.id}`;
  });

  fill(root, form);
  checkOverlap();
}
