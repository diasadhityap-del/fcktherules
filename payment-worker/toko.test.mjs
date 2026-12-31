// Tes dua toko dalam satu Worker tanpa jaringan: setiap permintaan harus masuk ke database toko yang benar. Semua data fiktif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from './worker.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64');
const sa = email => JSON.stringify({ client_email: email, private_key: pem });
const FTR = 'https://fucktherules.my.id', GLR = 'https://gloriam.id', ADMIN = 'https://admin.fucktherules.my.id';
const env = {
  MIDTRANS_SERVER_KEY: 'SB-tes', MIDTRANS_CLIENT_KEY: 'c', APICOID_KEY: 'k', ASAL_ONGKIR: '340411', PEMBERSIHAN: 'aktif', PEMBERSIHAN_SEJAK: '2026-01-01T00:00:00Z',
  FIREBASE_PROJECT_ID: 'ftr', FIREBASE_SERVICE_ACCOUNT: sa('ftr@tes'), ALLOWED_ORIGINS: FTR, ADMIN_ORIGINS: ADMIN, ADMIN_EMAIL: 'a@tes', GAS_URL: 'https://gas.tes/ftr', GAS_SECRET: 'x',
  GLORIAM_PROJECT_ID: 'glr', FIREBASE_SERVICE_ACCOUNT_GLORIAM: sa('glr@tes'), GLORIAM_ORIGINS: GLR, GLORIAM_ADMIN_EMAIL: 'g@tes', GLORIAM_GAS_URL: 'https://gas.tes/glr', GLORIAM_GAS_URL_KERANJANG: 'https://gas.tes/keranjang'
};
const enc = v => v === null ? { nullValue: null } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: String(v) };
let db, ver, snap, gas, status, tokenSalah, surat = [], resend = 200;
const taruh = (path, d) => db.set(path, { fields: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, enc(v)])), updateTime: String(++ver) });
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
test.beforeEach(() => { db = new Map(); ver = 0; snap = []; gas = []; status = {}; tokenSalah = 0; });

test('kabar lunas Gloriam hanya mengubah database Gloriam dan memakai email Gloriam', async () => {
  pesan('glr', 'GLRM-AAAA11'); pesan('ftr', 'FVCK-AAAA11'); pesan('ftr', 'GLRM-AAAA11');
  assert.equal((await minta('/notify', kabar('GLRM-AAAA11_Fabcde'))).status, 200);
  assert.equal(st('glr', 'GLRM-AAAA11'), 'lunas'); assert.equal(st('ftr', 'FVCK-AAAA11'), 'pending'); assert.equal(st('ftr', 'GLRM-AAAA11'), 'pending');
  assert.equal(gas.length, 1); assert.equal(gas[0][0], 'glr'); assert.equal(gas[0][1].secret, undefined); assert.equal(gas[0][1].tipeBayar, 'lunas'); assert.equal(gas[0][1].buktiURL, 'Midtrans GLRM-AAAA11');
});
test('kabar lunas FucktheRules tetap seperti biasa', async () => {
  pesan('ftr', 'FVCK-BBBB22'); pesan('glr', 'FVCK-BBBB22');
  assert.equal((await minta('/notify', kabar('FVCK-BBBB22_Fabcde'))).status, 200);
  assert.equal(st('ftr', 'FVCK-BBBB22'), 'lunas'); assert.equal(st('glr', 'FVCK-BBBB22'), 'pending');
  assert.equal(gas[0][0], 'ftr'); assert.equal(gas[0][1].secret, 'x');
});
test('email lewat Resend: Apps Script tetap mencatat, dan hanya mengirim email kalau Resend gagal', async () => {
  for (const [kode, sisaEmail] of [[200, ''], [500, 'a@tes.id']]) {
    resend = kode; gas = []; const id = 'FVCK-E' + kode; pesan('ftr', id, { email: 'a@tes.id' });
    assert.equal((await minta('/notify', kabar(id + '_Fabcde'), undefined, { RESEND_KEY: 'k' })).status, 200);
    assert.equal(gas.length, 1); assert.equal(gas[0][1].email, sisaEmail);
  }
});
test('invoice: sekali per pesanan, sesuai toko, dan ok:false kalau belum diatur, gagal, atau sudah dibayar', async () => {
  const ke = async (kode, asal, ubah = { RESEND_KEY: 'k' }) => { const r = await minta('/invoice', { kode }, asal, ubah); return r.status === 200 ? (await r.json()).ok : r.status; };
  surat = []; resend = 200; pesan('glr', 'GLRM-I1', { email: 'a@tes.id' }); pesan('ftr', 'FVCK-I2', { email: 'a@tes.id' }); pesan('ftr', 'FVCK-I3', { email: 'a@tes.id', status: 'lunas' }); pesan('ftr', 'FVCK-I4');
  assert.equal(await ke('GLRM-I1', GLR, {}), false);
  assert.equal(await ke('GLRM-I1', GLR), true); assert.equal(await ke('GLRM-I1', GLR), true); assert.equal(surat.length, 1); assert.match(surat[0].from, /^Gloriam </);
  assert.equal(await ke('GLRM-I1', FTR), 404); assert.equal(await ke('FVCK-I3', FTR), false); assert.equal(await ke('FVCK-I4', FTR), false); assert.equal(surat.length, 1);
  resend = 500; assert.equal(await ke('FVCK-I2', FTR), false);
});
test('spreadsheet Gloriam: keranjang ke script keranjang, rumus dari pembeli dimatikan', async () => {
  pesan('glr', 'GLRM-S1', { nama: '=IMPORTXML(1)', produk: [{ nama: 'A', warna: 'White', size: 'L' }] });
  await minta('/notify', kabar('GLRM-S1_Fabcde'));
  assert.equal(gas[0][0], 'keranjang'); assert.equal(gas[0][1].nama, "'=IMPORTXML(1)"); assert.equal(gas[0][1].produk[0].size, 'L'); assert.equal(gas[0][1].produkText, 'A');
});
test('token tiap toko terpisah walau dipanggil bergantian', async () => {
  pesan('ftr', 'FVCK-C1'); pesan('glr', 'GLRM-C1');
  for (let i = 0; i < 2; i++) { await minta('/sync', { kode: 'FVCK-C1', tahap: 'F' }, FTR); await minta('/sync', { kode: 'GLRM-C1', tahap: 'F' }, GLR); }
  assert.equal(tokenSalah, 0);
});
test('kode toko lain ditolak di snap, sync, voucher, dan resi', async () => {
  pesan('ftr', 'GLRM-D1'); pesan('glr', 'FVCK-D1');
  for (const path of ['/snap', '/sync', '/voucher/pakai', '/resi']) {
    assert.equal((await minta(path, { kode: 'GLRM-D1' }, FTR)).status, 404, path);
    assert.equal((await minta(path, { kode: 'FVCK-D1' }, GLR)).status, 404, path);
  }
  assert.equal((await minta('/snap', { kode: 'glrm-d1' })).status, 404);
  assert.equal(snap.length, 0);
});
test('tagihan pelunasan Gloriam dibuat dari database Gloriam dan bernama Gloriam', async () => {
  pesan('glr', 'GLRM-E1', { status: 'dp', sisaBayar: 65000 });
  const r = await minta('/snap', { kode: 'GLRM-E1', tahap: 'P', halaman: true }, GLR), d = await r.json();
  assert.equal(r.status, 200); assert.equal(d.amount, 65000); assert.match(snap[0].transaction_details.order_id, /^GLRM-E1_P/);
  assert.equal(snap[0].item_details[0].name, 'Gloriam Pelunasan GLRM-E1'); assert.equal(snap[0].callbacks.finish, GLR + '/');
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), GLR);
});
test('tagihan FucktheRules namanya tidak berubah', async () => {
  pesan('ftr', 'FVCK-E2', { status: 'dp', sisaBayar: 65000 });
  await minta('/snap', { kode: 'FVCK-E2', tahap: 'P' }, FTR);
  assert.equal(snap[0].item_details[0].name, 'Pelunasan FVCK-E2');
});
test('ongkir sama untuk kedua toko, situs lain ditolak', async () => {
  for (const o of [FTR, GLR]) assert.equal((await (await minta('/ongkir', { kode: '340101', berat: 250 }, o)).json()).harga, 12000);
  assert.equal((await minta('/ongkir', { kode: '340101', berat: 250 }, 'https://lain.id')).status, 403);
});
test('panel admin: situs toko tidak bisa memakai menu kirim, dan login tetap wajib', async () => {
  assert.equal((await minta('/kirim/info?toko=gloriam', {}, ADMIN)).status, 401);
  assert.equal((await minta('/kirim/info', {}, ADMIN)).status, 401);
  assert.equal((await minta('/snap?toko=gloriam', { kode: 'GLRM-D1' }, ADMIN)).status, 403);
});
test('rahasia Gloriam belum diisi: jelas ditolak, FucktheRules tetap jalan', async () => {
  const pid = { FIREBASE_SERVICE_ACCOUNT_GLORIAM: '', GLORIAM_PROJECT_ID: 'glr2' };
  assert.equal((await minta('/snap', { kode: 'GLRM-F1' }, GLR, pid)).status, 503);
  assert.equal((await minta('/notify', kabar('GLRM-F1_Fabcde'), '', pid)).status, 503);
  pesan('ftr', 'FVCK-F1'); assert.equal((await minta('/notify', kabar('FVCK-F1_Fabcde'), '', pid)).status, 200); assert.equal(st('ftr', 'FVCK-F1'), 'lunas');
});
test('jadwal: menit 7 membersihkan Gloriam, menit lain FucktheRules, pesanan lama tanpa kode tidak disentuh', async () => {
  pesan('ftr', 'FVCK-G1'); pesan('glr', 'GLRM-G1');
  taruh('glr/orders/lama', { status: 'pending', nama: 'Lama', harga: 135000, createdAt: '2026-02-01T00:00:00Z' });
  const jam = m => ({ scheduledTime: Date.UTC(2026, 11, 31, 3, m, 4) });
  await worker.scheduled(jam(15), env); assert.equal(st('ftr', 'FVCK-G1'), 'rejected'); assert.equal(st('glr', 'GLRM-G1'), 'pending');
  await worker.scheduled(jam(7), env); assert.equal(st('glr', 'GLRM-G1'), 'rejected'); assert.equal(nilai('glr/orders/lama', 'status'), 'pending');
  await worker.scheduled(jam(7), { ...env, FIREBASE_SERVICE_ACCOUNT_GLORIAM: '' });
});
