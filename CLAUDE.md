# Dua toko, satu kode: FRLS dan Gloriam

- **FRLS** = FvcktheRules, repo ini (`diasadhityap-del/fcktherules`), web fucktherules.my.id. Ini web **induk**.
- **Gloriam** = repo `gloriammakestand/gloriam.id`, web gloriam.id. Temanya **hitam putih penuh**.
- Pemiliknya satu. Produk, pesanan, dan database tetap terpisah.

Perubahan di `main` repo ini disalin otomatis ke Gloriam, dicek tiap 15 menit. Arahnya hanya FRLS ke Gloriam.

## Fitur baru ditaruh di mana?

| Fitur untuk | Ubah di | Yang harus dilakukan |
|---|---|---|
| **Dua-duanya** (kalau tidak disebut apa-apa) | repo ini saja | Tidak ada. Gloriam ikut sendiri. Jangan diubah manual di sana juga |
| **Hanya FRLS** | repo ini | Pesan commit memuat `[khusus frls]` |
| **Hanya Gloriam** | repo gloriam.id | Tidak akan balik ke sini |

`[khusus frls]` berlaku untuk seluruh commit, jadi jangan dicampur dengan fitur untuk dua toko.
Kalau lewat pull request, tulis juga di judul pull request-nya, karena yang dibaca adalah commit gabungannya.

## Yang disalin

- `index.html`, `wilayah.json`, `tools/pratinjau-produk.mjs`
- file `.js`, `.css`, dan `.svg` di folder utama
- isi folder `coba-foto/`

**Tidak disalin:** `admin*`, `journal*`, `sw.js`, `tema/`, `manifest.json`, gambar di folder utama, halaman produk, dan semua folder worker.
Admin memang satu untuk dua toko, ada di repo `trading-dot/admin`.

## Yang dijaga saat menyalin

- Yang digabung hanya baris yang berubah, jadi nama, logo, link, slogan, dan database Gloriam tetap.
- Warna di gaya baru (CSS dan `style="..."`) otomatis jadi abu-abu yang terang gelapnya sama. Warna yang ditulis di dalam kode JavaScript tidak ikut diubah, jadi pakai `var(--...)` atau CSS.
- Nomor versi `?v=` diurus sendiri oleh penyalin. Di repo ini tetap dinaikkan manual.
- Sebelum dipasang, web dibuka di Chrome dan produknya harus muncul.

## Kalau penyalin berhenti

Ada laporan di tab **Issues** repo gloriam.id. Penyebabnya biasanya: baris yang diubah memang berbeda di kedua toko, baris baru menyebut nama atau alamat FRLS, atau tesnya gagal.

1. Kerjakan perubahan itu di repo gloriam.id dengan isi yang cocok untuk Gloriam.
2. Isi `.induk-frls` di sana dengan kode lengkap commit FRLS yang sudah dikerjakan, supaya penyalin lanjut dari situ.
3. Tutup Issue-nya. Selama masih terbuka, laporan baru tidak dibuat.

Menjalankan langsung tanpa menunggu: repo gloriam.id > Actions > **Salin fitur dari FvcktheRules** > Run workflow.
Kodenya di `tools/salin-induk.mjs` repo gloriam.id, tesnya `node tools/salin-induk.test.mjs`.
