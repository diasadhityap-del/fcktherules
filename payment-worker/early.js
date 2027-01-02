/* Early pre-order: akses awal dengan harga lebih murah, sebelum pre-order dibuka untuk umum.
   Satu rumus untuk toko (script.js), server bayar (payment-worker/worker.js), dan pembuat halaman produk (tools/).
   Diisi dari admin, di dokumen produk: early = { aktif, harga, sampai (waktu ISO), catatan, privat, kode }.
   privat = tidak tampil di mana pun di toko selama early berjalan, hanya dibuka lewat /early-{kode}.
   Stok early (opsional) = satu angka di koleksi "stok", dokumen idStokEarly. Tanpa dokumen itu = tidak dibatasi; 0 = habis sampai pre-order dibuka.
   Ditaruh di folder ini supaya server bayar ikut dipasang ulang setiap aturannya berubah. Naikkan juga ?v= di script.js. */
const angka = v => Number(String(v ?? '').replace(/\D/g, '')) || 0;

// Pengaturan yang sah, atau null. Waktunya belum dilihat di sini.
export function earlyDari(p) {
    const e = p && p.early;
    if (!e || !e.aktif || String(p.badge || '').toLowerCase() !== 'pre' || p.poClosed) return null;
    const harga = angka(e.harga), sampai = Date.parse(e.sampai);
    return harga > 0 && harga < angka(p.harga) && sampai > 0 ? { harga, sampai, catatan: String(e.catatan || '').trim(), privat: !!e.privat, kode: /^[a-z0-9]{8,20}$/.test(e.kode) ? e.kode : '' } : null;
}
export const earlyJalan = (early, kini = Date.now()) => !!early && kini < early.sampai;
export const pidStokEarly = early => early && early.kode ? 'early__' + early.kode : '';
export const idStokEarly = early => pidStokEarly(early) && pidStokEarly(early) + '__-__-';   // sama dengan stokIdAks(pidStokEarly) di firebase.js
export const earlyPrivat = (early, kini) => earlyJalan(early, kini) && early.privat;
export const hargaSekarang = (p, kini) => { const e = earlyDari(p); return earlyJalan(e, kini) ? e.harga : angka(p.harga); };
