// Tes voucher tanpa jaringan: Firestore, Google OAuth, dan Midtrans ditiru di memori. Semua kode di sini fiktif.
// Jalankan: cd payment-worker && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64');
const env = {
  MIDTRANS_SERVER_KEY: 'SB-tes', MIDTRANS_CLIENT_KEY: 'SB-tes', FIREBASE_PROJECT_ID: 'tes',
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'tes@tes', private_key: pem }),
  ALLOWED_ORIGINS: 'https://toko.tes', VOUCHER_ORIGINS: 'https://kota.tes'
};

let db, ver, snapDibuat, snapBody;
const enc = v => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: String(v ?? '') };
const taruh = (path, data) => db.set(path, { fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])), updateTime: String(++ver) });
const keluar = p => ({ name: 'projects/tes/databases/(default)/documents/' + p, ...db.get(p) });
const kuota = id => Number(db.get('vouchers/' + id).fields.kuota.integerValue);
const res = (d, status = 200) => new Response(JSON.stringify(d), { status });

globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('oauth2')) return res({ access_token: 't', expires_in: 3600 });
  if (url.includes('midtrans')) { snapDibuat++; snapBody = JSON.parse(o.body); return res({ token: 'tok', redirect_url: '' }); }
  const p = decodeURIComponent(new URL(url).pathname.split('/documents')[1]), b = o.body && JSON.parse(o.body);
  if (p === ':runQuery') {
    const q = b.structuredQuery, f = q.where.fieldFilter, hit = [...db.keys()].find(k => k.startsWith(q.from[0].collectionId + '/') && db.get(k).fields[f.field.fieldPath]?.stringValue === f.value.stringValue);
    return res(hit ? [{ document: keluar(hit) }] : [{}]);
  }
  if (p === ':commit') {
    const path = w => w.update.name.split('/documents/')[1];
    if (b.writes.some(w => w.currentDocument?.updateTime && db.get(path(w)).updateTime !== w.currentDocument.updateTime)) return res({ error: { status: 'FAILED_PRECONDITION' } }, 400);
    b.writes.forEach(w => db.set(path(w), { fields: { ...db.get(path(w))?.fields, ...w.update.fields }, updateTime: String(++ver) }));
    return res({});
  }
  const seg = p.slice(1);
  if (seg.includes('/')) return db.has(seg) ? res(keluar(seg)) : res({}, 404);
  return res({ documents: [...db.keys()].filter(k => k.startsWith(seg + '/')).map(keluar) });
};

test.beforeEach(() => {
  db = new Map(); ver = 0; snapDibuat = 0;
  taruh('produk/a', { nama: 'KAOS TES', harga: '150.000' });
  taruh('aksesoris/b', { nama: 'STIKER TES', harga: '10.000' });
  taruh('vouchers/v1', { kode: 'TESPERSEN', tipe: 'persen', nilai: 10, kuota: 5 });
  taruh('vouchers/v2', { kode: 'TESHABIS', tipe: 'nominal', nilai: 10000, kuota: 0 });
  taruh('vouchers/v3', { kode: 'TESTIGA', tipe: 'nominal', nilai: 30000, kuota: 5, minQty: 3 });
});
let ipKe = 0;
const kirim = async (path, body, { origin = 'https://toko.tes', ip = 'ip' + (++ipKe) } = {}) => {
  const r = await worker.fetch(new Request('https://api.tes' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), env, {});
  return { status: r.status, ...(await r.json()) };
};
const pesan = (kode, nama, diskon, voucherKode) => {
  const harga = nama.reduce((a, n) => a + (n === 'KAOS TES' ? 150000 : 10000), 0);
  taruh('orders/' + kode, { kodePelunasan: kode, status: 'pending', nama: 'Tes', produk: nama.map(n => ({ nama: n, tambahan: '' })), hargaKaos: harga, ongkir: 10000, totalAkhir: harga + 10000 - diskon, voucherKode, payMode: 'lunas' });
};
const K = 'KAOS TES', S = 'STIKER TES';

test('cek kode: benar, salah, habis, dan tidak membuka id / kuota asli', async () => {
  assert.deepEqual((await kirim('/voucher', { kode: ' tespersen ' })).voucher, { kode: 'TESPERSEN', tipe: 'persen', nilai: 10, kuota: 1, minQty: 0 });
  assert.equal((await kirim('/voucher', { kode: 'NGAWUR' })).voucher, null);
  assert.equal((await kirim('/voucher', {})).voucher, null);
  assert.equal((await kirim('/voucher', { kode: 'TESHABIS' })).voucher.kuota, 0);
});

test('tebak-tebakan kode direm per IP', async () => {
  for (let i = 0; i < 20; i++) assert.equal((await kirim('/voucher', { kode: 'X' + i }, { ip: 'penebak' })).status, 200);
  assert.equal((await kirim('/voucher', { kode: 'TESPERSEN' }, { ip: 'penebak' })).status, 429);
  assert.equal((await kirim('/voucher', { kode: 'TESPERSEN' }, { ip: 'pembeli' })).status, 200);
});

test('origin: kota boleh voucher tapi tidak boleh bayar, origin asing ditolak', async () => {
  assert.equal((await kirim('/voucher', { kode: 'TESPERSEN' }, { origin: 'https://kota.tes' })).status, 200);
  assert.equal((await kirim('/snap', { kode: 'A-1' }, { origin: 'https://kota.tes' })).status, 403);
  assert.equal((await kirim('/voucher', { kode: 'TESPERSEN' }, { origin: 'https://jahat.tes' })).status, 403);
});

test('voucher sah: bayar jalan, kuota turun tepat 1x walau dipanggil berkali-kali dan berbarengan', async () => {
  pesan('A-1', [K], 15000, 'TESPERSEN');
  await Promise.all([kirim('/voucher/pakai', { kode: 'A-1' }), kirim('/snap', { kode: 'A-1' }), kirim('/voucher/pakai', { kode: 'A-1' })]);
  const r = await kirim('/snap', { kode: 'A-1' });
  assert.equal(r.status, 200); assert.equal(r.amount, 145000);
  assert.equal(kuota('v1'), 4);
});

test('pesanan tanpa voucher tidak berubah', async () => {
  pesan('A-2', [K, S], 0, '');
  assert.equal((await kirim('/snap', { kode: 'A-2' })).amount, 170000);
  assert.equal(kuota('v1'), 5);
});

test('kuota habis atau diskon dibesarkan: ditolak sebelum ke Midtrans', async () => {
  pesan('A-3', [K], 10000, 'TESHABIS'); pesan('A-4', [K], 90000, 'TESPERSEN');
  assert.equal((await kirim('/snap', { kode: 'A-3' })).status, 409);
  assert.equal((await kirim('/snap', { kode: 'A-4' })).status, 400);
  assert.equal(snapDibuat, 0); assert.equal(kuota('v1'), 5);
});

test('minimal pcs: aksesoris tidak dihitung; voucher tanpa minimum tetap berlaku untuk aksesoris', async () => {
  pesan('A-5', [K, K, S], 30000, 'TESTIGA'); pesan('A-6', [K, K, K], 30000, 'TESTIGA'); pesan('A-7', [S], 1000, 'TESPERSEN');
  assert.equal((await kirim('/snap', { kode: 'A-5' })).status, 400);
  assert.equal((await kirim('/snap', { kode: 'A-6' })).amount, 430000);
  assert.equal((await kirim('/snap', { kode: 'A-7' })).amount, 19000);
});

test('halaman penuh: pulang ke toko pemanggil; popup tidak berubah; token dipakai ulang', async () => {
  pesan('TES-H1', [K], 0, ''); pesan('TES-H2', [K], 0, '');
  assert.equal((await kirim('/snap', { kode: 'TES-H1', tahap: 'F' })).status, 200);
  assert.equal(snapBody.callbacks, undefined);
  assert.equal((await kirim('/snap', { kode: 'TES-H2', tahap: 'F', halaman: true })).status, 200);
  assert.deepEqual(snapBody.callbacks, { finish: 'https://toko.tes/' });
  await kirim('/snap', { kode: 'TES-H2', tahap: 'F', halaman: true });
  assert.equal(snapDibuat, 2);   // lanjut bayar tidak membuat transaksi kedua
  assert.equal((await kirim('/snap', { kode: 'TES-H1', tahap: 'F', halaman: true }, { origin: 'https://jahat.tes' })).status, 403);
});
