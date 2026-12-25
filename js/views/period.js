import { h, field, showErrors, ask, toast, fill } from '../util.js';
import {
  PERIOD_TYPES, validatePeriod, overlapping, computeStats, formatDistance, formatDuration, inRange,
  periodsForDate, tripPeriod, allPoints, formatDate
} from '../model.js';
import { state, savePeriod, deletePeriod, saveTrip, newId } from '../store.js';
import { createMap, drawLeg, fitPoints } from '../map.js';
import { statusTag, tripList, wrappedCard, periodRange } from './common.js';

export function periodView(root, [id], cleanups) {
  const period = state.periods.find((p) => p.id === id);
  if (!period) { root.append(h('p', { class: 'empty' }, 'Periode tidak ditemukan.')); return; }
  const stats = computeStats(period, state.trips, state.home);
  const mapBox = h('div');

  const facts = [
    ['Perjalanan', stats.totalTrips],
    ['Hari aktif', stats.activeDates.length],
    ['Lokasi', stats.places.length],
    ['Jarak garis lurus', stats.totalTrips ? formatDistance(stats.distance.total) : '-'],
    ['Durasi', stats.durationTotal == null ? 'belum ada jam' : formatDuration(stats.durationTotal)]
  ];

  root.append(
    h('header', { class: 'page-head' },
      statusTag(period),
      h('h1', {}, period.name),
      h('p', { class: 'hero-range' }, periodRange(period)),
      period.description && h('p', {}, period.description),
      h('div', { class: 'row' },
        h('a', { class: 'btn accent', href: `#/trip-baru?periode=${period.id}` }, 'Catat perjalanan'),
        h('a', { class: 'btn ghost', href: `#/periode/${period.id}/edit` }, 'Ubah'),
        h('button', {
          type: 'button', class: 'btn ghost',
          onclick: async () => {
            const ok = await ask('Hapus periode ini?', 'Perjalanan tidak ikut terhapus, hanya menjadi tanpa periode.', [{ label: 'Hapus periode', value: true, kind: 'danger' }]);
            if (!ok) return;
            await deletePeriod(period.id);
            toast('Periode dihapus.');
            location.hash = '#/';
          }
        }, 'Hapus'))),
    wrappedCard(period),
    h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    h('section', {}, h('h2', {}, 'Peta periode'), mapBox),
    h('section', {}, h('h2', {}, 'Perjalanan'), tripList(stats.trips, 'Belum ada perjalanan di periode ini.')));

  const view = createMap(mapBox);
  cleanups.push(view.destroy);
  for (const t of stats.trips) {
    drawLeg(view.layer, t.legs.pergi, 'pergi');
    drawLeg(view.layer, t.legs.pulang, 'pulang', { markers: false });
  }
  fitPoints(view.map, stats.trips.flatMap(allPoints));
}

export function periodFormView(root, [id]) {
  const existing = state.periods.find((p) => p.id === id);
  if (id && !existing) { root.append(h('p', { class: 'empty' }, 'Periode tidak ditemukan.')); return; }
  const data = existing ? { ...existing } : { id: newId(), type: 'lainnya', name: '', description: '', start: '', end: '', createdAt: Date.now() };

  const overlapNote = h('p', { class: 'notice', hidden: true });
  const checkOverlap = () => {
    const others = data.start && data.end && data.start <= data.end ? overlapping(data, state.periods) : [];
    overlapNote.hidden = !others.length;
    overlapNote.textContent = others.length
      ? `Tanggalnya tumpang tindih dengan ${others.map((p) => p.name).join(', ')}. Boleh disimpan, periode tiap perjalanan dipilih sendiri.`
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
        const ok = await ask('Ada perjalanan di luar tanggal baru',
          `${leaving.length} perjalanan tidak lagi dihitung di periode ini (${leaving.map((t) => formatDate(t.startDate)).join(', ')}).`,
          [{ label: 'Simpan', value: true }]);
        if (!ok) { button.disabled = false; return; }
      }
    }
    await savePeriod(data);

    const loose = state.trips.filter((t) => !tripPeriod(t, state.periods) && periodsForDate(t.startDate, [data]).length);
    if (loose.length) {
      const ok = await ask('Masukkan perjalanan lama?', `${loose.length} perjalanan tanpa periode ada di rentang tanggal ini.`, [{ label: 'Masukkan', value: true }]);
      if (ok) for (const t of loose) await saveTrip({ ...t, periodId: data.id });
    }
    toast('Periode disimpan.');
    location.hash = `#/periode/${data.id}`;
  });

  fill(root, h('h1', {}, existing ? 'Ubah periode' : 'Periode baru'), form);
  checkOverlap();
}
