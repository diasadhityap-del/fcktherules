# Gloriam

Repo ini adalah web toko **Gloriam**, https://gloriam.id. FvcktheRules (FRLS) sudah digabung ke sini: satu web, satu database, satu admin.

- Nama yang tampil ke pengunjung selalu **Gloriam**. Nama teknis lama dibiarkan karena menggantinya akan memutus data: project Firebase `fvcktherules-store`, Worker `fvck-pay`, `ftr-track.js`, kode pesanan lama berawalan `FVCK-`.
- Bagian lain: game, city, ai, rail, jurnal, dan admin, semuanya `<nama>.gloriam.id` dengan repo masing-masing. `gloriam.id/game` dan sejenisnya (folder `game/`, `city/`, ...) hanya pengalih.
- `gloriam.id/lineup` = halaman semua link, `lineup/index.html`. Alamat lama `gloriam.id/list` hanya pengalih ke sana, jangan dihapus.
- Tema ada lima, dipilih di admin: `default` = Hitam Putih (`style.css` + `hitamputih.css`), `ceria` = tampilan hijau ungu yang lama (`style.css` saja), `warna`, `angin`, `lapang` (folder `tema/`).
- Setelah mengubah file `.js` atau `.css`, naikkan `?v=` di semua tempat yang memuatnya. `404.html` harus sama dengan `index.html`.

## Database Gloriam lama

Isi `gloriam-store` disalin ke database toko ini oleh `payment-worker/salin.js`, tiap jam menit ke-7. Hanya menyalin: database lama tidak pernah diubah dan data yang sudah ada di sini tidak ditimpa.
Hasil penyalinan pertama tercatat di `settings/salinGloriam`.

## Cadangan

Web FvcktheRules lama disimpan utuh di repo `gloriammakestand/gloriam.id` dengan alamat fucktherules.my.id. Cloudflare mengalihkan pengunjungnya ke gloriam.id. Cara membukanya lagi ada di CLAUDE.md repo itu.
