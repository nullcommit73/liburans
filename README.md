# liburans

Website untuk mencatat perjalanan liburan, melihat jejaknya di peta OpenStreetMap, dan membuka rekapnya setelah periode liburan selesai.

## Menjalankan

Tidak ada langkah build. Sajikan folder ini lewat server statis:

```
python3 -m http.server 8000
```

Lalu buka `http://localhost:8000`. Membuka `index.html` langsung dari file tidak bisa: modul JavaScript diblokir dan server tile menolak permintaan tanpa Referer.

Untuk GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / root**. Semua path relatif dan routing memakai `#`, jadi muat ulang tidak menghasilkan 404.

Tes logika (Node 20 atau lebih baru):

```
npm test
```

## Aturan

| Hal | Aturan |
|---|---|
| Periode | Libur Akhir Tahun, Libur Naik Kelas, Libur Lainnya. Tanggal awal dan akhir ikut dihitung. |
| Preset | Libur Akhir Tahun 14 Desember 2026 sampai 10 Januari 2027, dibuat sekali, boleh diubah atau dihapus. |
| Masuk periode | Ditentukan tanggal berangkat. Kalau cocok dengan beberapa periode, pengguna memilih. |
| Jarak | Garis lurus antar titik (haversine). Bukan jarak jalan. |
| Durasi | Hanya kalau jam berangkat dan jam tiba terisi. Zona WIB, WITA, atau WIT per jam. |
| Lokasi sama | Berjarak 200 meter atau kurang. Titik rumah tidak dihitung. Tanpa titik rumah, titik berangkat tiap perjalanan yang tidak dihitung. |
| Rekap | Dibuka sehari setelah periode selesai (Asia/Jakarta) selama 14 hari kalender. Mengubah tanggal periode menghitung ulang. |

## Data

Semua tersimpan di IndexedDB browser: periode, perjalanan, gambar, dan titik rumah. Tidak ada akun atau sinkronisasi. Draf form, tema, dan cache pencarian ada di localStorage.

```
period { id, type, name, description, start, end, createdAt }
trip   { id, title, startDate, endDate, periodId, startTime, startZone, endTime, endZone,
         story, notes, transport, favorite,
         legs: { pergi: [point], pulang: [point] },
         photos: [{ id, kind: "foto" | "gps", caption }] }
point  { label, lat, lng, order, type, admin: { kota, provinsi } }
```

Backup: halaman **Data → Unduh backup**. Pulihkan lewat halaman yang sama, pilih gabung atau ganti semua.

## Layanan luar

- Tile: `https://tile.openstreetmap.org/{z}/{x}/{y}.png` ([aturan](https://operations.osmfoundation.org/policies/tiles/))
- Pencarian dan nama titik: `https://nominatim.openstreetmap.org` ([aturan](https://operations.osmfoundation.org/policies/nominatim/))

Keduanya layanan sukarela tanpa jaminan ketersediaan. Pencarian hanya berjalan saat tombol Cari ditekan, diantre satu permintaan per 1,1 detik per tab, dan di-cache. Batas 1 permintaan per detik berlaku untuk gabungan semua pengguna, jadi situs ini cocok untuk pemakaian pribadi dan segelintir teman, bukan publik luas.

## Batasan

- Tidak ada rute mengikuti jalan.
- Tidak bisa dipakai offline.
- Rekap dibagikan sebagai gambar atau PDF, bukan tautan.
- Gambar ekspor memperlihatkan garis rute di atas grid, tanpa bentuk pulau.
- Tanggal rekap memakai jam perangkat, jadi bisa diakali dengan mengubah jam.

## Pihak ketiga

Leaflet 1.9.4 (BSD-2-Clause, `vendor/leaflet/LICENSE`), font Bebas Neue dan Merriweather Sans (OFL, `fonts/`), data peta © OpenStreetMap contributors (ODbL).
