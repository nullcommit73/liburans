// Full-screen story view of the recap.
import { h, fill, reducedMotion } from './util.js';
import { wrappedWindow, formatDate } from './model.js';
import { state } from './store.js';
import { buildSlides } from './slides.js';
import { createMap, drawLeg, fitPoints } from './map.js';
import { storedImage } from './views/common.js';
import { exportDialog } from './export.js';
import * as sound from './sound.js';

export function wrappedView(root, [id], cleanups) {
  const period = state.periods.find((p) => p.id === id);
  const message = (title, body) => root.append(h('h1', {}, title), h('p', {}, body), h('a', { class: 'btn', href: period ? `#/periode/${period.id}` : '#/' }, 'Kembali'));
  if (!period) { message('Rekap tidak ditemukan', 'Periode ini tidak ada.'); return; }
  const window_ = wrappedWindow(period);
  if (window_.state === 'locked') { message('Rekap belum dibuka', `Dibuka ${formatDate(window_.opens)} pukul 00.00 WIB.`); return; }
  if (window_.state === 'expired') { message('Rekap sudah berakhir', 'Data perjalanan tetap aman.'); return; }
  const slides = buildSlides(period, state.trips, state.home);
  if (!slides.length) { message('Belum ada yang bisa direkap', 'Catat minimal satu perjalanan di periode ini. Perjalanan susulan langsung masuk rekap.'); return; }

  let index = 0;
  let slideCleanups = [];
  const clearSlide = () => { slideCleanups.forEach((f) => f()); slideCleanups = []; };
  const progress = h('div', { class: 'progress', 'aria-hidden': 'true' }, slides.map(() => h('i')));
  const stage = h('div', { class: 'stage', 'aria-live': 'polite' });
  const counter = h('span', { class: 'counter' });
  const prev = h('button', { type: 'button', class: 'btn ghost', onclick: () => go(index - 1) }, 'Sebelumnya');
  const next = h('button', { type: 'button', class: 'btn accent', onclick: () => go(index + 1) }, 'Berikutnya');
  const mute = h('button', {
    type: 'button', class: 'btn small ghost', 'aria-pressed': String(sound.isMuted()),
    onclick: () => { sound.setMuted(!sound.isMuted()); paintMute(); }
  });
  const paintMute = () => {
    mute.textContent = sound.isMuted() ? 'Suara mati' : 'Suara nyala';
    mute.setAttribute('aria-pressed', String(sound.isMuted()));
  };
  const close = () => { location.hash = `#/periode/${period.id}`; };
  const dialog = h('dialog', { class: 'story', 'aria-label': `Rekap Liburans: ${period.name}` },
    progress,
    h('div', { class: 'story-top' }, h('span', {}, `Rekap Liburans: ${period.name}`), h('div', { class: 'row' }, mute, h('button', { type: 'button', class: 'btn small ghost', onclick: close }, 'Tutup'))),
    stage,
    h('div', { class: 'story-nav' }, prev, counter, next));

  function countUp(el, target) {
    if (reducedMotion() || target < 2) { el.textContent = target; return; }
    const start = performance.now();
    let frame;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 900);
      el.textContent = Math.round(target * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    el.textContent = 0;
    frame = requestAnimationFrame(tick);
    slideCleanups.push(() => cancelAnimationFrame(frame));
  }

  function render(slide) {
    const mapBox = slide.map && h('div');
    const numbers = slide.numbers && h('dl', { class: 'big-numbers' }, slide.numbers.map((n) => {
      const value = h('dd', { class: typeof n.value === 'number' ? '' : 'long' }, n.value);
      if (typeof n.value === 'number') countUp(value, n.value);
      return h('div', {}, value, h('dt', {}, n.label));
    }));
    const last = slide.key === 'tutup';
    fill(stage, h('article', { class: `slide slide-${slide.key}` },
      h('p', { class: 'kicker' }, slide.kicker),
      h('h1', {}, slide.title),
      slide.sub && h('p', { class: 'slide-sub' }, slide.sub),
      numbers,
      mapBox,
      slide.lines?.length && h('ul', { class: 'slide-lines' }, slide.lines.map((l) => h('li', {}, h('strong', {}, l.text), h('span', {}, l.sub)))),
      slide.photos && h('ul', { class: 'slide-photos' }, slide.photos.map((p) => h('li', {}, storedImage(p.id, p.caption, slideCleanups), h('span', {}, p.caption)))),
      last && h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn accent', onclick: () => exportDialog(period, state.trips, state.home) }, 'Simpan atau bagikan'),
        h('a', { class: 'btn ghost', href: `#/periode/${period.id}` }, 'Lihat perjalanan'),
        h('button', { type: 'button', class: 'btn ghost', onclick: () => go(0) }, 'Putar ulang'))));

    if (mapBox) {
      const view = createMap(mapBox);
      slideCleanups.push(view.destroy);
      for (const r of slide.map) drawLeg(view.layer, r.points, r.leg);
      const all = slide.map.flatMap((r) => r.points);
      const timer = setTimeout(() => {
        view.map.invalidateSize();
        if (reducedMotion()) fitPoints(view.map, all);
        else if (all.length) view.map.flyToBounds(all.map((p) => [p.lat, p.lng]), { paddingTopLeft: [32, 64], paddingBottomRight: [32, 36], maxZoom: 14, duration: 1.8 });
      }, 250);
      slideCleanups.push(() => clearTimeout(timer));
    }
  }

  function go(to) {
    if (to < 0 || to >= slides.length || (to === index && stage.firstChild)) return;
    const first = !stage.firstChild;
    index = to;
    clearSlide();
    render(slides[index]);
    stage.scrollTop = 0;
    [...progress.children].forEach((el, i) => el.classList.toggle('on', i <= index));
    counter.textContent = `${index + 1} / ${slides.length}`;
    prev.disabled = index === 0;
    next.disabled = index === slides.length - 1;
    if (!first) (slides[index].key === 'tutup' || index === 0 ? sound.bell : sound.wave)();
  }

  const onKey = (e) => {
    if (e.target.closest?.('.dialog, .leaflet-container')) return;
    if (e.key === 'ArrowRight') go(index + 1);
    if (e.key === 'ArrowLeft') go(index - 1);
  };
  dialog.addEventListener('keydown', onKey);
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  // A second Escape can close the dialog without a cancel event.
  let leaving = false;
  dialog.addEventListener('close', () => { if (!leaving) close(); });
  let startX = null;
  let startY = 0;
  stage.addEventListener('touchstart', (e) => {
    startX = e.target.closest('.map') ? null : e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (startX == null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - startY) * 1.5) go(index + (dx < 0 ? 1 : -1));
  }, { passive: true });

  root.append(dialog);
  dialog.showModal();
  paintMute();
  go(0);
  next.focus();
  cleanups.push(() => { clearSlide(); document.querySelectorAll('dialog.dialog').forEach((d) => d.close()); leaving = true; dialog.close(); });
}
