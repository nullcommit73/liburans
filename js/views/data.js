import { h, toast, ask, download, field } from '../util.js';
import { todayJakarta, formatDate } from '../model.js';
import { state, exportData, markBackup, parseBackup, restore, setHome } from '../store.js';

const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export function dataView(root) {
  async function backup(e) {
    e.target.disabled = true;
    try {
      const data = await exportData();
      download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `liburans-backup-${todayJakarta()}.json`);
      await markBackup();
      toast('File backup dibuat. Simpan di tempat yang aman.');
      rerender();
    } catch {
      toast('Gagal membuat backup.');
      e.target.disabled = false;
    }
  }

  async function importFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 200 * 1024 * 1024) { toast('File lebih besar dari 200 MB.'); return; }
    try {
      const data = parseBackup(await file.text());
      const mode = await ask('Pulihkan backup',
        `${data.periods.length} periode, ${data.trips.length} perjalanan, ${data.files.length} gambar.`
        + (data.skipped ? ` ${data.skipped} data rusak dilewati.` : '')
        + ' Gabung: data dengan ID sama ditimpa. Ganti: data sekarang dihapus dulu.',
        [{ label: 'Gabung', value: 'merge' }, { label: 'Ganti semua', value: 'replace', kind: 'danger' }]);
      if (!mode) return;
      await restore(data, mode);
      toast('Data dipulihkan.');
      rerender();
    } catch (err) {
      toast(err.message || 'File tidak bisa dibaca.');
    }
  }

  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const lastBackup = state.lastBackup
    ? `Backup terakhir: ${formatDate(todayJakarta(new Date(state.lastBackup)))}.`
    : 'Belum pernah backup.';

  root.append(
    h('h1', {}, 'Data'),
    h('section', {},
      h('h2', {}, 'Backup'),
      h('p', {}, `${state.periods.length} periode dan ${state.trips.length} perjalanan tersimpan di browser ini. ${lastBackup}`),
      h('button', { type: 'button', class: 'btn accent', onclick: backup }, 'Unduh backup (JSON)'),
      field('Pulihkan dari file backup', h('input', { type: 'file', accept: '.json,application/json', onchange: importFile }), { id: 'import' }),
      h('p', { class: 'hint' }, 'File backup berisi lokasi, cerita, dan foto. Bagikan hanya ke orang yang kamu percaya.')),
    h('section', {},
      h('h2', {}, 'Titik rumah'),
      state.home
        ? h('div', {},
          h('p', {}, `${state.home.label} (${state.home.lat.toFixed(5)}, ${state.home.lng.toFixed(5)})`),
          h('button', { type: 'button', class: 'btn ghost', onclick: async () => { await setHome(null); rerender(); } }, 'Hapus titik rumah'))
        : h('p', { class: 'empty' }, 'Belum ada. Tekan ⌂ di daftar titik saat mencatat perjalanan.')),
    h('section', {},
      h('h2', {}, 'Penyimpanan dan privasi'),
      h('ul', {},
        h('li', {}, 'Tidak ada akun dan tidak ada sinkronisasi. Data tiap perangkat terpisah.'),
        h('li', {}, 'Data bisa hilang kalau data situs dibersihkan. Safari juga bisa menghapusnya kalau situs lama tidak dibuka.'),
        h('li', {}, 'Server OpenStreetMap menerima permintaan gambar peta, kata pencarian, dan koordinat titik yang dicari namanya.'),
        h('li', {}, 'Cerita, catatan, dan foto tidak dikirim ke mana pun.')),
      h('p', {},
        link('https://www.openstreetmap.org/copyright', 'Hak cipta OpenStreetMap'), ' · ',
        link('https://operations.osmfoundation.org/policies/tiles/', 'Aturan tile'), ' · ',
        link('https://operations.osmfoundation.org/policies/nominatim/', 'Aturan pencarian'), ' · ',
        link('https://www.openstreetmap.org/fixthemap', 'Laporkan kesalahan peta'))));
}
