/* Satu Worker untuk dua toko. Kode, ongkir, dan akun Midtrans sama; yang berbeda hanya tempat datanya.
     FucktheRules : semua pengaturan utama di wrangler.toml
     Gloriam      : database gloriam-store, kode pesanan selalu diawali "GLRM-"
   Toko dipilih dari asal halaman pembeli, dari ?toko=gloriam untuk panel admin, dan dari awalan nomor pesanan untuk kabar Midtrans.
   Kode GLRM- tidak pernah diterima toko FucktheRules, dan sebaliknya, jadi status lunas tidak bisa salah toko.
   Rahasia Gloriam: FIREBASE_SERVICE_ACCOUNT_GLORIAM (wajib), Spreadsheet: catatGloriam di bawah. Email: email.js. */
export const AWALAN_GLORIAM = 'GLRM-';
const daftar = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
export const kodeGloriam = kode => String(kode || '').toUpperCase().startsWith(AWALAN_GLORIAM);

export const envGloriam = env => ({
  ...env, TOKO: 'gloriam', TOKO_NAMA: 'Gloriam',
  FIREBASE_PROJECT_ID: env.GLORIAM_PROJECT_ID, FIREBASE_SERVICE_ACCOUNT: env.FIREBASE_SERVICE_ACCOUNT_GLORIAM || '',
  GAS_URL: '', GAS_SECRET: '',
  ALLOWED_ORIGINS: env.GLORIAM_ORIGINS || '', VOUCHER_ORIGINS: '', ADMIN_EMAIL: env.GLORIAM_ADMIN_EMAIL || ''
});

// Spreadsheet Gloriam memakai Apps Script web lama (satu untuk satu barang, satu untuk keranjang), jadi bentuk datanya mengikuti yang lama.
// Dulu baris ditulis setelah bukti bayar diunggah. Sekarang setelah pembayaran pertama masuk; pelunasan tidak menambah baris.
const sel = v => typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;   // cegah rumus dari isian pembeli
export async function catatGloriam(env, d) {
  const keranjang = Array.isArray(d.produk), url = keranjang ? env.GLORIAM_GAS_URL_KERANJANG : env.GLORIAM_GAS_URL;
  if (!url || d.tahap !== 'F') return;
  try {
    const r = await fetch(url, {
      method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        nama: sel(d.nama), wa: sel(d.wa), alamat: sel(d.alamat), harga: d.hargaKaos, tipeBayar: d.status, dp: d.status === 'dp' ? d.dibayar : '',
        buktiURL: ['Midtrans', d.kodePelunasan, d.email].filter(Boolean).join(' '),
        ...(keranjang ? { produk: d.produk, produkText: d.produkText } : { produk: d.produk, warna: d.warna, size: d.size })
      })
    });
    if (!r.ok) console.error('Spreadsheet Gloriam', r.status);
  } catch (e) { console.error('Spreadsheet Gloriam gagal:', e && e.message || e); }
}

// Untuk permintaan dari browser. Tanpa pengaturan Gloriam, semuanya tetap FucktheRules.
export function envPermintaan(env, url, origin) {
  if (!env.GLORIAM_PROJECT_ID) return env;
  if (origin && daftar(env.GLORIAM_ORIGINS).includes(origin)) return envGloriam(env);
  if (url.pathname.startsWith('/kirim/') && url.searchParams.get('toko') === 'gloriam') return envGloriam(env);
  return env;
}
// Untuk kabar Midtrans, yang tidak membawa asal halaman
export const envPesanan = (env, orderId) => env.GLORIAM_PROJECT_ID && kodeGloriam(orderId) ? envGloriam(env) : env;
export const kodeCocok = (env, kode) => kodeGloriam(kode) === (env.TOKO === 'gloriam');
