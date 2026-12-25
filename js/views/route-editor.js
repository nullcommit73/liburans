// Draws the outbound and return legs by search or by tapping the map.
import { h, fill, toast, ask } from '../util.js';
import { typePoints, reverseLeg, pathLength, formatDistance } from '../model.js';
import { state, setHome } from '../store.js';
import { createMap, drawLeg, fitPoints, searchPlaces, reverseLookup } from '../map.js';

const LEG_NAMES = { pergi: 'Pergi', pulang: 'Pulang' };

export function routeEditor(legs, onChange, cleanups) {
  let leg = 'pergi';
  let tapping = true;
  let alive = true;

  const mapBox = h('div');
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Arah rute' });
  const tools = h('div', { class: 'row' });
  const list = h('ol', { class: 'points' });
  const total = h('p', { class: 'route-total', 'aria-live': 'polite' });
  const results = h('ul', { class: 'results' });
  const searchStatus = h('p', { class: 'hint', 'aria-live': 'polite' });
  const searchInput = h('input', {
    type: 'search', placeholder: 'Nama tempat, jalan, atau kota', 'aria-label': 'Cari lokasi', maxlength: '120',
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }
  });
  const searchButton = h('button', { type: 'button', class: 'btn', onclick: () => search() }, 'Cari');

  const element = h('div', { class: 'route-editor' },
    tabs,
    h('div', { class: 'search' }, searchInput, searchButton),
    searchStatus,
    results,
    h('p', { class: 'hint' }, 'Pencarian memakai Nominatim, data © OpenStreetMap contributors. Kata kunci dan koordinat titik dikirim ke layanan itu.'),
    mapBox,
    tools,
    total,
    list);

  const view = createMap(mapBox);
  cleanups.push(() => { alive = false; view.destroy(); });

  view.map.on('click', (e) => {
    if (!tapping) return;
    const { lat, lng } = e.latlng.wrap();
    const point = { label: `Titik ${legs[leg].length + 1}`, lat, lng, admin: null, auto: true };
    add(point);
    describe(point);
  });

  async function describe(point) {
    const { lat, lng } = point;
    try {
      const info = await reverseLookup(lat, lng);
      // The point may have been moved or removed while waiting.
      const target = [...legs.pergi, ...legs.pulang].find((p) => p.lat === lat && p.lng === lng);
      if (!alive || !info || !target) return;
      target.admin = info.admin;
      if (target.auto && info.label) target.label = info.label;
      update();
    } catch {
      if (alive) searchStatus.textContent = 'Nama tempat tidak bisa diambil. Titik tetap tersimpan, isi namanya sendiri.';
    }
  }

  async function search() {
    const query = searchInput.value.trim();
    if (query.length < 3) { searchStatus.textContent = 'Ketik minimal 3 huruf.'; return; }
    searchButton.disabled = true;
    searchStatus.textContent = 'Mencari...';
    fill(results);
    try {
      const found = await searchPlaces(query);
      if (!alive) return;
      searchStatus.textContent = found.length ? '' : 'Tidak ada hasil. Coba nama lain atau ketuk langsung di peta.';
      fill(results, found.map((r) => h('li', {}, h('button', {
        type: 'button',
        onclick: () => {
          add({ label: r.label, lat: r.lat, lng: r.lng, admin: r.admin });
          fill(results);
          searchInput.value = '';
          view.map.setView([r.lat, r.lng], 14);
        }
      }, h('strong', {}, r.label), h('span', { class: 'muted' }, `${r.detail} (${r.lat.toFixed(4)}, ${r.lng.toFixed(4)})`)))));
    } catch (err) {
      searchStatus.textContent = `${err.message} Titik bisa dipilih langsung di peta.`;
    } finally {
      searchButton.disabled = false;
    }
  }

  function add(point) {
    legs[leg].push(point);
    update();
  }

  function move(i, delta) {
    const arr = legs[leg];
    [arr[i], arr[i + delta]] = [arr[i + delta], arr[i]];
    update();
  }

  function update() {
    for (const key of ['pergi', 'pulang']) legs[key] = typePoints(legs[key]);
    render();
    onChange();
  }

  function render() {
    fill(tabs, Object.entries(LEG_NAMES).map(([key, name]) => h('button', {
      type: 'button', 'aria-pressed': String(leg === key), onclick: () => { leg = key; render(); }
    }, `Rute ${name.toLowerCase()} (${legs[key].length})`)));

    const other = leg === 'pergi' ? legs.pulang : legs.pergi;
    fill(tools,
      h('button', {
        type: 'button', class: 'btn small ghost', 'aria-pressed': String(tapping),
        onclick: () => { tapping = !tapping; render(); }
      }, tapping ? 'Selesai menandai' : 'Tandai di peta'),
      h('button', {
        type: 'button', class: 'btn small ghost', disabled: !legs[leg].length,
        onclick: () => { legs[leg].pop(); update(); }
      }, 'Batalkan titik terakhir'),
      state.home && h('button', {
        type: 'button', class: 'btn small ghost',
        onclick: () => { add({ ...state.home }); view.map.setView([state.home.lat, state.home.lng], 13); }
      }, `Tambah titik rumah`),
      leg === 'pulang' && h('button', {
        type: 'button', class: 'btn small', disabled: legs.pergi.length < 2,
        onclick: async () => {
          if (legs.pulang.length && !(await ask('Ganti rute pulang?', 'Titik pulang yang ada akan diganti.', [{ label: 'Ganti', value: true }]))) return;
          legs.pulang = reverseLeg(legs.pergi.map((p) => ({ ...p })));
          update();
          fitPoints(view.map, legs.pulang);
        }
      }, 'Balik rute pergi'));

    total.textContent = `Jarak ${leg}: ${formatDistance(pathLength(legs[leg]))}, diukur garis lurus antar titik (bukan jarak jalan).`
      + (tapping ? ' Ketuk peta untuk menambah titik, geser penanda untuk memindahkan.' : '');

    fill(list, legs[leg].length ? legs[leg].map((p, i) => h('li', {},
      h('span', { class: `pin pin-${leg}`, 'aria-hidden': 'true' }, i + 1),
      h('div', { class: 'point-main' },
        h('input', {
          type: 'text', maxlength: '160', value: p.label, 'aria-label': `Nama titik ${i + 1}`,
          onchange: (e) => { p.label = e.target.value.trim() || `Titik ${i + 1}`; delete p.auto; update(); }
        }),
        h('span', { class: 'muted' }, `${p.type} · ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`)),
      h('div', { class: 'point-actions' },
        h('button', { type: 'button', class: 'icon', disabled: i === 0, 'aria-label': 'Naikkan', onclick: () => move(i, -1) }, '↑'),
        h('button', { type: 'button', class: 'icon', disabled: i === legs[leg].length - 1, 'aria-label': 'Turunkan', onclick: () => move(i, 1) }, '↓'),
        h('button', {
          type: 'button', class: 'icon', 'aria-label': 'Jadikan titik rumah', title: 'Jadikan titik rumah',
          onclick: async () => { await setHome({ label: p.label, lat: p.lat, lng: p.lng, admin: p.admin }); toast('Titik rumah disimpan.'); render(); }
        }, '⌂'),
        h('button', { type: 'button', class: 'icon', 'aria-label': 'Hapus titik', onclick: () => { legs[leg].splice(i, 1); update(); } }, '×'))))
      : h('li', { class: 'empty' }, leg === 'pergi' ? 'Tambahkan titik keberangkatan dulu.' : 'Rute pulang boleh kosong kalau tidak pulang ke titik awal.'));

    view.layer.clearLayers();
    drawLeg(view.layer, other, leg === 'pergi' ? 'pulang' : 'pergi', { markers: false });
    drawLeg(view.layer, legs[leg], leg, {
      draggable: true,
      onMove: (i, ll) => {
        const point = legs[leg][i];
        Object.assign(point, { lat: ll.lat, lng: ll.lng, admin: null });
        update();
        describe(point);
      }
    });
  }

  for (const key of ['pergi', 'pulang']) legs[key] = typePoints(legs[key]);
  render();
  requestAnimationFrame(() => { if (alive) fitPoints(view.map, [...legs.pergi, ...legs.pulang]); });
  return element;
}
