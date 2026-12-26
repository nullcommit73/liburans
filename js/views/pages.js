// Panel pages that are mostly lists and text: trips, wrapped, profile, help.
import { h, fill, field, toast } from '../util.js';
import { byDate, cleanProfile } from '../model.js';
import { state, setProfile, setHome } from '../store.js';
import { tripList, wrappedCard } from './common.js';
import { setScene, tripRoutes, badge } from '../stage.js';

export function tripListView(root) {
  const trips = [...state.trips].sort(byDate).reverse();
  root.append(
    h('div', { class: 'row' },
      h('a', { class: 'btn accent', href: '#/trip-baru' }, 'Catat trip'),
      h('a', { class: 'btn ghost', href: '#/kalender' }, 'Kalender & filter')),
    tripList(trips, 'Belum ada trip. Pencet "Catat trip" buat mulai.'));
  setScene({ routes: trips.flatMap(tripRoutes), markers: trips.map((t) => badge(t, () => { location.hash = `#/trip/${t.id}`; })).filter(Boolean) });
}

export function wrappedListView(root) {
  root.append(
    h('p', {}, 'Tiap periode liburan selesai, rekapnya kebuka 14 hari.'),
    ...(state.periods.length ? state.periods.map(wrappedCard) : [h('p', { class: 'empty' }, 'Buat periode liburan dulu.')]));
}

async function avatarData(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 192, 192);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.86);
}

export function profileView(root) {
  const data = { ...state.profile };
  const preview = h('div', { class: 'avatar big-avatar' });
  const paint = () => fill(preview, data.avatar ? h('img', { src: data.avatar, alt: 'Avatar kamu' }) : (data.name[0] || '?').toUpperCase());
  const save = async () => { await setProfile(cleanProfile(data)); window.dispatchEvent(new Event('profile')); };
  paint();
  root.append(
    preview,
    field('Nama panggilan', h('input', { type: 'text', maxlength: '24', value: data.name, onchange: async (e) => { data.name = e.target.value; await save(); paint(); toast('Nama disimpan.'); } }), { id: 'p-name' }),
    field('Foto avatar', h('input', {
      type: 'file', accept: 'image/*',
      onchange: async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try { data.avatar = await avatarData(file); await save(); paint(); } catch { toast('Gambar itu ga bisa dibaca.'); }
      }
    }), { id: 'p-avatar' }),
    data.avatar && h('button', { type: 'button', class: 'btn ghost', onclick: async (e) => { data.avatar = ''; await save(); paint(); e.target.remove(); } }, 'Hapus avatar'),
    h('h3', {}, 'Titik rumah'),
    state.home
      ? h('div', {}, h('p', {}, state.home.label), h('button', { type: 'button', class: 'btn ghost', onclick: async () => { await setHome(null); window.dispatchEvent(new HashChangeEvent('hashchange')); } }, 'Hapus titik rumah'))
      : h('p', { class: 'empty' }, 'Belum diset. Pencet ikon rumah di daftar titik pas nyatat trip.'));
}

const GUIDE = [
  ['Mulai', ['Pencet "+ Trip", isi judul dan tanggal.', 'Tambah titik berangkat dan tujuan: ketik namanya di kotak cari, atau nyalain "Tambah dari peta" terus ketuk peta.', 'Pilih moda tiap segmen (mobil, motor, KRL, LRT, MRT, kereta, Whoosh, jalan, sepeda, pesawat, kapal).', 'Pencet "Gas convert rute". Garis baru muncul setelah ini.', 'Pencet "Simpan trip".']],
  ['Rutenya salah jalan?', ['Geser tombol + di tengah garis ke jalan atau rel yang bener. Jadi titik bantu, ga dihitung sebagai tempat.', 'Titik bantu bisa dihapus lewat ikon tong sampah.', 'Kalau server rute ga bisa, pilih "Pakai garis perkiraan".']],
  ['Di HP', ['Panel ada di bawah. Pencet garis di atas panel buat gedein atau kecilin.', 'Cubit peta buat zoom. Geser titik dengan tahan lalu seret.', 'Android (Chrome): menu titik tiga, "Tambahkan ke layar utama".', 'iPhone (Safari): tombol Bagikan, "Tambah ke Layar Utama".']],
  ['Di PC', ['Panel ada di kanan, peta di sisanya.', 'Scroll buat zoom, seret buat geser.', 'Esc nutup panel. Di Wrapped: panah kiri/kanan pindah slide, spasi pause.', 'Chrome/Edge: ikon pasang di ujung address bar buat jadi aplikasi.']],
  ['Wrapped', ['Kebuka sehari setelah periode selesai, jam 00.00 WIB, selama 14 hari.', 'Tap kanan lanjut, tap kiri mundur, tahan buat pause.', 'Tiap slide bisa dibagikan jadi gambar. Titik rumah disamarkan.']],
  ['Data kamu', ['Ga pakai akun. Data cuma ada di browser ini, tiap orang punya sendiri.', 'Rajin backup di menu Data. Pindah HP: unduh backup di HP lama, pulihkan di HP baru.', 'Membersihkan data browser bakal ngehapus catatan.']]
];

export function helpView(root) {
  root.append(...GUIDE.map(([title, items], i) => h('details', { open: i === 0 }, h('summary', {}, title), h('ol', {}, items.map((t) => h('li', {}, t))))));
}
