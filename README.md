# liburans

Peta trip liburan bergaya game. Rute digambar lewat jalan atau rel yang sebenarnya, dan setiap periode liburan ditutup dengan Wrapped.

Buka: https://nullcommit73.github.io/liburans/

## Yang ada di v2

- **Peta utama** semua trip, dengan filter periode dan moda, mode gelap dan terang.
- **SRM (Smart Route Measure)**: tambah titik lewat pencarian atau ketuk peta, pilih moda tiap segmen, lalu convert. Moda: mobil (boleh tol atau tidak), motor, KRL, LRT, MRT, kereta, Whoosh, jalan kaki, sepeda, pesawat, kapal.
- **Titik bantu**: geser tombol + di tengah garis kalau rute hitungan salah jalan. Titik bantu tidak dihitung sebagai tempat.
- **Wrapped**: putar ulang rute, musik yang dibuat dari kode, latar yang ikut ketukan, gambar per slide, PDF.
- Profil dan avatar, bisa dipasang ke layar utama HP, backup JSON.

Trip dari v1 tetap ada sebagai garis manual sampai dipindah ke SRM. Backup v1 masih bisa dipulihkan.

## Cara pakai

Panduan PC dan HP ada di tombol `?` di dalam aplikasi.

1. Pencet **+ Trip**, isi judul dan tanggal.
2. Tambah titik berangkat dan tujuan.
3. Pilih moda, lalu **Gas convert rute**.
4. Simpan.

## Data dan privasi

Tanpa akun. Trip, cerita, dan foto disimpan di browser. Yang keluar dari perangkat:

| Layanan | Dikirim |
|---|---|
| OpenFreeMap | permintaan potongan peta |
| Photon (komoot) | kata pencarian, koordinat yang dicari namanya |
| Valhalla FOSSGIS | koordinat rute jalan |

Server publik ini gratis dan tanpa jaminan. Permintaan rute dibatasi satu per detik.

## Data rel

`data/rail-id.json` dibuat dari OpenStreetMap oleh workflow **Data rel** (`.github/workflows/rail-data.yml`). Untuk memperbarui: tab **Actions** di GitHub, pilih **Data rel**, lalu **Run workflow**. Jarak dan jalur rel mengikuti kelengkapan data OSM saat file dibuat.

## Pengembangan

Tanpa build. Sajikan folder ini dengan server statis, misalnya `python3 -m http.server`. Tes logika: `npm test`.

Demo Wrapped dengan data contoh (tidak disimpan): `#/wrapped/demo`.

## Kredit

Data peta © OpenStreetMap contributors (ODbL). Tile dari OpenFreeMap dan OpenMapTiles. MapLibre GL JS (BSD-3). Font Figtree (OFL).
