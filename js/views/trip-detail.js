import { h, ask, toast, append } from '../util.js';
import { formatRange, formatDistance, formatDuration, tripDuration, legDistance, tripPeriod, allPoints, routeState, modeTotals, MODES } from '../model.js';
import { state, deleteTrip, saveTrip } from '../store.js';
import { setScene, tripRoutes, badge } from '../stage.js';
import { storedImage } from './common.js';
import { icon } from '../icons.js';

export function tripView(root, [id], cleanups) {
  const trip = state.trips.find((t) => t.id === id);
  if (!trip) { root.append(h('p', { class: 'empty' }, 'Trip-nya ga ketemu.')); setScene(); return; }
  const period = tripPeriod(trip, state.periods);
  const dist = legDistance(trip);
  const mins = tripDuration(trip);
  const status = routeState(trip);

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
    h('ol', { class: 'stops' }, points.filter((p) => !p.via).map((p) => h('li', {},
      h('strong', {}, p.label),
      h('span', { class: 'muted' }, `${p.type}${p.admin?.kota ? ` · ${p.admin.kota}` : ''}`)))));

  async function remove() {
    if (!(await ask('Hapus trip ini?', trip.title, [{ label: 'Hapus', value: true, kind: 'danger' }]))) return;
    await deleteTrip(trip.id);
    location.hash = '#/trip';
    toast('Trip dihapus.', { label: 'Urungkan', run: async () => { await saveTrip(trip); location.hash = `#/trip/${trip.id}`; } });
  }

  append(root, [
    h('header', { class: 'page-head' },
      h('p', { class: 'muted' }, formatRange(trip.startDate, trip.endDate), ' · ', period ? h('a', { href: `#/periode/${period.id}` }, period.name) : 'Tanpa periode'),
      h('h2', { class: 'big' }, trip.title),
      h('div', { class: 'row' },
        h('a', { class: 'btn accent', href: `#/trip/${trip.id}/edit` }, icon('edit'), 'Edit'),
        h('button', {
          type: 'button', class: 'btn ghost', 'aria-pressed': String(trip.favorite),
          onclick: async () => { await saveTrip({ ...trip, favorite: !trip.favorite }); window.dispatchEvent(new HashChangeEvent('hashchange')); }
        }, icon('star'), trip.favorite ? 'Favorit' : 'Jadiin favorit'),
        h('button', { type: 'button', class: 'btn ghost', onclick: remove }, icon('trash'), 'Hapus'))),
    status === 'manual' && h('div', { class: 'notice' },
      h('p', {}, 'Rute trip ini masih garis manual (putus-putus). Jaraknya garis lurus, bukan jarak jalan.'),
      h('a', { class: 'btn small accent', href: `#/trip/${trip.id}/edit?srm=1` }, 'Pindah ke SRM')),
    status === 'belum' && h('div', { class: 'notice' },
      h('p', {}, 'Ada segmen yang belum punya rute. Angka jaraknya masih perkiraan.'),
      h('a', { class: 'btn small accent', href: `#/trip/${trip.id}/edit` }, 'Convert rutenya')),
    modeTotals([trip]).length > 0 && h('ul', { class: 'chips' }, modeTotals([trip]).map((m) => {
      const chip = h('li', {}, icon(MODES[m.mode].icon), `${MODES[m.mode].short} ${formatDistance(m.m)}`);
      chip.style.setProperty('--c', MODES[m.mode].color);
      return chip;
    })),
    h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    trip.story && h('section', {}, h('h3', {}, 'Cerita'), h('p', { class: 'prose' }, trip.story)),
    trip.notes && h('section', {}, h('h3', {}, 'Catatan pribadi'), h('p', { class: 'prose' }, trip.notes)),
    h('section', {}, legList(trip.legs.pergi, 'Rute pergi'), legList(trip.legs.pulang, 'Rute pulang')),
    h('section', {},
      h('h3', {}, 'Foto'),
      trip.photos.length
        ? h('ul', { class: 'thumbs' }, trip.photos.map((f, i) => h('li', {},
          storedImage(f.id, f.caption || (f.kind === 'gps' ? 'Tangkapan GPS Speedometer' : `Foto ${i + 1}`), cleanups),
          h('span', {}, f.caption))))
        : h('p', { class: 'empty' }, 'Belum ada foto.'))]);

  // Preview mode: the route only, no points.
  const unit = badge(trip);
  setScene({ routes: tripRoutes(trip), markers: unit ? [unit] : [], fit: allPoints(trip).map((p) => [p.lat, p.lng]).concat(tripRoutes(trip).flatMap((r) => r.line)) });
}
