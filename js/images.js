// Photos are re-encoded, which also drops EXIF location. Speedometer PNGs are kept as they are.
const MAX_SIDE = 1600;
const MAX_PNG = 10 * 1024 * 1024;

export async function preparePhoto(file) {
  if (!/^image\//.test(file.type)) throw new Error(`${file.name} bukan gambar.`);
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`${file.name} tidak bisa dibaca browser ini.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal mengolah foto.'))), 'image/jpeg', 0.82));
}

export async function preparePng(file) {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((b, i) => head[i] === b)) throw new Error(`${file.name} bukan file PNG.`);
  if (file.size > MAX_PNG) throw new Error(`${file.name} lebih besar dari 10 MB.`);
  return new Blob([file], { type: 'image/png' });
}
