// Tes penggabungan toko tanpa jaringan: isi database Gloriam lama disalin utuh, dan pesanan lama dari kedua toko tetap bisa dibayar. Semua data fiktif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from './worker.js';
import { rapikanPesanan } from './salin.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64');
const sa = email => JSON.stringify({ client_email: email, private_key: pem });
const GLR = 'https://gloriam.id', ADMIN = 'https://admin.gloriam.id';
const env = {
  MIDTRANS_SERVER_KEY: 'SB-tes', MIDTRANS_CLIENT_KEY: 'c', APICOID_KEY: 'k', ASAL_ONGKIR: '340411', PEMBERSIHAN: 'aktif', PEMBERSIHAN_SEJAK: '2026-01-01T00:00:00Z',
  FIREBASE_PROJECT_ID: 'ftr', FIREBASE_SERVICE_ACCOUNT: sa('ftr@tes'), ALLOWED_ORIGINS: GLR, ADMIN_ORIGINS: ADMIN, ADMIN_EMAIL: 'a@tes', GAS_URL: 'https://gas.tes/ftr', GAS_SECRET: 'x',
  GLORIAM_PROJECT_ID: 'glr', FIREBASE_SERVICE_ACCOUNT_GLORIAM: sa('glr@tes')
};
const enc = v => v === null ? { nullValue: null } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: String(v) };
let db, ver, snap, gas, status, tokenSalah, surat = [], resend = 200, baca = 0, macet = '';
let lahir = '2026-12-31T00:00:00Z';
const taruh = (path, d) => db.set(path, { fields: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, enc(v)])), updateTime: String(++ver), createTime: lahir });
const nilai = (path, k) => Object.values(db.get(path).fields[k] || { x: undefined })[0];
const res = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('oauth2')) { const klaim = JSON.parse(Buffer.from(o.body.get('assertion').split('.')[1], 'base64url')); return res({ access_token: klaim.iss.split('@')[0], expires_in: 3600 }); }
  if (url.startsWith('https://gas.tes/')) { gas.push([url.split('/').pop(), JSON.parse(o.body)]); return new Response('OK'); }
  if (url.includes('api.resend.com')) { surat.push(JSON.parse(o.body)); return res({}, resend); };
  if (url.includes('/snap/v1/')) { const b = JSON.parse(o.body); snap.push(b); return res({ token: 'T', redirect_url: 'https://m' }); }
  if (url.includes('/v2/') && url.includes('midtrans')) return res(status[decodeURIComponent(url.split('/v2/')[1].split('/')[0])] || { status_code: '404' });
  if (url.includes('api.co.id')) return res({ is_success: true, data: { rates: [{ courier_name: 'J&T Express', service_code: 'EZ', normal_price: 12000 }] } });
  const m = /\/projects\/([^/]+)\/databases\/\(default\)\/documents(.*)$/.exec(decodeURIComponent(new URL(url).pathname)), pid = m[1], p = m[2], b = o.body && JSON.parse(o.body);
  if (o.headers.Authorization !== 'Bearer ' + pid) { tokenSalah++; return res({ error: { status: 'PERMISSION_DENIED' } }, 403); }
  const keluar = k => ({ name: `projects/${pid}/databases/(default)/documents/${k.slice(pid.length + 1)}`, ...db.get(k) });
  if (p === ':runQuery' && !b.structuredQuery.where) {   // seluruh isi database, urut nama, per halaman
    assert.deepEqual(b.structuredQuery.from, [{ allDescendants: true }]);
    const s = b.structuredQuery.startAt?.values[0].referenceValue.split('/documents/')[1], semua = [...db.keys()].filter(k => k.startsWith(pid + '/')).sort().filter(k => !s || k.slice(pid.length + 1) > s);
    baca++; return res(semua.length ? semua.slice(0, b.structuredQuery.limit).map(k => ({ document: keluar(k) })) : [{}]);
  }
  if (p === ':batchWrite') {
    return res({ status: b.writes.map(w => {
      const [, q, k] = /^projects\/([^/]+)\/.*?\/documents\/(.*)$/.exec(w.update.name); assert.equal(q, 'ftr'); assert.deepEqual(w.currentDocument, { exists: false });
      if (macet && k.includes(macet)) return { code: 14 };
      if (db.has(`${pid}/${k}`)) return { code: 6 };
      db.set(`${pid}/${k}`, { fields: w.update.fields, updateTime: String(++ver), createTime: new Date().toISOString() }); return {};
    }) });
  }
  if (p === ':runQuery') {
    const f = b.structuredQuery.where.fieldFilter, hit = [...db.keys()].filter(k => k.startsWith(`${pid}/${b.structuredQuery.from[0].collectionId}/`) && db.get(k).fields[f.field.fieldPath]?.stringValue === f.value.stringValue);
    return res(hit.length ? hit.map(k => ({ document: keluar(k) })) : [{}]);
  }
  if (p === ':commit') {
    for (const w of b.writes) { const [, q, k] = /^projects\/([^/]+)\/.*?\/documents\/(.*)$/.exec(w.update.name); assert.equal(q, pid); db.set(`${pid}/${k}`, { fields: { ...db.get(`${pid}/${k}`)?.fields, ...w.update.fields }, updateTime: String(++ver) }); }
    return res({});
  }
  const k = pid + p; return db.has(k) ? res(keluar(k)) : res({}, 404);
};
const minta = (path, body, origin, ubah = {}) => worker.fetch(new Request('https://w.tes' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) }), { ...env, ...ubah });
const pesan = (pid, kode, ubah = {}) => {
  taruh(`${pid}/orders/o-${kode}`, { kodePelunasan: kode, status: 'pending', payMode: 'lunas', buktiURL: '', nama: 'Pembeli', produk: 'KAOS', totalAkhir: 135000, createdAt: new Date(Date.now() - 200 * 60000).toISOString(), snap_F: { orderId: kode + '_Fabcde', amount: 135000, mode: 'lunas', expireAt: new Date(Date.now() - 20 * 60000).toISOString() }, ...ubah });
  taruh(`${pid}/lacak/${kode}`, { kode, pay: 'pending' });
};
const kabar = id => { status[id] = { status_code: '200', transaction_status: 'settlement', gross_amount: '135000.00', payment_type: 'qris' }; return { order_id: id, status_code: '200', gross_amount: '135000.00', signature_key: createHash('sha512').update(id + '200' + '135000.00' + env.MIDTRANS_SERVER_KEY).digest('hex') }; };
const st = (pid, kode) => nilai(`${pid}/orders/o-${kode}`, 'status');
test.beforeEach(() => { db = new Map(); ver = 0; snap = []; gas = []; status = {}; tokenSalah = 0; baca = 0; macet = ''; });

const menit7 = { scheduledTime: Date.UTC(2026, 11, 31, 3, 7, 4) }, isi = pid => [...db.keys()].filter(k => k.startsWith(pid + '/')).map(k => k.slice(pid.length + 1)).sort();

test('salin: semua koleksi dan subkoleksi, lebih dari satu halaman, database lama tidak berubah', async () => {
  for (let i = 0; i < 640; i++) taruh(`glr/produk/p${i}`, { nama: 'P' + i });
  pesan('glr', 'GLRM-A1'); taruh('glr/lacak/GLRM-A1/timeline/created', { text: 'x' }); taruh('glr/customers/u1', { email: 'a@tes.id' }); taruh('glr/settings/tataLetak', { x: 'gloriam' }); taruh('ftr/settings/tataLetak', { x: 'frls' });
  const lama = JSON.stringify([...db].filter(([k]) => k.startsWith('glr/')));
  await worker.scheduled(menit7, env);
  for (const k of isi('glr')) assert.ok(db.has('ftr/' + k), k);
  assert.equal(JSON.stringify([...db].filter(([k]) => k.startsWith('glr/'))), lama);
  assert.equal(nilai('ftr/settings/tataLetak', 'x'), 'frls'); assert.equal(baca, 3);   // yang sudah ada tidak ditimpa
  assert.equal(nilai('ftr/settings/salinGloriam', 'disalin'), '644'); assert.equal(nilai('ftr/settings/salinGloriam', 'gagal'), '0');
});
test('salin kedua kali: yang dihapus admin tidak muncul lagi, pesanan yang datang belakangan ikut tersalin', async () => {
  pesan('glr', 'GLRM-B1'); taruh('glr/produk/p1', { nama: 'P' }); await worker.scheduled(menit7, env);
  db.delete('ftr/produk/p1'); lahir = new Date(Date.now() + 1000).toISOString(); pesan('glr', 'GLRM-B2'); lahir = '2026-12-31T00:00:00Z';
  await worker.scheduled(menit7, env); assert.ok(!db.has('ftr/produk/p1')); assert.ok(db.has('ftr/orders/o-GLRM-B2'));
});
test('salin gagal sebagian: dicoba lagi sampai lengkap', async () => {
  pesan('glr', 'GLRM-C1'); macet = 'orders'; await worker.scheduled(menit7, env); assert.ok(!db.has('ftr/settings/salinGloriam')); assert.ok(!db.has('ftr/orders/o-GLRM-C1'));
  macet = ''; await worker.scheduled(menit7, env); assert.ok(db.has('ftr/orders/o-GLRM-C1')); assert.ok(db.has('ftr/settings/salinGloriam'));
});
test('salin: pesanan web Gloriam paling lama diterjemahkan, isi aslinya disimpan', () => {
  const f = o => rapikanPesanan(enc(o).mapValue.fields), v = x => x && Object.values(x)[0];
  const lama = { nama: 'Contoh', produk: 'Kaos', harga: 'Rp 135.000', tipeBayar: 'lunas', dp: '', status: 'approved' };
  let r = { ...f(lama) }; assert.equal(v(r.status), 'lunas'); assert.equal(v(r.totalAkhir), '135000'); assert.equal(v(r.lama), true); assert.equal(v(r.isPO), false); assert.equal(v(r.asli.mapValue.fields.status), 'approved'); assert.equal(v(r.harga), 'Rp 135.000');
  r = f({ ...lama, tipeBayar: 'dp', dp: '60000' }); assert.equal(v(r.status), 'dp'); assert.equal(v(r.dpNominal), '60000'); assert.equal(v(r.sisaBayar), '75000');
  r = rapikanPesanan({ status: { stringValue: 'pending' }, createdAt: { timestampValue: '2026-05-01T00:00:00.123456Z' } }); assert.equal(v(r.createdAt), '2026-05-01T00:00:00.123Z'); assert.equal(v(r.status), 'pending');
  const baru = { orderNo: 'KAOS-1', kodePelunasan: 'GLRM-X', totalAkhir: 147000, isPO: true, status: 'lunas', createdAt: '2026-12-31T00:00:00.000Z' }, asal = enc(baru).mapValue.fields;
  assert.deepEqual(rapikanPesanan(asal), { ...asal, asalToko: { stringValue: 'gloriam' } });
});
test('pesanan yang baru dibuat di web Gloriam lama: disalin saat dibayar, lalu lunas', async () => {
  pesan('glr', 'GLRM-D1', { status: 'dp', sisaBayar: 65000 });
  assert.equal((await minta('/snap', { kode: 'GLRM-D1', tahap: 'P' }, GLR)).status, 200); assert.equal(snap[0].item_details[0].name, 'Gloriam Pelunasan GLRM-D1');
  pesan('glr', 'GLRM-D2'); lahir = '2099-01-01T00:00:00Z'; pesan('glr', 'GLRM-D3'); lahir = '2026-12-31T00:00:00Z';
  assert.equal((await minta('/notify', kabar('GLRM-D3_Fabcde'))).status, 200); assert.equal(st('ftr', 'GLRM-D3'), 'lunas'); assert.equal(gas[0][0], 'ftr'); assert.equal(gas[0][1].secret, 'x');
});
test('kode pesanan dari kedua toko diterima, kode yang tidak ada ditolak', async () => {
  for (const k of ['FVCK-E1', 'GLRM-E1']) pesan('ftr', k, { status: 'dp', sisaBayar: 65000 });
  for (const k of ['FVCK-E1', 'GLRM-E1']) assert.equal((await minta('/snap', { kode: k, tahap: 'P' }, GLR)).status, 200, k);
  assert.equal((await minta('/snap', { kode: 'GLRM-TIDAKADA' }, GLR)).status, 404); assert.equal(tokenSalah, 0);
});
test('email lewat Resend: Apps Script tetap mencatat, dan hanya mengirim email kalau Resend gagal', async () => {
  for (const [kode, sisaEmail] of [[200, ''], [500, 'a@tes.id']]) {
    resend = kode; gas = []; const id = 'FVCK-E' + kode; pesan('ftr', id, { email: 'a@tes.id' });
    assert.equal((await minta('/notify', kabar(id + '_Fabcde'), undefined, { RESEND_KEY: 'k' })).status, 200);
    assert.equal(gas.length, 1); assert.equal(gas[0][1].email, sisaEmail);
  }
});
test('invoice: sekali per pesanan, dan ok:false kalau belum diatur, gagal, atau sudah dibayar', async () => {
  const ke = async (kode, ubah = { RESEND_KEY: 'k' }) => { const r = await minta('/invoice', { kode }, GLR, ubah); return r.status === 200 ? (await r.json()).ok : r.status; };
  surat = []; resend = 200; pesan('ftr', 'GLRM-I1', { email: 'a@tes.id' }); pesan('ftr', 'FVCK-I2', { email: 'a@tes.id' }); pesan('ftr', 'FVCK-I3', { email: 'a@tes.id', status: 'lunas' }); pesan('ftr', 'FVCK-I4');
  assert.equal(await ke('GLRM-I1', {}), false); assert.equal(await ke('GLRM-I1'), true); assert.equal(await ke('GLRM-I1'), true); assert.equal(surat.length, 1);
  assert.equal(await ke('FVCK-I3'), false); assert.equal(await ke('FVCK-I4'), false); assert.equal(surat.length, 1);
  resend = 500; assert.equal(await ke('FVCK-I2'), false);
});
test('panel admin: login wajib untuk menu kirim, dan admin tidak bisa membuat tagihan', async () => {
  assert.equal((await minta('/kirim/info', {}, ADMIN)).status, 401); assert.equal((await minta('/kirim/info', {}, GLR)).status, 401);
  assert.equal((await minta('/snap', { kode: 'GLRM-D1' }, ADMIN)).status, 403);
});
test('rahasia database lama belum diisi: toko tetap jalan', async () => {
  const u = { FIREBASE_SERVICE_ACCOUNT_GLORIAM: '' }; pesan('ftr', 'GLRM-F1'); await worker.scheduled(menit7, { ...env, ...u });
  assert.equal((await minta('/notify', kabar('GLRM-F1_Fabcde'), '', u)).status, 200); assert.equal(st('ftr', 'GLRM-F1'), 'lunas');
});
