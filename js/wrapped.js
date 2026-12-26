// Full-screen Wrapped story: beat-reactive contour backdrop, kinetic type and a map replay.
import { h, fill, reducedMotion, download, toast } from './util.js';
import { wrappedWindow, formatDate, typePoints, PRESET_PERIOD } from './model.js';
import { state } from './store.js';
import { buildSlides } from './slides.js';
import { createMap } from './map.js';
import { theme } from './stage.js';
import { sliceLine, lineLength } from './geo.js';
import { storedImage } from './views/common.js';
import { exportDialog, slideImage } from './export.js';
import { createMusic } from './music.js';
import { isMuted, setMuted } from './sound.js';
import { icon } from './icons.js';

const DURATION = { cover: 5500, angka: 8000, jarak: 6500, moda: 8000, peta: 14000, daftar: 9000, momen: 10000, foto: 9000 };
const TONES = {
  cover: ['#1b0f3b', '#ff8a1f'], angka: ['#0b3b34', '#4ade80'], jarak: ['#3b1420', '#ff5c8a'], moda: ['#0d2547', '#4cc9f0'], peta: ['#141b23', '#ffc21a'],
  rute: ['#3a2306', '#ffc21a'], daftar: ['#1d1440', '#b388ff'], waktu: ['#082f3d', '#7dd3fc'], momen: ['#3b0f2e', '#ff5c8a'],
  foto: ['#1f2b10', '#a3e635'], speedo: ['#2a1212', '#ff4d4d'], tutup: ['#1b0f3b', '#ff8a1f']
};

// Sample trips for trying the story before a period ends. Kept in memory only, at #/wrapped/demo.
function demo() {
  const pt = (label, lat, lng, mode = '', kota = '') => ({ label, lat, lng, mode, admin: { kota, provinsi: 'Jawa Barat' } });
  const trip = (id, title, date, points, extra = {}) => ({
    id, title, startDate: date, endDate: '', periodId: 'demo', startTime: '07:30', startZone: 'WIB', endTime: '10:00', endZone: 'WIB', story: '', notes: '',
    favorite: false, photos: [], createdAt: 1, srm: false, paths: {}, legs: { pergi: typePoints(points), pulang: [] }, ...extra
  });
  return {
    period: { ...PRESET_PERIOD, id: 'demo', name: 'Contoh Liburan' },
    trips: [
      trip('d1', 'Ke Bandung', '2026-12-20', [pt('Bekasi', -6.2383, 106.9756, '', 'Bekasi'), pt('Braga', -6.9175, 107.6096, '', 'Bandung')], { favorite: true, story: 'Contoh cerita: hujan sepanjang tol, tapi sampai juga.' }),
      trip('d2', 'Muter Lembang', '2026-12-21', [pt('Braga', -6.9175, 107.6096, '', 'Bandung'), pt('Lembang', -6.8118, 107.6175, '', 'Bandung Barat')])
    ]
  };
}

export function wrappedView(root, [id], cleanups) {
  const sample = id === 'demo' ? demo() : null;
  const period = sample ? sample.period : state.periods.find((p) => p.id === id);
  const trips = sample ? sample.trips : state.trips;
  const home = sample ? null : state.home;
  const back = () => { location.hash = period && !sample ? `#/periode/${period.id}` : '#/wrapped'; };
  const message = (title, body) => {
    const panel = document.getElementById('panel');
    panel.hidden = false;
    root.append(h('h2', {}, title), h('p', {}, body), h('button', { type: 'button', class: 'btn', onclick: back }, 'Balik'));
  };
  if (!period) { message('Wrapped ga ketemu', 'Periode ini ga ada.'); return; }
  if (!sample) {
    const window_ = wrappedWindow(period);
    if (window_.state === 'locked') { message('Belum kebuka', `Dibuka ${formatDate(window_.opens)} jam 00.00 WIB, ${window_.daysToOpen} hari lagi.`); return; }
    if (window_.state === 'expired') { message('Udah tutup', 'Wrapped periode ini udah lewat 14 hari. Data trip tetap aman.'); return; }
  }
  const slides = buildSlides(period, trips, home);
  if (!slides.length) { message('Belum ada yang direkap', 'Catat minimal satu trip di periode ini. Trip susulan langsung masuk.'); return; }

  const still = reducedMotion();
  const music = createMusic();
  let index = 0;
  let elapsed = 0;
  let last = 0;
  let paused = false;
  let held = false;
  let frame = 0;
  let slideCleanups = [];
  let ticker = null; // per-slide animation, receives progress 0..1
  const clearSlide = () => { ticker = null; slideCleanups.forEach((f) => f()); slideCleanups = []; };

  const canvas = h('canvas', { class: 'contours', 'aria-hidden': 'true' });
  const progress = h('div', { class: 'progress', 'aria-hidden': 'true' }, slides.map(() => h('i', {}, h('b'))));
  const stage = h('div', { class: 'stage', 'aria-live': 'polite' });
  const button = (name, label, onclick) => h('button', { type: 'button', class: 'round', 'aria-label': label, title: label, onclick }, icon(name));
  const pauseBtn = button('pause', 'Pause', () => setPaused(!paused));
  const muteBtn = button(isMuted() ? 'mute' : 'sound', 'Suara', () => {
    setMuted(!isMuted());
    fill(muteBtn, icon(isMuted() ? 'mute' : 'sound'));
    if (isMuted()) music.stop(); else if (!paused) music.start();
  });
  const shareBtn = h('button', { type: 'button', class: 'btn small', onclick: () => share() }, icon('share'), 'Bagikan slide ini');
  const dialog = h('dialog', { class: 'story', 'aria-label': `Wrapped: ${period.name}` },
    canvas, progress,
    h('div', { class: 'story-top' }, h('strong', {}, sample ? 'Wrapped (data contoh)' : `Wrapped ${period.name}`),
      h('div', { class: 'row' }, pauseBtn, muteBtn, button('close', 'Tutup', back))),
    stage,
    h('div', { class: 'story-nav' }, button('back', 'Slide sebelumnya', () => go(index - 1)), shareBtn, h('button', { type: 'button', class: 'btn accent small', onclick: () => go(index + 1) }, 'Lanjut')));

  function setPaused(value) {
    paused = value;
    dialog.classList.toggle('paused', paused);
    fill(pauseBtn, icon(paused ? 'play' : 'pause'));
    pauseBtn.setAttribute('aria-label', paused ? 'Lanjutkan' : 'Pause');
    music.setPaused(paused);
  }

  async function share() {
    const slide = slides[index];
    shareBtn.disabled = true;
    setPaused(true);
    try {
      const masked = buildSlides(period, trips, home, { mask: true }).find((s) => s.key === slide.key);
      const file = await slideImage(masked || slide, `liburans-wrapped-${slide.key}.png`);
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else download(file, file.name);
    } catch (err) {
      if (err.name !== 'AbortError') toast('Gambarnya gagal dibagikan. Coba lagi.');
    }
    shareBtn.disabled = false;
  }

  /* ---------- backdrop ---------- */

  const paint = canvas.getContext('2d');
  function contours(time, pulse) {
    const w = canvas.clientWidth;
    const hgt = canvas.clientHeight;
    const scale = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * scale)) { canvas.width = Math.round(w * scale); canvas.height = Math.round(hgt * scale); }
    paint.setTransform(scale, 0, 0, scale, 0, 0);
    const [bg, line] = TONES[slides[index].key] || TONES.cover;
    paint.fillStyle = bg;
    paint.fillRect(0, 0, w, hgt);
    paint.strokeStyle = line;
    const size = Math.max(w, hgt);
    const peaks = [[w * 0.12, hgt * 0.16, 1.7], [w * 0.9, hgt * 0.82, 4.1]];
    for (const [cx, cy, seed] of peaks) {
      for (let ring = 1; ring <= 11; ring++) {
        const radius = ring * size * 0.052 * (1 + pulse * 0.025);
        paint.globalAlpha = 0.36 * (1 - ring / 13) + pulse * 0.08;
        paint.lineWidth = ring % 4 === 0 ? 2.4 : 1.1;
        paint.beginPath();
        for (let i = 0; i <= 90; i++) {
          const a = (i / 90) * Math.PI * 2;
          const wobble = 1 + 0.13 * Math.sin(a * 3 + seed + time * 0.4 + ring * 0.35) + 0.06 * Math.sin(a * 7 - time * 0.7 + seed * ring);
          const x = cx + Math.cos(a) * radius * wobble;
          const y = cy + Math.sin(a) * radius * wobble;
          if (i) paint.lineTo(x, y); else paint.moveTo(x, y);
        }
        paint.stroke();
      }
    }
    paint.globalAlpha = 1;
  }

  /* ---------- slide content ---------- */

  const words = (text) => text.split(/\s+/).map((word, i) => {
    const span = h('span', { class: 'word' }, word);
    span.style.setProperty('--i', i);
    return [span, ' '];
  });
  const stagger = (el, i) => { el.style.setProperty('--i', i); return el; };

  function countUp(el, target) {
    if (still || target < 2) { el.textContent = target; return () => {}; }
    el.textContent = 0;
    return (ms) => { el.textContent = Math.round(target * (1 - (1 - Math.min(1, ms / 1400)) ** 3)); };
  }

  function replayMap(box, replay) {
    const view = createMap(box, { theme: theme() === 'light' ? 'light' : 'dark', interactive: false });
    const caption = h('p', { class: 'replay-caption' });
    if (!view) return { caption };
    slideCleanups.push(view.destroy);
    const pieces = replay.flatMap((t) => t.pieces.map((p) => ({ ...p, title: t.title, date: t.date, m: lineLength(p.line) })));
    const total = pieces.reduce((n, p) => n + p.m, 0) || 1;
    let shownTitle = '';
    const timer = setTimeout(() => view.fit(pieces.flatMap((p) => p.line), { padding: 30, duration: still ? 0 : 900 }), 150);
    slideCleanups.push(() => clearTimeout(timer));
    let lastCamera = 0;
    ticker = (ms) => {
      // Draw for 10 seconds after a short overview, then pull back to show everything.
      const part = still ? 1 : Math.max(0, Math.min(1, (ms - 1200) / 10000));
      let budget = part * total;
      const drawn = [];
      let head = null;
      let active = pieces[0];
      for (const p of pieces) {
        if (budget <= 0) break;
        const line = budget >= p.m ? p.line : sliceLine(p.line, budget);
        drawn.push({ line, color: p.color });
        head = line[line.length - 1];
        active = p;
        budget -= p.m;
      }
      view.setRoutes(drawn);
      if (active.title !== shownTitle) {
        shownTitle = active.title;
        fill(caption, h('strong', {}, active.title), h('span', {}, active.date));
      }
      const now = performance.now();
      if (head && !still && part < 1 && now - lastCamera > 450 && total > 3000) {
        lastCamera = now;
        view.map.easeTo({ center: [head[1], head[0]], zoom: Math.max(7, Math.min(13, 16 - Math.log2(total / 1000))), duration: 700, easing: (t) => t });
      }
      if (part === 1 && lastCamera !== -1) {
        lastCamera = -1;
        view.fit(pieces.flatMap((p) => p.line), { padding: 30, duration: still ? 0 : 1400 });
      }
    };
    return { caption };
  }

  function render(slide) {
    const parts = [h('p', { class: 'kicker' }, slide.kicker), h('h2', { class: `story-title${slide.key === 'jarak' ? ' huge' : ''}` }, words(slide.title))];
    if (slide.sub) parts.push(h('p', { class: 'slide-sub' }, slide.sub));
    const counters = [];
    if (slide.numbers) {
      parts.push(h('dl', { class: 'big-numbers' }, slide.numbers.map((n, i) => {
        const value = h('dd', { class: typeof n.value === 'number' ? '' : 'long' }, n.value);
        if (typeof n.value === 'number') counters.push(countUp(value, n.value));
        return stagger(h('div', {}, value, h('dt', {}, n.label)), i);
      })));
    }
    if (slide.bars) {
      parts.push(h('ul', { class: 'bars' }, slide.bars.map((b, i) => {
        const fillBar = h('i');
        fillBar.style.setProperty('--w', `${Math.max(6, b.share * 100)}%`);
        fillBar.style.setProperty('--c', b.color);
        return stagger(h('li', {}, h('span', {}, b.label), h('span', {}, b.value), fillBar), i);
      })));
    }
    let mapBox = null;
    if (slide.replay) {
      mapBox = h('div', { class: 'replay-map' });
      parts.push(mapBox);
    }
    if (slide.lines?.length) parts.push(h('ul', { class: 'slide-lines' }, slide.lines.map((l, i) => stagger(h('li', {}, h('strong', {}, l.text), h('span', {}, l.sub)), i))));
    if (slide.photos) parts.push(h('ul', { class: 'slide-photos' }, slide.photos.map((p, i) => stagger(h('li', {}, storedImage(p.id, p.caption, slideCleanups), h('span', {}, p.caption)), i))));
    if (slide.key === 'tutup') {
      parts.push(h('div', { class: 'row' },
        !sample && h('button', { type: 'button', class: 'btn accent', onclick: () => { setPaused(true); exportDialog(period, trips, home); } }, 'Simpan semua / PDF'),
        h('button', { type: 'button', class: 'btn', onclick: () => go(0) }, 'Putar ulang'),
        h('button', { type: 'button', class: 'btn ghost', onclick: back }, 'Selesai')));
    }
    fill(stage, h('article', { class: `slide slide-${slide.key}` }, parts));
    if (counters.length) ticker = (ms) => counters.forEach((c) => c(ms));
    if (mapBox) {
      const { caption } = replayMap(mapBox, slide.replay);
      mapBox.after(caption);
    }
  }

  function go(to) {
    if (to < 0 || to >= slides.length) return;
    index = to;
    elapsed = 0;
    clearSlide();
    render(slides[index]);
    stage.scrollTop = 0;
    [...progress.children].forEach((el, i) => el.firstChild.style.setProperty('transform', `scaleX(${i < index ? 1 : 0})`));
  }

  function loop(now) {
    const delta = last ? Math.min(100, now - last) : 0;
    last = now;
    const slide = slides[index];
    const length = DURATION[slide.key] || 7000;
    if (!paused && !held) elapsed += delta;
    ticker?.(elapsed);
    const pulse = still || paused ? 0 : music.pulse();
    contours(still ? 0 : now / 1000, pulse);
    dialog.style.setProperty('--pulse', pulse.toFixed(3));
    const done = Math.min(1, elapsed / length);
    progress.children[index].firstChild.style.setProperty('transform', `scaleX(${done})`);
    // With reduced motion nothing moves on by itself.
    if (done >= 1 && !still && index < slides.length - 1) go(index + 1);
    frame = requestAnimationFrame(loop);
  }

  /* ---------- input ---------- */

  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') go(index + 1);
    else if (e.key === 'ArrowLeft') go(index - 1);
    else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); setPaused(!paused); }
  });
  let down = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a')) return;
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    held = true;
  });
  const release = (e) => {
    held = false;
    if (!down) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    const quick = performance.now() - down.t < 300;
    down = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
    else if (quick && Math.abs(dy) < 12 && Math.abs(dx) < 12) go(index + (e.clientX < innerWidth * 0.3 ? -1 : 1));
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', () => { held = false; down = null; });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); back(); });
  // A second Escape can close the dialog without a cancel event.
  let leaving = false;
  dialog.addEventListener('close', () => { if (!leaving) back(); });
  const hidden = () => { if (document.hidden) setPaused(true); };
  document.addEventListener('visibilitychange', hidden);

  document.body.append(dialog);
  dialog.showModal();
  music.start();
  go(0);
  frame = requestAnimationFrame(loop);
  cleanups.push(() => {
    cancelAnimationFrame(frame);
    clearSlide();
    music.stop();
    document.removeEventListener('visibilitychange', hidden);
    document.querySelectorAll('dialog.dialog').forEach((d) => d.close());
    leaving = true;
    dialog.close();
    dialog.remove();
  });
}
