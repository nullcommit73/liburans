// Draws slides to 1080x1920 canvases. Routes are drawn on a chart grid, without map tiles.
import { h, fill, download, toast, closeOnBackdrop } from './util.js';
import { getFile } from './store.js';
import { buildSlides } from './slides.js';

const W = 1080;
const H = 1920;
const C = { paper: '#f4f1ea', navy: '#0f2b46', red: '#c0392b', sand: '#d9b26f', muted: '#566879', white: '#ffffff' };
const DISPLAY = '"Bebas Neue", sans-serif';
const BODY = '"Merriweather Sans", sans-serif';

function wrapText(ctx, text, maxWidth, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [''];
  for (const word of words) {
    const last = lines.length - 1;
    const next = lines[last] ? `${lines[last]} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) lines[last] = next;
    else if (lines[last]) lines.push(word);
    else lines[last] = word;
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] += '...';
  }
  return lines;
}

function text(ctx, value, x, y, { size, font = BODY, weight = 400, color = C.navy, max = W - 160, lines = 2, leading = 1.25 }) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  const rows = wrapText(ctx, value, max, lines);
  rows.forEach((row, i) => ctx.fillText(row, x, y + i * size * leading, max));
  return y + rows.length * size * leading;
}

function compass(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = C.navy;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = i === 3 ? C.red : C.navy;
    ctx.beginPath(); ctx.moveTo(0, -r * 1.25); ctx.lineTo(r * 0.22, 0); ctx.lineTo(-r * 0.22, 0); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function stripes(ctx, y) {
  for (let x = 0, i = 0; x < W; x += 60, i++) {
    ctx.fillStyle = i % 2 ? C.paper : C.navy;
    ctx.fillRect(x, y, 60, 26);
  }
}

function drawRoutes(ctx, routes, x, y, w, hgt) {
  ctx.fillStyle = C.white;
  ctx.fillRect(x, y, w, hgt);
  ctx.strokeStyle = 'rgba(15,43,70,0.12)';
  ctx.lineWidth = 2;
  for (let gx = x; gx <= x + w; gx += w / 8) { ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + hgt); ctx.stroke(); }
  for (let gy = y; gy <= y + hgt; gy += hgt / 8) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); }

  const points = routes.flatMap((r) => r.points);
  if (!points.length) return;
  const k = Math.cos((points.reduce((s, p) => s + p.lat, 0) / points.length) * Math.PI / 180);
  const xs = points.map((p) => p.lng * k);
  const ys = points.map((p) => -p.lat);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((w - 140) / Math.max(maxX - minX, 0.01), (hgt - 140) / Math.max(maxY - minY, 0.01));
  const px = (p) => x + w / 2 + (p.lng * k - (minX + maxX) / 2) * scale;
  const py = (p) => y + hgt / 2 + (-p.lat - (minY + maxY) / 2) * scale;

  for (const r of routes) {
    ctx.strokeStyle = r.leg === 'pergi' ? C.navy : C.red;
    ctx.lineWidth = 7;
    ctx.setLineDash(r.leg === 'pergi' ? [] : [18, 14]);
    ctx.beginPath();
    r.points.forEach((p, i) => (i ? ctx.lineTo(px(p), py(p)) : ctx.moveTo(px(p), py(p))));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const p of points) {
    ctx.fillStyle = C.sand;
    ctx.strokeStyle = C.navy;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(px(p), py(p), 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Name the places so the chart reads without a coastline. Skip labels that would collide.
  ctx.font = `700 26px ${BODY}`;
  const taken = [];
  for (const p of points) {
    const label = p.label.length > 24 ? `${p.label.slice(0, 22)}...` : p.label;
    const tw = ctx.measureText(label).width;
    const lx = px(p) + 20 + tw > x + w - 8 ? px(p) - 20 - tw : px(p) + 20;
    const box = { x: lx, y: py(p) - 16, w: tw, h: 32 };
    if (taken.some((t) => box.x < t.x + t.w && t.x < box.x + box.w && box.y < t.y + t.h && t.y < box.y + box.h)) continue;
    taken.push(box);
    ctx.fillStyle = C.white;
    ctx.fillRect(box.x - 4, box.y, box.w + 8, box.h);
    ctx.fillStyle = C.navy;
    ctx.fillText(label, box.x, box.y + 2);
    if (taken.length === 10) break;
  }
}

async function loadImage(id) {
  const blob = await getFile(id);
  if (!blob) return null;
  try { return await createImageBitmap(blob); } catch { return null; }
}

function contain(ctx, img, x, y, w, hgt) {
  const s = Math.min(w / img.width, hgt / img.height);
  ctx.drawImage(img, x + (w - img.width * s) / 2, y + (hgt - img.height * s) / 2, img.width * s, img.height * s);
}

async function fonts() {
  await Promise.all([`80px ${DISPLAY}`, `400 30px ${BODY}`, `700 30px ${BODY}`].map((f) => document.fonts.load(f).catch(() => {})));
}

function base() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, H);
  stripes(ctx, 0);
  stripes(ctx, H - 26);
  compass(ctx, W - 130, 150, 50);
  return { canvas, ctx };
}

function footer(ctx, hasPlaces) {
  text(ctx, 'liburans', 80, H - 120, { size: 52, font: DISPLAY, color: C.red });
  if (hasPlaces) text(ctx, 'Data lokasi © OpenStreetMap contributors', 330, H - 100, { size: 24, color: C.muted, max: 670, lines: 1 });
}

async function renderSlide(slide) {
  const { canvas, ctx } = base();
  let y = text(ctx, slide.kicker, 80, 110, { size: 34, weight: 700, color: C.red, max: 780 });
  y = text(ctx, slide.title, 80, y + 24, { size: 112, font: DISPLAY, max: 840, lines: 3, leading: 1.02 }) + 30;
  if (slide.sub) y = text(ctx, slide.sub, 80, y, { size: 38, color: C.muted, lines: 4 }) + 30;

  if (slide.numbers) {
    slide.numbers.forEach((n, i) => {
      const x = 80 + (i % 2) * 480;
      const ny = y + Math.floor(i / 2) * 270;
      text(ctx, n.value, x, ny, { size: typeof n.value === 'number' ? 170 : 92, font: DISPLAY, max: 440, lines: 1 });
      text(ctx, n.label, x, ny + 180, { size: 32, color: C.muted, max: 440 });
    });
  }
  if (slide.map) {
    drawRoutes(ctx, slide.map, 80, y, 920, 900);
    y += 940;
  }
  if (slide.photos) {
    const cols = slide.photos.length === 1 ? 1 : 2;
    const rows = Math.ceil(slide.photos.length / cols);
    const cw = (920 - (cols - 1) * 24) / cols;
    const ch = Math.min(1000, (H - y - 180) / rows);
    for (const [i, photo] of slide.photos.entries()) {
      const img = await loadImage(photo.id);
      const x = 80 + (i % cols) * (cw + 24);
      const py = y + Math.floor(i / cols) * ch;
      ctx.fillStyle = C.white;
      ctx.fillRect(x, py, cw, ch - 24);
      if (img) { contain(ctx, img, x + 10, py + 10, cw - 20, ch - 100); img.close(); }
      text(ctx, photo.caption, x + 14, py + ch - 76, { size: 26, max: cw - 28, lines: 1 });
    }
  }
  if (slide.lines) {
    let shown = 0;
    for (const line of slide.lines) {
      if (y > H - 330) break;
      y = text(ctx, line.text, 80, y, { size: 44, weight: 700, lines: 3 });
      y = text(ctx, line.sub, 80, y + 4, { size: 30, color: C.muted }) + 34;
      shown++;
    }
    if (shown < slide.lines.length) text(ctx, `dan ${slide.lines.length - shown} lainnya`, 80, y, { size: 32, color: C.red });
  }
  footer(ctx, ['peta', 'daftar', 'momen', 'cover'].includes(slide.key));
  return canvas;
}

async function renderSummary(slides) {
  const { canvas, ctx } = base();
  const cover = slides[0];
  let y = text(ctx, cover.kicker, 80, 110, { size: 34, weight: 700, color: C.red, max: 780 });
  y = text(ctx, cover.title, 80, y + 24, { size: 104, font: DISPLAY, max: 840, leading: 1.02 }) + 16;
  y = text(ctx, cover.sub, 80, y, { size: 34, color: C.muted }) + 40;
  const map = slides.find((s) => s.map);
  if (map) { drawRoutes(ctx, map.map, 80, y, 920, 820); y += 870; }
  slides.find((s) => s.numbers).numbers.slice(0, 6).forEach((n, i) => {
    const x = 80 + (i % 3) * 315;
    const ny = y + Math.floor(i / 3) * 170;
    text(ctx, n.value, x, ny, { size: typeof n.value === 'number' ? 104 : 56, font: DISPLAY, max: 290, lines: 1 });
    text(ctx, n.label, x, ny + 108, { size: 24, color: C.muted, max: 290 });
  });
  footer(ctx, true);
  return canvas;
}

const toBlob = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal membuat gambar.'))), 'image/png'));

export function exportDialog(period, trips, home) {
  let mask = true;
  let urls = [];
  const output = h('div', { class: 'export-output', 'aria-live': 'polite' });
  const release = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
  const buttons = [];
  const slides = () => buildSlides(period, trips, home, { mask });
  const slug = period.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rekap';

  async function run(work) {
    buttons.forEach((b) => { b.disabled = true; });
    release();
    fill(output, h('p', {}, 'Menyiapkan...'));
    try {
      await fonts();
      await work();
    } catch (err) {
      fill(output, h('p', { class: 'error' }, err.message || 'Gagal membuat ekspor.'));
    }
    buttons.forEach((b) => { b.disabled = false; });
  }

  async function show(canvases, names) {
    const files = [];
    for (const [i, canvas] of canvases.entries()) files.push(new File([await toBlob(canvas)], names[i], { type: 'image/png' }));
    const share = navigator.canShare?.({ files }) && h('button', {
      type: 'button', class: 'btn accent',
      onclick: () => navigator.share({ files }).catch((e) => { if (e.name !== 'AbortError') toast('Tidak bisa membagikan. Pakai tombol unduh.'); })
    }, 'Bagikan');
    fill(output, share, h('ul', { class: 'thumbs' }, files.map((file) => {
      const url = URL.createObjectURL(file);
      urls.push(url);
      return h('li', {},
        h('img', { src: url, alt: `Pratinjau ${file.name}` }),
        h('button', { type: 'button', class: 'btn small', onclick: () => download(file, file.name) }, 'Unduh'));
    })));
  }

  const action = (label, work) => {
    const button = h('button', { type: 'button', class: 'btn', onclick: () => run(work) }, label);
    buttons.push(button);
    return button;
  };

  const dialog = h('dialog', { class: 'dialog wide' },
    h('h2', {}, 'Simpan rekap'),
    h('p', {}, 'Rekap dibagikan sebagai gambar atau PDF. Tautan tidak tersedia karena datanya hanya ada di perangkat ini.'),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: true, onchange: (e) => { mask = e.target.checked; release(); fill(output); } }),
      'Samarkan titik rumah'),
    h('p', { class: 'hint' }, 'Teks yang kamu tulis sendiri (judul, cerita, keterangan foto) dan isi foto tidak ikut disamarkan.'),
    h('div', { class: 'row' },
      action('Gambar ringkasan 9:16', async () => show([await renderSummary(slides())], [`liburans-${slug}.png`])),
      action('Gambar per slide', async () => {
        const list = slides();
        const canvases = [];
        for (const s of list) canvases.push(await renderSlide(s));
        await show(canvases, list.map((s, i) => `liburans-${slug}-${i + 1}-${s.key}.png`));
      }),
      action('Cetak / PDF', async () => {
        const root = document.getElementById('print-root');
        const images = [];
        for (const s of slides()) images.push(h('img', { src: (await renderSlide(s)).toDataURL('image/png'), alt: s.title }));
        fill(root, images);
        await Promise.all(images.map((i) => i.decode().catch(() => {})));
        fill(output, h('p', {}, 'Di menu cetak, pilih "Simpan sebagai PDF".'));
        window.print();
      })),
    output,
    h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn ghost', onclick: () => dialog.close() }, 'Tutup')));

  closeOnBackdrop(dialog);
  dialog.addEventListener('close', () => { release(); fill(document.getElementById('print-root')); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}
