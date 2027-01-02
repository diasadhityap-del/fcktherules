/* Early pre-order: akses awal dengan harga lebih murah, sebelum pre-order dibuka untuk umum.
   Satu rumus untuk toko (script.js), server bayar (payment-worker/worker.js), dan pembuat halaman produk (tools/).
   Diisi dari admin, di dokumen produk: early = { aktif, harga, sampai (waktu ISO), catatan }.
   Ditaruh di folder ini supaya server bayar ikut dipasang ulang setiap aturannya berubah. Naikkan juga ?v= di script.js. */
const angka = v => Number(String(v ?? '').replace(/\D/g, '')) || 0;

// Pengaturan yang sah, atau null. Waktunya belum dilihat di sini.
export function earlyDari(p) {
    const e = p && p.early;
    if (!e || !e.aktif || String(p.badge || '').toLowerCase() !== 'pre' || p.poClosed) return null;
    const harga = angka(e.harga), sampai = Date.parse(e.sampai);
    return harga > 0 && harga < angka(p.harga) && sampai > 0 ? { harga, sampai, catatan: String(e.catatan || '').trim() } : null;
}
export const earlyJalan = (early, kini = Date.now()) => !!early && kini < early.sampai;
export const hargaSekarang = (p, kini) => { const e = earlyDari(p); return earlyJalan(e, kini) ? e.harga : angka(p.harga); };
