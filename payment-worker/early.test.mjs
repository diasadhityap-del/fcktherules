// Tes harga early pre-order tanpa jaringan. Semua produk, harga, dan waktu di sini fiktif. Jalankan: cd payment-worker && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';
import { earlyDari, earlyJalan, hargaSekarang } from './early.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const env = {
  MIDTRANS_SERVER_KEY: 'SB-tes', MIDTRANS_CLIENT_KEY: 'SB-tes', FIREBASE_PROJECT_ID: 'tes', ALLOWED_ORIGINS: 'https://toko.tes',
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'tes@tes', private_key: Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64') })
};
const MENIT = 60000, JAM = 60 * MENIT, iso = selisih => new Date(Date.now() + selisih).toISOString();
let db, ver, snap;
const enc = v => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: String(v ?? '') };
const taruh = (path, data, createTime = iso(0)) => db.set(path, { fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])), updateTime: String(++ver), createTime });
const keluar = p => ({ name: 'projects/tes/databases/(default)/documents/' + p, ...db.get(p) });
const res = (d, status = 200) => new Response(JSON.stringify(d), { status });
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('oauth2')) return res({ access_token: 't', expires_in: 3600 });
  if (url.includes('midtrans')) { snap++; return res({ token: 'tok', redirect_url: '' }); }
  const p = decodeURIComponent(new URL(url).pathname.split('/documents')[1]), b = o.body && JSON.parse(o.body);
  if (p === ':runQuery') {
    const q = b.structuredQuery, f = q.where.fieldFilter, hit = [...db.keys()].find(k => k.startsWith(q.from[0].collectionId + '/') && db.get(k).fields[f.field.fieldPath]?.stringValue === f.value.stringValue);
    return res(hit ? [{ document: keluar(hit) }] : [{}]);
  }
  if (p === ':commit') {
    b.writes.forEach(w => { const k = w.update.name.split('/documents/')[1]; db.set(k, { ...db.get(k), fields: { ...db.get(k)?.fields, ...w.update.fields }, updateTime: String(++ver) }); });
    return res({});
  }
  const seg = p.slice(1);
  if (seg.includes('/')) return db.has(seg) ? res(keluar(seg)) : res({}, 404);
  return res({ documents: [...db.keys()].filter(k => k.startsWith(seg + '/')).map(keluar) });
};

const produk = (sampai, lain = {}, early = {}) => taruh('produk/a', { nama: 'KAOS EARLY', harga: '200.000', badge: 'pre', dpAllowed: 'yes', dpMode: 'percent', dpValue: '50',
  tambahan: [{ nama: 'Panjang', harga: 15000 }], early: { aktif: true, harga: 170000, sampai: iso(sampai), ...early }, ...lain });
let ke = 0;
const bayar = async (kaos, { dibuat = 0, isi = [{ nama: 'KAOS EARLY' }], diskon = 0, ...lain } = {}, tahap) => {
  const kode = 'E-' + (++ke);
  taruh('orders/' + kode, { kodePelunasan: kode, status: 'pending', nama: 'Tes', produk: isi, hargaKaos: kaos, ongkir: 10000, totalAkhir: kaos + 10000 - diskon, voucherKode: '', payMode: 'lunas', ...lain }, iso(dibuat));
  const r = await worker.fetch(new Request('https://api.tes/snap', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://toko.tes', 'CF-Connecting-IP': kode }, body: JSON.stringify({ kode, tahap }) }), env, {});
  return { status: r.status, ...(await r.json()) };
};
test.beforeEach(() => { db = new Map(); ver = 0; snap = 0; taruh('produk/b', { nama: 'KAOS BIASA', harga: '150.000', badge: 'ready' }); taruh('vouchers/v', { kode: 'TES10', tipe: 'persen', nilai: 10, kuota: 5 }); });

test('aturan: hanya pre-order yang masih buka, harga lebih murah, dan tanggalnya terisi', () => {
  const p = { harga: '200.000', badge: 'pre', early: { aktif: true, harga: '170.000', sampai: '2030-01-10T12:00:00.000Z' } }, t = Date.parse(p.early.sampai);
  assert.equal(hargaSekarang(p, t - 1), 170000);
  assert.equal(hargaSekarang(p, t), 200000);
  assert.equal(earlyJalan(earlyDari(p), t), false);
  for (const ubah of [{ badge: 'ready' }, { badge: 'sold' }, { poClosed: true }, { early: undefined }]) assert.equal(earlyDari({ ...p, ...ubah }), null);
  for (const ubah of [{ aktif: false }, { harga: 0 }, { harga: 200000 }, { harga: 250000 }, { sampai: '' }, { sampai: 'besok' }]) assert.equal(earlyDari({ ...p, early: { ...p.early, ...ubah } }), null);
});
test('selama early: harga early, tambahan, dan keranjang campur diterima; di bawahnya ditolak', async () => {
  produk(JAM);
  assert.equal((await bayar(170000)).amount, 180000);
  assert.equal((await bayar(185000, { isi: [{ nama: 'KAOS EARLY', tambahan: 'Panjang' }] })).amount, 195000);
  assert.equal((await bayar(320000, { isi: [{ nama: 'KAOS EARLY' }, { nama: 'KAOS BIASA' }] })).amount, 330000);
  const sudah = snap;
  assert.equal((await bayar(169000)).status, 400);
  assert.equal(snap, sudah);
});
test('sesudah habis: pesanan baru dengan harga early ditolak, harga pre-order diterima', async () => {
  produk(-10 * MENIT);
  const r = await bayar(170000);
  assert.equal(r.status, 400); assert.match(JSON.stringify(r), /early pre-order sudah selesai/); assert.equal(snap, 0);
  assert.equal((await bayar(200000)).amount, 210000);
});
test('pesanan yang dibuat sebelum habis masih bisa dibayar sampai 3 jam', async () => {
  produk(-10 * MENIT); assert.equal((await bayar(170000, { dibuat: -11 * MENIT })).status, 200);
  produk(-4 * JAM); assert.equal((await bayar(170000, { dibuat: -5 * JAM })).status, 400);
});
test('early dimatikan atau tidak sah: harga early ditolak', async () => {
  produk(JAM, {}, { aktif: false }); assert.equal((await bayar(170000)).status, 400);
  produk(JAM, {}, { harga: 210000 }); assert.equal((await bayar(200000)).status, 200);
});
test('stok early: pesanan harus sudah memotong stoknya sebanyak isinya, tanpa angka stok tidak dibatasi', async () => {
  const kode = 'abcd2345efgh', id = `early__${kode}__-__-`, dua = [{ nama: 'KAOS EARLY' }, { nama: 'KAOS EARLY' }], potong = n => ({ stokItems: [{ id, n }] });
  produk(JAM, {}, { kode }); assert.equal((await bayar(170000)).status, 200);
  taruh('stok/' + id, { pid: 'early__' + kode, qty: 3, updatedAt: iso(-JAM) });
  assert.equal((await bayar(170000, potong(1))).status, 200); assert.equal((await bayar(340000, { isi: dua, ...potong(2) })).status, 200);
  for (const r of [await bayar(170000), await bayar(340000, { isi: dua, ...potong(1) }), await bayar(170000, { stokItems: [{ id: 'lain', n: 1 }] })]) { assert.equal(r.status, 400); assert.match(JSON.stringify(r), /stoknya habis/); }
  taruh('stok/' + id, { pid: 'early__' + kode, qty: 3, updatedAt: iso(MENIT) }); assert.equal((await bayar(170000)).status, 200);   // angkanya baru diisi sesudah pesanan dibuat
});
test('DP minimal dan voucher dihitung dari harga early', async () => {
  produk(JAM);
  assert.equal((await bayar(170000, { payMode: 'dp', payAmount: 85000 }, 'F')).status, 200);
  assert.equal((await bayar(170000, { payMode: 'dp', payAmount: 50000 }, 'F')).status, 400);
  assert.equal((await bayar(170000, { diskon: 17000, voucherKode: 'TES10' })).amount, 163000);
  assert.equal((await bayar(170000, { diskon: 30000, voucherKode: 'TES10' })).status, 400);
});
