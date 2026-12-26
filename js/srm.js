// Smart Route Measure editor: add real points, pick a mode per segment, convert, then fine-tune with helper points.
import { h, fill, toast, ask } from './util.js';
import { MODES, segments, typePoints, reverseLeg, legDistance, formatDistance, cleanPaths } from './model.js';
import { state, setHome } from './store.js';
import { routeSegment, straightPath, detour } from './routing.js';
import { searchPlaces, reverseLookup } from './search.js';
import { setScene, tripRoutes, marker, focusPoint, stageMap, fitLine } from './stage.js';
import { decode, project } from './geo.js';
import { icon } from './icons.js';
import { sfx } from './sound.js';

const MODE_KEY = 'liburans-mode';

export function srmEditor(data, onChange, cleanups) {
  data.paths ||= {};
  let leg = 'pergi';
  let tapping = !data.legs.pergi.length;
  let preview = false;
  let alive = true;
  let busy = false;
  let mode = MODES[localStorage.getItem(MODE_KEY)] ? localStorage.getItem(MODE_KEY) : 'mobil';
  const errors = new Map(); // segment key -> message
  let searchTimer;
  let searchAbort;
  cleanups.push(() => { alive = false; clearTimeout(searchTimer); searchAbort?.abort(); setScene({ keep: true }); });

  const banner = h('div');
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Arah rute' });
  const tools = h('div', { class: 'row' });
  const list = h('ol', { class: 'points' });
  const summary = h('p', { class: 'route-total', 'aria-live': 'polite' });
  const convertBox = h('div', { class: 'convert-box' });
  const results = h('ul', { class: 'results' });
  const searchStatus = h('p', { class: 'hint', 'aria-live': 'polite' });
  const searchInput = h('input', {
    type: 'search', placeholder: 'Cari: stasiun, masjid, kota, museum...', 'aria-label': 'Cari tempat', maxlength: '120', autocomplete: 'off',
    oninput: () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, 450); },
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); search(); } }
  });
  const modeSelect = (value, onPick, label) => h('select', { value, 'aria-label': label, class: 'mode-select', onchange: (e) => onPick(e.target.value) },
    Object.entries(MODES).map(([key, m]) => h('option', { value: key }, m.label)));
  const defaultMode = h('label', { class: 'mode-default' }, h('span', {}, 'Moda untuk titik berikutnya'),
    modeSelect(mode, (v) => { mode = v; localStorage.setItem(MODE_KEY, v); }, 'Moda untuk titik berikutnya'));

  const element = h('div', { class: 'srm' },
    banner, tabs, defaultMode,
    h('div', { class: 'search' }, icon('search'), searchInput),
    searchStatus, results, tools, list, summary, convertBox,
    h('p', { class: 'hint' }, 'Pencarian lewat Photon dan rute jalan lewat server Valhalla FOSSGIS, keduanya pakai data OpenStreetMap. Kata kunci dan koordinat dikirim ke sana. Rute rel dihitung di HP/PC kamu sendiri. Garis pesawat dan kapal cuma ilustrasi.'));

  /* ---------- changes ---------- */

  function retype() {
    for (const key of ['pergi', 'pulang']) {
      data.legs[key] = typePoints(data.legs[key]);
      data.legs[key].forEach((p, i) => { if (data.srm) p.mode = i ? p.mode || mode : ''; });
    }
  }

  function changed({ convertNow = false } = {}) {
    retype();
    render();
    onChange();
    if (convertNow) convert();
  }

  // Once a trip has routes, edits recalculate the affected segments by themselves.
  const hasRoutes = () => data.srm && Object.keys(data.paths).length > 0;

  function addPoint(point) {
    const auto = hasRoutes();
    data.legs[leg].push({ via: false, mode, ...point });
    sfx('pop');
    changed({ convertNow: auto });
  }

  async function addByTap(lat, lng) {
    const point = { label: `Titik ${data.legs[leg].length + 1}`, lat, lng, admin: null };
    addPoint(point);
    name(data.legs[leg][data.legs[leg].length - 1], point.label);
  }

  async function name(point, placeholder) {
    const { lat, lng } = point;
    try {
      const found = await reverseLookup(lat, lng);
      const target = [...data.legs.pergi, ...data.legs.pulang].find((p) => p.lat === lat && p.lng === lng);
      if (!alive || !found || !target) return;
      target.admin = found.admin;
      if (target.label === placeholder) target.label = found.label;
      render();
      onChange();
    } catch {
      if (alive) searchStatus.textContent = 'Nama tempatnya ga bisa diambil. Titik tetap kesimpen, isi namanya sendiri.';
    }
  }

  async function search() {
    const query = searchInput.value.trim();
    searchAbort?.abort();
    if (query.length < 3) { fill(results); searchStatus.textContent = query ? 'Ketik minimal 3 huruf.' : ''; return; }
    searchAbort = new AbortController();
    searchStatus.textContent = 'Nyari...';
    try {
      const center = stageMap()?.map.getCenter();
      const found = await searchPlaces(query, center && stageMap().map.getZoom() > 8 ? center : null, searchAbort.signal);
      if (!alive) return;
      searchStatus.textContent = found.length ? '' : 'Ga ketemu. Coba nama lain atau ketuk langsung di peta.';
      fill(results, found.map((r) => h('li', {}, h('button', {
        type: 'button',
        onclick: () => {
          fill(results);
          searchInput.value = '';
          addPoint({ label: r.label, lat: r.lat, lng: r.lng, admin: r.admin });
          focusPoint(r.lat, r.lng);
        }
      }, h('span', { class: 'tag' }, r.kind), h('strong', {}, r.label), h('span', { class: 'muted' }, r.detail)))));
    } catch (err) {
      if (err.name !== 'AbortError') searchStatus.textContent = `${err.message} Titik bisa diketuk langsung di peta.`;
    }
  }

  async function convert() {
    if (busy || !alive) return;
    busy = true;
    // Recomputed each round, so edits made while waiting are picked up.
    const next = () => [...segments(data, 'pergi'), ...segments(data, 'pulang')].find((s) => !s.path && !errors.has(s.key));
    let done = 0;
    for (let seg = next(); seg && alive; seg = next()) {
      render();
      try {
        data.paths[seg.key] = await routeSegment(seg.from, seg.to, seg.mode);
        done++;
        onChange();
      } catch (err) {
        errors.set(seg.key, err.message);
      }
    }
    busy = false;
    if (!alive) return;
    render();
    if (done) sfx('success');
    if (done) fitLine(tripRoutes(data).flatMap((r) => r.line));
  }

  function insertVia(i, lat, lng) {
    const to = data.legs[leg][i + 1];
    data.legs[leg].splice(i + 1, 0, { label: 'Titik bantu', lat, lng, admin: null, via: true, mode: to.mode });
    sfx('pop');
    changed({ convertNow: true });
  }

  function movePoint(i, lat, lng) {
    const auto = hasRoutes();
    const point = data.legs[leg][i];
    Object.assign(point, { lat, lng, admin: null });
    changed({ convertNow: auto });
    if (!point.via) name(data.legs[leg][i], point.label);
  }

  function removePoint(i) {
    const auto = hasRoutes();
    data.legs[leg].splice(i, 1);
    // Helper points cannot sit at either end.
    while (data.legs[leg][0]?.via) data.legs[leg].shift();
    while (data.legs[leg].at(-1)?.via) data.legs[leg].pop();
    changed({ convertNow: auto });
  }

  function swap(i, delta) {
    const auto = hasRoutes();
    const arr = data.legs[leg];
    const a = arr[i];
    const b = arr[i + delta];
    [a.mode, b.mode] = [b.mode, a.mode];
    [arr[i], arr[i + delta]] = [b, a];
    changed({ convertNow: auto });
  }

  /* ---------- drawing ---------- */

  function draw(fit) {
    const routes = tripRoutes(data);
    const markers = [];
    if (!preview) {
      data.legs[leg].forEach((p, i) => {
        const el = marker(p.via ? 'mk-via' : `mk-point mk-${leg}`, p.via ? null : h('b', {}, i === 0 ? 'A' : data.legs[leg].slice(0, i + 1).filter((x) => !x.via).length), p.label);
        markers.push({ lat: p.lat, lng: p.lng, el, draggable: true, onDrag: (lat, lng) => movePoint(i, lat, lng) });
      });
      // A "+" handle halfway along each routed segment: drag it to the road or track that should be used.
      for (const seg of segments(data, leg)) {
        if (!seg.path || MODES[seg.mode]?.engine === 'arc') continue;
        const line = decode(seg.path.line);
        const half = project(line[Math.floor(line.length / 2)], line);
        const [lat, lng] = line.length > 2 ? half.point : [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2];
        const el = marker('mk-mid', icon('plus'), 'Geser untuk belokin rute di sini');
        markers.push({ lat, lng, el, draggable: true, onDrag: (a, b) => insertVia(seg.i, a, b) });
      }
    }
    const fitLine = fit ? [...data.legs.pergi, ...data.legs.pulang].map((p) => [p.lat, p.lng]) : null;
    setScene({ routes, markers, onClick: tapping && !preview ? addByTap : null, fit: fitLine, keep: !fit });
  }

  function segmentRow(seg) {
    const to = seg.to;
    const error = errors.get(seg.key);
    const far = seg.path && seg.path.src !== 'straight' && seg.m > 2000 && detour(seg.from, to, seg.path) > 2.5;
    const status = !data.srm ? `garis manual, ${formatDistance(seg.m)}`
      : seg.path ? `${formatDistance(seg.m)}${seg.path.src === 'straight' ? ' (perkiraan)' : ''}`
        : error ? error : busy ? 'ngitung rute...' : 'belum diconvert';
    return h('li', { class: `segment${error ? ' bad' : ''}` },
      data.srm && modeSelect(to.mode, (v) => { const auto = hasRoutes(); to.mode = v; changed({ convertNow: auto }); }, `Moda menuju ${to.label}`),
      h('span', { class: 'muted' }, status),
      far && h('span', { class: 'warn' }, 'Muter jauh. Cek di peta, geser tombol + kalau salah jalan.'),
      error && h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn small', onclick: () => { errors.delete(seg.key); convert(); } }, 'Coba lagi'),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => { data.paths[seg.key] = straightPath(seg.from, to); errors.delete(seg.key); changed(); } }, 'Pakai garis perkiraan')));
  }

  function render(fit = false) {
    if (!alive) return;
    const points = data.legs[leg];
    fill(banner, !data.srm && h('div', { class: 'notice' },
      h('p', {}, 'Trip ini masih pakai garis manual. Pindah ke SRM biar garisnya ngikutin jalan atau rel. Data lama baru ketimpa pas kamu simpan.'),
      h('button', { type: 'button', class: 'btn small accent', onclick: () => { data.srm = true; changed(); } }, 'Pindah ke SRM')));
    defaultMode.hidden = !data.srm;

    fill(tabs, [['pergi', 'Pergi'], ['pulang', 'Pulang']].map(([key, title]) => h('button', {
      type: 'button', 'aria-pressed': String(leg === key), onclick: () => { leg = key; render(); }
    }, `${title} (${data.legs[key].filter((p) => !p.via).length})`)));

    fill(tools,
      h('button', { type: 'button', class: `btn small ${tapping ? 'accent' : 'ghost'}`, 'aria-pressed': String(tapping), disabled: preview, onclick: () => { tapping = !tapping; render(); } },
        icon('plus'), tapping ? 'Ketuk peta: aktif' : 'Tambah dari peta'),
      h('button', { type: 'button', class: 'btn small ghost', 'aria-pressed': String(preview), onclick: () => { preview = !preview; render(); } },
        icon(preview ? 'edit' : 'eye'), preview ? 'Edit titik' : 'Preview'),
      state.home && h('button', { type: 'button', class: 'btn small ghost', onclick: () => { addPoint({ ...state.home, via: false, mode }); focusPoint(state.home.lat, state.home.lng, 12); } }, icon('home'), 'Rumah'),
      leg === 'pulang' && h('button', {
        type: 'button', class: 'btn small', disabled: data.legs.pergi.length < 2,
        onclick: async () => {
          if (data.legs.pulang.length && !(await ask('Ganti rute pulang?', 'Titik pulang yang ada bakal diganti.', [{ label: 'Ganti', value: true }]))) return;
          const auto = hasRoutes();
          data.legs.pulang = reverseLeg(data.legs.pergi.map((p) => ({ ...p })));
          changed({ convertNow: auto });
        }
      }, 'Balik rute pergi'));

    const segs = segments(data, leg);
    fill(list, points.length ? points.flatMap((p, i) => [
      i > 0 && segmentRow(segs[i - 1]),
      h('li', { class: `point${p.via ? ' is-via' : ''}` },
        h('span', { class: `pin pin-${leg}`, 'aria-hidden': 'true' }, p.via ? '·' : i === 0 ? 'A' : points.slice(0, i + 1).filter((x) => !x.via).length),
        p.via ? h('span', { class: 'point-main muted' }, 'Titik bantu (ga dihitung sebagai tempat)')
          : h('div', { class: 'point-main' },
            h('input', { type: 'text', maxlength: '160', value: p.label, 'aria-label': `Nama titik ${i + 1}`, onchange: (e) => { p.label = e.target.value.trim() || `Titik ${i + 1}`; changed(); } }),
            h('span', { class: 'muted' }, p.type)),
        h('div', { class: 'point-actions' },
          !p.via && h('button', { type: 'button', class: 'icon', disabled: i === 0, 'aria-label': 'Naikkan', onclick: () => swap(i, -1) }, icon('up')),
          !p.via && h('button', { type: 'button', class: 'icon', disabled: i === points.length - 1, 'aria-label': 'Turunkan', onclick: () => swap(i, 1) }, icon('down')),
          !p.via && h('button', { type: 'button', class: 'icon', 'aria-label': 'Jadikan titik rumah', title: 'Jadikan titik rumah', onclick: async () => { await setHome({ label: p.label, lat: p.lat, lng: p.lng, admin: p.admin }); toast('Titik rumah disimpan.'); render(); } }, icon('home')),
          h('button', { type: 'button', class: 'icon', 'aria-label': 'Hapus titik', onclick: () => removePoint(i) }, icon('trash'))))
    ]) : h('li', { class: 'empty' }, leg === 'pergi' ? 'Mulai dari titik berangkat: cari namanya atau ketuk peta.' : 'Rute pulang boleh kosong.'));

    const d = legDistance(data);
    summary.textContent = points.length > 1 ? `Jarak ${leg}: ${formatDistance(d[leg])}. Total pergi + pulang: ${formatDistance(d.total)}.` : '';

    const pending = data.srm ? [...segments(data, 'pergi'), ...segments(data, 'pulang')].filter((s) => !s.path).length : 0;
    fill(convertBox, pending > 0 && h('button', {
      type: 'button', class: 'btn accent wide', disabled: busy,
      onclick: () => { errors.clear(); tapping = false; convert(); }
    }, icon('route'), busy ? `Ngitung... sisa ${pending}` : `Gas convert rute (${pending} segmen)`));

    draw(fit);
  }

  retype();
  render(true);
  return {
    element,
    // Called right before saving: drop paths that no segment uses any more.
    prune: () => { data.paths = data.srm ? cleanPaths(data.paths, data.legs) : {}; }
  };
}
