// Tes pembersihan order pending tanpa jaringan: Firestore, Google OAuth, dan Midtrans ditiru di memori. Semua data fiktif.
// Jalankan: cd payment-worker && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64');
const env = {
  MIDTRANS_SERVER_KEY: 'SB-tes', FIREBASE_PROJECT_ID: 'tes', FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'tes@tes', private_key: pem }),
  PEMBERSIHAN: 'aktif', PEMBERSIHAN_SEJAK: '2026-01-01T00:00:00Z'
};
const MENIT = 60000, lalu = m => new Date(Date.now() - m * MENIT).toISOString();

let db, ver, midtrans, midtransRusak, panggilan, sebelumCommit;
const enc = v => v === null ? { nullValue: null } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: String(v) };
const dec = v => 'integerValue' in v ? Number(v.integerValue) : 'nullValue' in v ? null : Object.values(v)[0];
const taruh = (path, data) => db.set(path, { fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])), updateTime: String(++ver) });
const nilai = (path, k) => { const f = db.get(path).fields[k]; return f && dec(f); };
const keluar = p => ({ name: 'projects/tes/databases/(default)/documents/' + p, ...db.get(p) });
const res = (d, status = 200) => new Response(JSON.stringify(d), { status });

globalThis.fetch = async (url, o = {}) => {
  url = String(url); panggilan++;
  if (url.includes('oauth2')) return res({ access_token: 't', expires_in: 3600 });
  if (url.includes('midtrans')) {
    if (midtransRusak) return res({ status_code: '500', status_message: 'rusak' }, 500);
    const st = midtrans[url.split('/v2/')[1].split('/')[0]];
    return res(st || { status_code: '404' });
  }
  const p = decodeURIComponent(new URL(url).pathname.split('/documents')[1]), b = o.body && JSON.parse(o.body);
  if (p === ':runQuery') {
    const q = b.structuredQuery, f = q.where.fieldFilter;
    const hit = [...db.keys()].filter(k => k.startsWith(q.from[0].collectionId + '/') && db.get(k).fields[f.field.fieldPath]?.stringValue === f.value.stringValue);
    return res(hit.length ? hit.slice(0, q.limit).map(k => ({ document: keluar(k) })) : [{}]);
  }
  if (p === ':commit') {
    if (sebelumCommit) { const f = sebelumCommit; sebelumCommit = null; f(); }
    const path = w => w.update.name.split('/documents/')[1];
    if (b.writes.some(w => w.currentDocument?.updateTime && db.get(path(w)).updateTime !== w.currentDocument.updateTime)) return res({ error: { status: 'FAILED_PRECONDITION' } }, 400);
    b.writes.forEach(w => {
      const fields = { ...db.get(path(w))?.fields, ...w.update.fields };
      (w.updateTransforms || []).forEach(t => { if (t.increment) fields[t.fieldPath] = enc(dec(fields[t.fieldPath]) + Number(t.increment.integerValue)); });
      db.set(path(w), { fields, updateTime: String(++ver) });
    });
    return res({});
  }
  const seg = p.slice(1);
  return db.has(seg) ? res(keluar(seg)) : res({}, 404);
};

const pesan = (kode, ubah = {}) => {
  taruh('orders/' + kode, {
    kodePelunasan: kode, status: 'pending', payMode: 'lunas', buktiURL: '', produk: 'KAOS TES', totalAkhir: 160000, createdAt: lalu(200),
    snap_F: { orderId: kode + '_Fabcde', amount: 160000, mode: 'lunas', expireAt: lalu(20) }, stokItems: [{ id: 'v1', n: 1 }], ...ubah
  });
  taruh('lacak/' + kode, { kode, pay: 'pending' });
};
const jalan = (ubah = {}) => worker.scheduled({}, { ...env, ...ubah });
const status = kode => nilai('orders/' + kode, 'status');
const stok = () => nilai('stok/v1', 'qty');

test.beforeEach(() => {
  db = new Map(); ver = 0; midtrans = {}; midtransRusak = false; panggilan = 0; sebelumCommit = null;
  taruh('stok/v1', { qty: 3 });
});

test('metode tidak pernah dipilih: ditolak, stok kembali tepat 1x walau dijalankan dua kali', async () => {
  pesan('A-1');
  await jalan(); await jalan();
  assert.equal(status('A-1'), 'rejected'); assert.equal(nilai('orders/A-1', 'rejectReason'), 'kedaluwarsa_tanpa_metode');
  assert.equal(nilai('orders/A-1', 'stokDikembalikan'), true); assert.equal(nilai('lacak/A-1', 'pay'), 'ditolak');
  assert.equal(stok(), 4);
});

test('dua jadwal berbarengan: stok tetap kembali 1x', async () => {
  pesan('A-1');
  await Promise.all([jalan(), jalan()]);
  assert.equal(stok(), 4);
});

test('sudah dibayar tapi webhook hilang: jadi lunas, stok tidak kembali', async () => {
  pesan('A-1'); midtrans['A-1_Fabcde'] = { transaction_status: 'settlement', gross_amount: '160000.00', payment_type: 'qris' };
  await jalan();
  assert.equal(status('A-1'), 'lunas'); assert.equal(stok(), 3);
});

test('metode sudah dipilih dan masih menunggu bayar: tidak disentuh', async () => {
  pesan('A-1'); midtrans['A-1_Fabcde'] = { transaction_status: 'pending', gross_amount: '160000.00' };
  await jalan();
  assert.equal(status('A-1'), 'pending'); assert.equal(stok(), 3);
});

test('transaksi kedaluwarsa di Midtrans: ditolak dan stok kembali', async () => {
  pesan('A-1'); midtrans['A-1_Fabcde'] = { transaction_status: 'expire', gross_amount: '160000.00' };
  await jalan();
  assert.equal(status('A-1'), 'rejected'); assert.equal(stok(), 4);
});

test('belum waktunya, atau bukan urusan pembersihan: tidak disentuh', async () => {
  const snap = expireAt => ({ snap_F: { orderId: 'X_Fabcde', amount: 160000, mode: 'lunas', expireAt } });
  pesan('BERLAKU', snap(lalu(-30))); pesan('JEDA', snap(lalu(10)));
  pesan('BARU', { snap_F: null, createdAt: lalu(230) });
  pesan('LAMA', { createdAt: '2025-12-01T00:00:00Z' });
  pesan('BUKTI', { buktiURL: 'https://contoh.tes/x.jpg' }); pesan('MANUAL', { payMode: '' });
  pesan('DIPULIHKAN', { rejectReason: 'kedaluwarsa_tanpa_metode' });
  pesan('DP', { status: 'dp' }); pesan('LUNAS', { status: 'lunas' });
  await jalan();
  for (const k of ['BERLAKU', 'JEDA', 'BARU', 'LAMA', 'BUKTI', 'MANUAL', 'DIPULIHKAN']) assert.equal(status(k), 'pending', k);
  assert.equal(status('DP'), 'dp'); assert.equal(status('LUNAS'), 'lunas'); assert.equal(stok(), 3);
});

test('halaman bayar tidak pernah terbuka: ditolak setelah 4 jam', async () => {
  pesan('A-1', { snap_F: null, createdAt: lalu(250) });
  await jalan();
  assert.equal(status('A-1'), 'rejected'); assert.equal(stok(), 4);
});

test('order berubah tepat sebelum ditulis: semua tulisan batal', async () => {
  pesan('A-1'); sebelumCommit = () => pesan('A-1', { status: 'lunas' });
  await jalan();
  assert.equal(status('A-1'), 'lunas'); assert.equal(stok(), 3);
});

test('Midtrans bermasalah: order dan stok tidak disentuh', async () => {
  pesan('A-1'); midtransRusak = true;
  await jalan();
  assert.equal(status('A-1'), 'pending'); assert.equal(stok(), 3);
});

test('stokItems palsu tidak bisa menambah stok', async () => {
  pesan('A-1', { stokItems: [{ id: 'v1', n: 1000 }] }); pesan('A-2', { stokItems: [{ id: 'v1', n: -2 }] });
  await jalan();
  assert.equal(stok(), 3); assert.equal(status('A-1'), 'rejected'); assert.equal(nilai('orders/A-2', 'payAnomali'), 'stok_tidak_wajar');
});

test('mode catat dan mati tidak mengubah apa pun', async () => {
  pesan('A-1');
  await jalan({ PEMBERSIHAN: 'catat' }); await jalan({ PEMBERSIHAN: 'mati' }); await jalan({ PEMBERSIHAN_SEJAK: '' });
  assert.equal(status('A-1'), 'pending'); assert.equal(stok(), 3);
});

test('antrean panjang: habis bertahap, tiap jalan di bawah batas 50 panggilan', async () => {
  const produk = [1, 2, 3, 4, 5].map(() => ({ nama: 'KAOS TES' })), ids = [1, 2, 3, 4, 5];
  ids.forEach(i => taruh('stok/w' + i, { qty: 0 }));
  for (let i = 0; i < 10; i++) pesan('Q-' + i, { produk, stokItems: ids.map(i => ({ id: 'w' + i, n: 1 })) });
  for (let i = 0; i < 3; i++) { panggilan = 0; await jalan(); assert.ok(panggilan < 50, String(panggilan)); }
  assert.equal([...db.keys()].filter(k => k.startsWith('orders/') && dec(db.get(k).fields.status) === 'rejected').length, 10);
  assert.equal(nilai('stok/w1', 'qty'), 10);
});
