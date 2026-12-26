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
      toast('Backup jadi. Simpen di tempat aman.');
      rerender();
    } catch {
      toast('Backup gagal dibuat. Coba lagi.');
      e.target.disabled = false;
    }
  }

  async function importFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 200 * 1024 * 1024) { toast('File-nya kegedean (lebih dari 200 MB).'); return; }
    try {
      const data = parseBackup(await file.text());
      const mode = await ask('Pulihkan backup',
        `${data.periods.length} periode, ${data.trips.length} trip, ${data.files.length} gambar.`
        + (data.skipped ? ` ${data.skipped} data rusak dilewati.` : '')
        + ' Gabung: data dengan ID sama ditimpa. Ganti semua: data sekarang dihapus dulu.',
        [{ label: 'Gabung', value: 'merge' }, { label: 'Ganti semua', value: 'replace', kind: 'danger' }]);
      if (!mode) return;
      await restore(data, mode);
      toast('Data dipulihkan.');
      rerender();
    } catch (err) {
      toast(err.message || 'File-nya ga bisa dibaca.');
    }
  }

  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const lastBackup = state.lastBackup
    ? `Backup terakhir: ${formatDate(todayJakarta(new Date(state.lastBackup)))}.`
    : 'Belum pernah backup.';

  root.append(
    h('section', {},
      h('h2', {}, 'Backup'),
      h('p', {}, `${state.periods.length} periode dan ${state.trips.length} trip kesimpen di browser ini. ${lastBackup}`),
      h('button', { type: 'button', class: 'btn accent', onclick: backup }, 'Unduh backup (JSON)'),
      field('Pulihkan dari file backup', h('input', { type: 'file', accept: '.json,application/json', onchange: importFile }), { id: 'import' }),
      h('p', { class: 'hint' }, 'File backup berisi lokasi, cerita, dan foto. Bagiin cuma ke orang yang kamu percaya.')),
    h('section', {},
      h('h2', {}, 'Titik rumah'),
      state.home
        ? h('div', {},
          h('p', {}, `${state.home.label} (${state.home.lat.toFixed(5)}, ${state.home.lng.toFixed(5)})`),
          h('button', { type: 'button', class: 'btn ghost', onclick: async () => { await setHome(null); rerender(); } }, 'Hapus titik rumah'))
        : h('p', { class: 'empty' }, 'Belum ada. Pencet ikon rumah di daftar titik pas nyatat trip.')),
    h('section', {},
      h('h2', {}, 'Penyimpanan dan privasi'),
      h('ul', {},
        h('li', {}, 'Ga ada akun dan ga ada sinkronisasi. Data tiap HP atau PC kepisah.'),
        h('li', {}, 'Data bisa ilang kalau data situs dibersihin. Safari juga bisa ngehapus kalau situsnya lama ga dibuka.'),
        h('li', {}, 'OpenFreeMap dapet permintaan potongan peta, Photon dapet kata pencarian dan koordinat yang dicari namanya, server Valhalla dapet koordinat rute jalan.'),
        h('li', {}, 'Cerita, catatan, dan foto ga dikirim ke mana pun.')),
      h('p', {},
        link('https://www.openstreetmap.org/copyright', 'Hak cipta OpenStreetMap'), ' · ',
        link('https://openfreemap.org/', 'OpenFreeMap'), ' · ',
        link('https://photon.komoot.io/', 'Photon'), ' · ',
        link('https://valhalla.openstreetmap.de/', 'Valhalla FOSSGIS'), ' · ',
        link('https://www.openstreetmap.org/fixthemap', 'Laporkan kesalahan peta'))),
    h('section', {},
      h('h2', {}, 'Kontak'),
      h('p', {}, 'Dibuat oleh ', link('https://github.com/nullcommit73', 'nullcommit73'), '. ', link('https://github.com/nullcommit73/liburans/issues', 'Laporkan masalah'), '.')));
}
