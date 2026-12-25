import { h, ask, toast } from '../util.js';
import { formatRange, formatDistance, formatDuration, tripDuration, legDistance, tripPeriod, allPoints } from '../model.js';
import { state, deleteTrip, saveTrip } from '../store.js';
import { createMap, drawLeg, fitPoints } from '../map.js';
import { storedImage } from './common.js';

export function tripView(root, [id], cleanups) {
  const trip = state.trips.find((t) => t.id === id);
  if (!trip) { root.append(h('p', { class: 'empty' }, 'Perjalanan tidak ditemukan.')); return; }
  const period = tripPeriod(trip, state.periods);
  const dist = legDistance(trip);
  const mins = tripDuration(trip);
  const mapBox = h('div');

  const facts = [
    ['Titik awal', trip.legs.pergi[0]?.label],
    ['Titik akhir', allPoints(trip).at(-1)?.label],
    ['Jarak pergi', trip.legs.pergi.length > 1 && formatDistance(dist.pergi)],
    ['Jarak pulang', trip.legs.pulang.length > 1 && formatDistance(dist.pulang)],
    ['Total', formatDistance(dist.total)],
    ['Berangkat', trip.startTime && `${trip.startTime} ${trip.startZone}`],
    ['Tiba', trip.endTime && `${trip.endTime} ${trip.endZone}`],
    ['Durasi', mins != null && formatDuration(mins)],
    ['Transportasi', trip.transport]
  ].filter(([, v]) => v);

  const legList = (points, name) => points.length > 0 && h('div', {},
    h('h3', {}, name),
    h('ol', { class: 'stops' }, points.map((p) => h('li', {},
      h('strong', {}, p.label),
      h('span', { class: 'muted' }, `${p.type}${p.admin?.kota ? ` · ${p.admin.kota}` : ''} · ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`)))));

  async function remove() {
    const ok = await ask('Hapus perjalanan ini?', trip.title, [{ label: 'Hapus', value: true, kind: 'danger' }]);
    if (!ok) return;
    await deleteTrip(trip.id);
    location.hash = '#/';
    toast('Perjalanan dihapus.', {
      label: 'Urungkan',
      run: async () => { await saveTrip(trip); location.hash = `#/trip/${trip.id}`; }
    });
  }

  root.append(
    h('header', { class: 'page-head' },
      h('h1', {}, trip.title),
      h('p', { class: 'hero-range' }, formatRange(trip.startDate, trip.endDate)),
      h('p', {}, period ? h('a', { href: `#/periode/${period.id}` }, period.name) : 'Tanpa periode'),
      h('div', { class: 'row' },
        h('a', { class: 'btn accent', href: `#/trip/${trip.id}/edit` }, 'Ubah'),
        h('button', {
          type: 'button', class: 'btn ghost', 'aria-pressed': String(trip.favorite),
          onclick: async () => { await saveTrip({ ...trip, favorite: !trip.favorite }); window.dispatchEvent(new HashChangeEvent('hashchange')); }
        }, trip.favorite ? '★ Favorit' : '☆ Jadikan favorit'),
        h('button', { type: 'button', class: 'btn ghost', onclick: remove }, 'Hapus'))),
    mapBox,
    h('p', { class: 'hint' }, 'Garis rute digambar manual antar titik. Jarak adalah garis lurus, bukan jarak jalan. Biru: pergi. Merah putus-putus: pulang.'),
    h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    trip.story && h('section', {}, h('h2', {}, 'Cerita'), h('p', { class: 'prose' }, trip.story)),
    trip.notes && h('section', {}, h('h2', {}, 'Catatan pribadi'), h('p', { class: 'prose' }, trip.notes)),
    h('section', { class: 'grid2' }, legList(trip.legs.pergi, 'Rute pergi'), legList(trip.legs.pulang, 'Rute pulang')),
    h('section', {},
      h('h2', {}, 'Foto'),
      trip.photos.length
        ? h('ul', { class: 'thumbs' }, trip.photos.map((f, i) => h('li', {},
          storedImage(f.id, f.caption || (f.kind === 'gps' ? 'Tangkapan GPS Speedometer' : `Foto ${i + 1}`), cleanups),
          h('span', {}, f.caption))))
        : h('p', { class: 'empty' }, 'Tidak ada foto.')));

  const view = createMap(mapBox);
  cleanups.push(view.destroy);
  drawLeg(view.layer, trip.legs.pergi, 'pergi');
  drawLeg(view.layer, trip.legs.pulang, 'pulang');
  fitPoints(view.map, allPoints(trip));
}
