import { h, field, showErrors, toast, fill, ask } from '../util.js';
import { validateTrip, periodsForDate, tripDuration, formatDuration, cleanTrip, ZONES, formatRange } from '../model.js';
import { state, saveTrip, saveFile, newId } from '../store.js';
import { preparePhoto, preparePng } from '../images.js';
import { routeEditor } from './route-editor.js';
import { storedImage } from './common.js';

const blank = () => ({
  id: newId(), title: '', startDate: '', endDate: '', periodId: null, startTime: '', startZone: 'WIB', endTime: '', endZone: 'WIB',
  story: '', notes: '', transport: '', favorite: false, legs: { pergi: [], pulang: [] }, photos: [], createdAt: Date.now()
});

export function tripFormView(root, [id], cleanups, query) {
  const existing = state.trips.find((t) => t.id === id);
  if (id && !existing) { root.append(h('p', { class: 'empty' }, 'Perjalanan tidak ditemukan.')); return; }
  const draftKey = `liburans-draft-${id || 'baru'}`;
  const source = existing ? structuredClone(existing) : blank();

  let data = source;
  let restored = false;
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey));
    if (draft?.legs) { data = { ...source, ...draft }; restored = true; }
  } catch { /* unreadable draft */ }
  const wanted = query.get('periode');
  // A trip that had no period to join stays automatic, so a new date can match one.
  if (data.periodId === '' && !periodsForDate(data.startDate, state.periods).length) data.periodId = null;

  let timer;
  let done = false;
  const writeDraft = () => {
    if (done) return;
    try { localStorage.setItem(draftKey, JSON.stringify(data)); } catch { /* storage full */ }
  };
  const save = () => { clearTimeout(timer); timer = setTimeout(writeDraft, 400); };
  let dirty = restored;
  const changed = () => { dirty = true; save(); };
  cleanups.push(() => { clearTimeout(timer); if (dirty) writeDraft(); });
  const flush = () => { if (dirty) writeDraft(); };
  window.addEventListener('pagehide', flush);
  cleanups.push(() => window.removeEventListener('pagehide', flush));

  const periodBox = h('div');
  const durationNote = h('p', { class: 'hint', 'aria-live': 'polite' });
  const photoBox = h('ul', { class: 'thumbs' });

  function renderPeriod() {
    const matches = periodsForDate(data.startDate, state.periods);
    if (!matches.some((p) => p.id === data.periodId) && data.periodId !== '') {
      const preferred = matches.find((p) => p.id === wanted);
      data.periodId = preferred ? preferred.id : matches.length === 1 ? matches[0].id : null;
    }
    const hint = !data.startDate ? 'Pilih tanggal berangkat dulu.'
      : !matches.length ? 'Tanggal ini di luar semua periode. Perjalanan disimpan tanpa periode.'
        : matches.length > 1 ? 'Tanggal ini masuk beberapa periode.' : '';
    fill(periodBox, field('Periode liburan', h('select', {
      value: data.periodId ?? 'pilih',
      onchange: (e) => { data.periodId = e.target.value === 'pilih' ? null : e.target.value; changed(); }
    },
    matches.length > 1 && h('option', { value: 'pilih' }, 'Pilih periode'),
    matches.map((p) => h('option', { value: p.id }, `${p.name} (${formatRange(p.start, p.end)})`)),
    h('option', { value: '' }, 'Tanpa periode')), { id: 'periodId', hint }));
    // With no match the only option is "Tanpa periode"; keep the data "automatic" so a later date can match.
    if (!matches.length) periodBox.querySelector('select').value = '';
  }

  function renderDuration() {
    const mins = tripDuration(data);
    durationNote.textContent = mins == null ? 'Durasi muncul kalau jam berangkat dan jam tiba terisi.' : `Durasi: ${formatDuration(mins)}`;
  }

  const bind = (key, after) => (e) => {
    data[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    after?.();
    changed();
  };
  const input = (key, type, extra = {}, after) => h('input', { type, value: data[key], oninput: bind(key, after), ...extra });
  const zoneSelect = (key, label) => h('select', { value: data[key], 'aria-label': label, onchange: bind(key, renderDuration) },
    Object.keys(ZONES).map((z) => h('option', { value: z }, z)));
  const onDate = () => { renderPeriod(); renderDuration(); };

  function renderPhotos() {
    fill(photoBox, data.photos.map((f, i) => h('li', {},
      storedImage(f.id, f.caption || (f.kind === 'gps' ? 'Tangkapan GPS Speedometer' : `Foto ${i + 1}`), cleanups),
      f.kind === 'gps' && h('span', { class: 'tag' }, 'Speedometer'),
      h('input', { type: 'text', maxlength: '200', value: f.caption, placeholder: 'Keterangan', 'aria-label': `Keterangan gambar ${i + 1}`, oninput: (e) => { f.caption = e.target.value; changed(); } }),
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => { data.photos.splice(i, 1); renderPhotos(); changed(); } }, 'Hapus'))));
  }

  const busy = h('p', { class: 'hint', 'aria-live': 'polite' });
  let pending = 0;
  async function addFiles(files, kind) {
    pending++;
    busy.textContent = 'Menyimpan gambar...';
    for (const file of files) {
      try {
        const blob = kind === 'gps' ? await preparePng(file) : await preparePhoto(file);
        data.photos.push({ id: await saveFile(blob), kind, caption: '' });
      } catch (err) {
        toast(err.name === 'QuotaExceededError' ? 'Penyimpanan penuh. Gambar tidak tersimpan.' : err.message);
      }
    }
    if (--pending === 0) busy.textContent = '';
    renderPhotos();
    changed();
  }
  const picker = (label, accept, kind) => {
    const inputEl = h('input', { type: 'file', accept, multiple: true, onchange: async (e) => { await addFiles([...e.target.files], kind); e.target.value = ''; } });
    return field(label, inputEl, { id: `photos-${kind}` });
  };

  const form = h('form', { class: 'form', novalidate: true },
    restored && h('div', { class: 'notice' },
      h('p', {}, 'Draf yang belum disimpan sudah dipulihkan.'),
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => { done = true; localStorage.removeItem(draftKey); window.dispatchEvent(new HashChangeEvent('hashchange')); } }, 'Buang draf')),
    field('Judul perjalanan', input('title', 'text', { maxlength: '120' }), { id: 'title' }),
    h('div', { class: 'grid2' },
      field('Tanggal berangkat', input('startDate', 'date', {}, onDate), { id: 'startDate' }),
      field('Tanggal pulang (opsional)', input('endDate', 'date', {}, renderDuration), { id: 'endDate', hint: 'Isi kalau lebih dari satu hari.' })),
    periodBox,
    h('fieldset', {},
      h('legend', {}, 'Rute'),
      h('div', { 'data-field': 'points' }, h('p', { class: 'error', role: 'alert' })),
      routeEditor(data.legs, changed, cleanups)),
    h('details', { open: !!(data.startTime || data.endTime || data.transport || data.story || data.notes || data.photos.length) },
      h('summary', {}, 'Jam, cerita, dan foto (opsional)'),
      h('div', { class: 'grid2' },
        field('Jam berangkat', h('div', { class: 'time' }, input('startTime', 'time', { 'aria-label': 'Jam berangkat' }, renderDuration), zoneSelect('startZone', 'Zona waktu berangkat')), { id: 'startTime' }),
        field('Jam tiba', h('div', { class: 'time' }, input('endTime', 'time', { 'aria-label': 'Jam tiba' }, renderDuration), zoneSelect('endZone', 'Zona waktu tiba')), { id: 'endTime' })),
      durationNote,
      field('Transportasi', input('transport', 'text', { maxlength: '200' }), { id: 'transport' }),
      field('Cerita perjalanan', h('textarea', { rows: '4', maxlength: '4000', value: data.story, oninput: bind('story') }), { id: 'story' }),
      field('Catatan pribadi', h('textarea', { rows: '2', maxlength: '2000', value: data.notes, oninput: bind('notes') }), { id: 'notes', hint: 'Tidak ikut tampil di rekap dan ekspor.' }),
      picker('Foto perjalanan', 'image/*', 'foto'),
      picker('Gambar GPS Speedometer (PNG)', 'image/png', 'gps'),
      busy,
      photoBox),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: data.favorite, onchange: bind('favorite') }), 'Tandai sebagai perjalanan favorit'),
    h('div', { class: 'row end sticky' },
      h('button', {
        type: 'button', class: 'btn ghost',
        onclick: async () => {
          if (dirty && !(await ask('Buang isian ini?', 'Draf yang belum disimpan akan dihapus.', [{ label: 'Buang', value: true, kind: 'danger' }]))) return;
          done = true;
          localStorage.removeItem(draftKey);
          location.hash = existing ? `#/trip/${existing.id}` : '#/';
        }
      }, 'Batal'),
      h('button', { type: 'submit', class: 'btn accent' }, 'Simpan perjalanan')));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pending) { toast('Tunggu gambar selesai disimpan.'); return; }
    const errors = validateTrip(data, state.periods);
    showErrors(form, errors);
    if (Object.keys(errors).length) return;
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    try {
      const clean = cleanTrip({ ...data, periodId: data.periodId || '', title: data.title.trim(), updatedAt: Date.now() });
      await saveTrip(clean);
      done = true;
      localStorage.removeItem(draftKey);
      toast('Perjalanan disimpan.');
      location.hash = `#/trip/${clean.id}`;
    } catch {
      button.disabled = false;
      toast('Gagal menyimpan. Penyimpanan browser mungkin penuh.');
    }
  });

  root.append(h('h1', {}, existing ? 'Ubah perjalanan' : 'Catat perjalanan'), form);
  renderPeriod();
  renderDuration();
  renderPhotos();
}
