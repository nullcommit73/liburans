// Draws slides to 1080x1920 images, with a real map behind the routes when it can be loaded.
import { h, fill, download, toast, closeOnBackdrop } from './util.js';
import { getFile } from './store.js';
import { buildSlides } from './slides.js';
import { createMap } from './map.js';

const W = 1080;
const H = 1920;
const C = { bg: '#141b23', card: '#1c3540', text: '#f2f6f7', muted: '#a9c2c9', orange: '#ff8a1f', line: '#2f5560' };
const FONT = '"Figtree", sans-serif';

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

function text(ctx, value, x, y, { size, weight = 400, color = C.text, max = W - 160, lines = 2, leading = 1.2 }) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  const rows = wrapText(ctx, value, max, lines);
  rows.forEach((row, i) => ctx.fillText(row, x, y + i * size * leading, max));
  return y + rows.length * size * leading;
}

function card(ctx, x, y, w, hgt, color = C.card) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, hgt, 28);
  ctx.fill();
}

// Renders the routes on an off-screen map and copies the result. Falls back to a plain grid.
async function drawMap(ctx, replay, x, y, w, hgt) {
  const pieces = replay.flatMap((t) => t.pieces);
  const points = pieces.flatMap((p) => p.line);
  if (!points.length) return;
  const box = h('div', { class: 'snapshot' });
  box.style.setProperty('width', `${w / 2}px`);
  box.style.setProperty('height', `${hgt / 2}px`);
  document.body.append(box);
  let view = null;
  try {
    view = createMap(box, { theme: 'dark', interactive: false, snapshot: true });
    if (view) {
      const ready = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), 9000);
        view.map.once('load', () => {
          view.setRoutes(pieces);
          view.fit(points, { padding: 36, duration: 0 });
          view.map.once('idle', () => { clearTimeout(timer); resolve(true); });
        });
      });
      if (ready) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, w, hgt, 28);
        ctx.clip();
        ctx.drawImage(view.map.getCanvas(), x, y, w, hgt);
        ctx.restore();
        return;
      }
    }
    drawGrid(ctx, pieces, points, x, y, w, hgt);
  } finally {
    view?.destroy();
    box.remove();
  }
}

function drawGrid(ctx, pieces, points, x, y, w, hgt) {
  card(ctx, x, y, w, hgt);
  const k = Math.cos((points.reduce((s, p) => s + p[0], 0) / points.length) * Math.PI / 180);
  const xs = points.map((p) => p[1] * k);
  const ys = points.map((p) => -p[0]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((w - 120) / Math.max(maxX - minX, 0.01), (hgt - 120) / Math.max(maxY - minY, 0.01));
  const px = (p) => x + w / 2 + (p[1] * k - (minX + maxX) / 2) * scale;
  const py = (p) => y + hgt / 2 + (-p[0] - (minY + maxY) / 2) * scale;
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  for (const piece of pieces) {
    ctx.strokeStyle = piece.color;
    ctx.beginPath();
    piece.line.forEach((p, i) => (i ? ctx.lineTo(px(p), py(p)) : ctx.moveTo(px(p), py(p))));
    ctx.stroke();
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

const fonts = () => Promise.all([400, 600, 800].map((w) => document.fonts.load(`${w} 40px Figtree`).catch(() => {})));

function base() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.orange;
  ctx.fillRect(0, 0, W, 18);
  return { canvas, ctx };
}

function footer(ctx, hasMap) {
  text(ctx, 'liburans', 80, H - 120, { size: 52, weight: 800, color: C.orange });
  if (hasMap) text(ctx, '© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles', 340, H - 100, { size: 22, color: C.muted, max: 660, lines: 1 });
}

async function renderSlide(slide) {
  await fonts();
  const { canvas, ctx } = base();
  let y = text(ctx, slide.kicker, 80, 110, { size: 36, weight: 600, color: C.orange });
  y = text(ctx, slide.title, 80, y + 20, { size: slide.key === 'jarak' ? 170 : 108, weight: 800, lines: 3, leading: 1.05 }) + 28;
  if (slide.sub) y = text(ctx, slide.sub, 80, y, { size: 38, color: C.muted, lines: 4 }) + 30;

  if (slide.numbers) {
    slide.numbers.forEach((n, i) => {
      const x = 80 + (i % 2) * 470;
      const ny = y + Math.floor(i / 2) * 290;
      card(ctx, x, ny, 450, 260);
      text(ctx, n.value, x + 30, ny + 34, { size: typeof n.value === 'number' ? 140 : 58, weight: 800, max: 390, lines: typeof n.value === 'number' ? 1 : 2 });
      text(ctx, n.label, x + 30, ny + 196, { size: 30, color: C.muted, max: 390, lines: 1 });
    });
  }
  if (slide.bars) {
    for (const bar of slide.bars) {
      text(ctx, bar.label, 80, y, { size: 44, weight: 800, max: 500, lines: 1 });
      ctx.textAlign = 'right';
      text(ctx, bar.value, W - 80, y + 6, { size: 34, color: C.muted, max: 400, lines: 1 });
      ctx.textAlign = 'left';
      card(ctx, 80, y + 64, Math.max(60, 920 * bar.share), 44, bar.color);
      y += 160;
    }
  }
  if (slide.replay) {
    await drawMap(ctx, slide.replay, 80, y, 920, 980);
    y += 1020;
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
      card(ctx, x, py, cw, ch - 24);
      if (img) { contain(ctx, img, x + 12, py + 12, cw - 24, ch - 110); img.close(); }
      text(ctx, photo.caption, x + 18, py + ch - 78, { size: 28, max: cw - 36, lines: 1 });
    }
  }
  if (slide.lines) {
    let shown = 0;
    for (const line of slide.lines) {
      if (y > H - 330) break;
      y = text(ctx, line.text, 80, y, { size: 46, weight: 800, lines: 3 });
      y = text(ctx, line.sub, 80, y + 4, { size: 30, color: C.muted }) + 34;
      shown++;
    }
    if (shown < slide.lines.length) text(ctx, `dan ${slide.lines.length - shown} lainnya`, 80, y, { size: 32, color: C.orange });
  }
  footer(ctx, !!slide.replay);
  return canvas;
}

const toBlob = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal bikin gambar.'))), 'image/png'));

export async function slideImage(slide, name) {
  return new File([await toBlob(await renderSlide(slide))], name, { type: 'image/png' });
}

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
    fill(output, h('p', {}, 'Menyiapkan gambar...'));
    try {
      await work();
    } catch (err) {
      fill(output, h('p', { class: 'error' }, err.message || 'Gagal bikin ekspor.'));
    }
    buttons.forEach((b) => { b.disabled = false; });
  }

  async function show(list) {
    const files = [];
    for (const [i, s] of list.entries()) files.push(await slideImage(s, `liburans-${slug}-${i + 1}-${s.key}.png`));
    const share = navigator.canShare?.({ files }) && h('button', {
      type: 'button', class: 'btn accent',
      onclick: () => navigator.share({ files }).catch((e) => { if (e.name !== 'AbortError') toast('Ga bisa dibagikan. Pakai tombol unduh.'); })
    }, 'Bagikan semua');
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
    h('h2', {}, 'Simpan Wrapped'),
    h('p', {}, 'Disimpan sebagai gambar atau PDF. Ga ada tautan, karena datanya cuma ada di perangkat ini.'),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: true, onchange: (e) => { mask = e.target.checked; release(); fill(output); } }),
      'Samarkan titik rumah'),
    h('p', { class: 'hint' }, 'Teks yang kamu tulis sendiri (judul, cerita, keterangan foto) dan isi foto ga ikut disamarkan.'),
    h('div', { class: 'row' },
      action('Semua slide (PNG)', () => show(slides())),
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
