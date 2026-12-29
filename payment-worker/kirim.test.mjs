// Tes buat resi dari admin tanpa jaringan: Google, Firestore, dan api.co.id ditiru. Semua data di sini fiktif.
// Jalankan: cd payment-worker && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { kirim, hitungTarif, simpanHitungan, AWAL_TARIF } from './kirim.js';
import worker from './worker.js';

class HttpError extends Error { constructor(status, m) { super(m); this.status = status; } }
const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const baru = () => crypto.subtle.generateKey({ ...alg, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
const pasangan = await baru(), lain = await baru();
const jwk = { ...(await crypto.subtle.exportKey('jwk', pasangan.publicKey)), kid: 'k1' };
const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
async function token(ubah = {}, kunci = pasangan.privateKey) {
  const t = Math.floor(Date.now() / 1000), isi = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64({ aud: 'p', iss: 'https://securetoken.google.com/p', sub: 'u', iat: t, exp: t + 3600, email: 'a@tes', email_verified: true, ...ubah });
  return isi + '.' + Buffer.from(await crypto.subtle.sign(alg.name, kunci, Buffer.from(isi))).toString('base64url');
}
const env = { FIREBASE_PROJECT_ID: 'p', ADMIN_EMAIL: 'a@tes', KIRIM_MODE: 'live', APICOID_KEY: 'live', APICOID_TEST_KEY: 'uji', ASAL_ONGKIR: '340411' };
let db, versi, tanya, jawab;
const alat = {
  HttpError, wUpdate: (_, path, f, o = {}) => ({ path, f, o }),
  getDocRaw: async (_, p) => db.has(p) ? { data: structuredClone(db.get(p)), updateTime: 'v' + versi.get(p) } : null,
  commit: async (_, w) => w.forEach(({ path, f, o }) => {
    if ((o.mustNotExist && db.has(path)) || (o.updateTime && o.updateTime !== 'v' + versi.get(path))) throw Object.assign(new Error('x'), { status: 409 });
    db.set(path, { ...db.get(path), ...f }); versi.set(path, (versi.get(path) || 0) + 1);
  })
};
globalThis.fetch = async (url, o = {}) => {
  if (String(url).includes('googleapis')) return new Response(JSON.stringify({ keys: [jwk] }));
  const x = { path: String(url).replace('https://use.api.co.id/courier', ''), key: o.headers['x-api-co-id'], method: o.method, body: o.body && JSON.parse(o.body) };
  tanya.push(x); return jawab(x);
};
const ok = data => new Response(JSON.stringify({ is_success: true, data }), { headers: { 'Content-Type': 'application/json' } });
const minta = async (jalur, body = {}, e = env, tok) => kirim(e, '/kirim/' + jalur, new Request('https://w.tes', { method: 'POST', headers: { Authorization: 'Bearer ' + (tok || await token()) }, body: JSON.stringify(body) }), alat);
const B = { id: 'o1', quote: 'q', kurir: 'jnt', layanan: 'EZ' };
const pesanan = { status: 'lunas', nama: 'Budi Tes', wa: '+62 812-0000-0000', alamat: 'Jl. Tes 1, Kec. Coba, Kota Coba', produk: [{ nama: 'Kaos A' }, { nama: 'Kaos A' }], hargaKaos: 200000, kodePelunasan: 'FVCK-1' };
test.beforeEach(() => {
  tanya = []; versi = new Map(); db = new Map([['orders/o1', { ...pesanan }]]);
  jawab = () => ok({ id: 7, resi: 'JP0000000001', charged_amount: 14000 });
});

test('login: tanda tangan palsu, email lain, belum terverifikasi, kedaluwarsa ditolak', async () => {
  for (const [t, s] of [[await token({}, lain.privateKey), 401], [await token({ email: 'b@tes' }), 403], [await token({ email_verified: false }), 403], [await token({ exp: 1 }), 401], [await token({ aud: 'z' }), 401], ['a.b.c', 401]])
    await assert.rejects(minta('buat', B, env, t), { status: s });
  assert.equal(tanya.length, 0);
});
test('data penerima dari pesanan, bukan dari browser', async () => {
  const r = await minta('buat', { ...B, recipient_address: 'palsu', jemput: '2099-01-02T10:00:00+07:00' });
  assert.deepEqual(r, { resi: 'JP0000000001', biaya: 14000, mode: 'live' });
  const b = tanya[0].body; assert.equal(b.recipient_address, pesanan.alamat); assert.equal(b.recipient_phone, '081200000000');
  assert.equal(b.product_name, 'Kaos A x2'); assert.equal(b.product_price, 200000); assert.equal(b.picked_up_time, '2099-01-02T10:00:00+07:00'); assert.equal(tanya[0].key, 'live');
});
test('klik dua kali bersamaan atau berurutan hanya membayar sekali', async () => {
  jawab = async () => { await new Promise(r => setTimeout(r, 80)); return ok({ id: 7, resi: 'JP0000000001' }); };
  const h = await Promise.allSettled([minta('buat', B), minta('buat', B)]);
  assert.equal(h.find(x => x.status === 'rejected').reason.status, 409);
  assert.equal(h.filter(x => x.status === 'fulfilled').length, 1); assert.equal(tanya.length, 1);
  const r = await minta('buat', B); assert.equal(r.ada, true); assert.equal(r.resi, 'JP0000000001'); assert.equal(tanya.length, 1);
});
test('ditolak api: boleh dicoba lagi', async () => {
  jawab = () => new Response(JSON.stringify({ is_success: false, message: 'x' }), { status: 402 });
  await assert.rejects(minta('buat', B), e => e.status === 422 && /Saldo/.test(e.message));
  jawab = () => ok({ id: 8, resi: 'JP2' }); assert.equal((await minta('buat', B)).resi, 'JP2');
});
test('tanpa jawaban: terkunci sampai admin memastikan', async () => {
  jawab = () => { throw new Error('timeout'); };
  await assert.rejects(minta('buat', B), { status: 502 });
  jawab = () => ok({ id: 9, resi: 'JP3' });
  await assert.rejects(minta('buat', B), { status: 428 }); assert.equal(tanya.length, 1);
  assert.equal((await minta('buat', { ...B, paksa: true })).resi, 'JP3');
});
test('DP, sudah punya resi, dan jemput lampau ditolak tanpa memanggil api', async () => {
  db.get('orders/o1').status = 'dp'; await assert.rejects(minta('buat', B), { status: 409 });
  db.set('orders/o1', { ...pesanan, resi: 'X' }); await assert.rejects(minta('buat', B), { status: 409 });
  db.set('orders/o1', { ...pesanan }); await assert.rejects(minta('buat', { ...B, jemput: '2020-01-01' }), { status: 400 });
  assert.equal(tanya.length, 0);
});
test('mode uji: kunci uji dan catatan terpisah, pesanan tidak berubah', async () => {
  const r = await minta('buat', B, { ...env, KIRIM_MODE: 'uji' });
  assert.equal(r.mode, 'uji'); assert.equal(tanya[0].key, 'uji'); assert.ok(db.has('kirimApi/uji_o1')); assert.ok(!db.has('kirimApi/o1')); assert.deepEqual(db.get('orders/o1'), pesanan);
  await assert.rejects(minta('info', {}, { ...env, KIRIM_MODE: 'uji', APICOID_TEST_KEY: '' }), { status: 503 });
});
test('tarif hanya J&T EZ, dengan alamat pengirim tersimpan', async () => {
  jawab = () => ok({ quote_id: 'q9', rates: [{ courier_name: 'JNE', service_code: 'REG', total_price: 1 }, { courier_name: 'J&T Express', courier_code: 'jnt', service_code: 'EZ', price: 9000, total_price: 11000 }] });
  const r = await minta('tarif', { id: 'o1', tujuan: '32.73.02', gram: 500, cara: 'antar', alamatId: 'a1' });
  assert.equal(r.total, 11000); assert.equal(r.quote, 'q9'); assert.match(tanya[0].path, /sender_address_id=a1&destination_district_code=327302&weight=0\.5&sender_type=dropped/);
});
test('label PDF, lalu batal, lalu bisa dibuat ulang', async () => {
  await assert.rejects(minta('label', B), { status: 404 });
  await minta('buat', B);
  jawab = () => new Response('%PDF', { headers: { 'Content-Type': 'application/pdf' } });
  assert.ok(await minta('label', B) instanceof ArrayBuffer); assert.equal(tanya.at(-1).path, '/v1/orders/7/label');
  jawab = () => ok({}); await minta('batal', B); await assert.rejects(minta('label', B), { status: 404 });
  jawab = () => ok({ id: 10, resi: 'JP4' }); assert.equal((await minta('buat', B)).resi, 'JP4');
});
test('jalur /kirim hanya untuk domain admin', async () => {
  const e = { ...env, ALLOWED_ORIGINS: 'https://toko.tes', ADMIN_ORIGINS: 'https://admin.tes' };
  const m = (Origin, method = 'POST') => worker.fetch(new Request('https://w.tes/kirim/info', { method, headers: { Origin }, body: method === 'POST' ? '{}' : undefined }), e, {});
  assert.equal((await m('https://asing.tes')).status, 403); assert.equal((await m('https://admin.tes')).status, 401);
  assert.match((await m('https://admin.tes', 'OPTIONS')).headers.get('Access-Control-Allow-Headers'), /Authorization/);
});
test('ubah alamat pengirim: yang baru dipakai walau alamat lama masih default, yang sama tidak dibuat dobel', async () => {
  const list = [{ id: 1, is_default: true, contact_name: 'Toko Lama', contact_phone: '081200000000', district_code: '340411', address_line: 'Jl. Lama Sekali 1', postal_code: '55584' }];
  jawab = x => { if (x.path === '/v1/balance') return ok({ balance: 5 }); if (x.method === 'POST') { list.push({ ...x.body, id: 2, is_default: false }); return ok({ id: 2 }); } return ok(list); };
  assert.equal((await minta('info')).alamat.teks, 'Jl. Lama Sekali 1');
  const isi = { nama: 'Toko Baru', hp: '+62 812-1111-1111', pos: '55584', alamat: 'Jl. Baru Sekali 2' };
  await minta('alamat', isi); await minta('alamat', isi);
  assert.equal(list.length, 2);
  assert.deepEqual((await minta('info')).alamat, { id: 2, nama: 'Toko Baru', teks: 'Jl. Baru Sekali 2', hp: '081211111111', pos: '55584' });
  await minta('alamat', { nama: 'Toko Lama', hp: '081200000000', pos: '55584', alamat: 'Jl. Lama Sekali 1' });
  assert.equal(list.length, 2); assert.equal((await minta('info')).alamat.id, 1);
  await assert.rejects(minta('alamat', { ...isi, alamat: 'x' }), { status: 400 });
});
test('pemakaian ongkir: hanya /v2/rates berhasil mode asli yang dihitung, lalu disimpan per bulan WIB', async () => {
  hitungTarif.n = 0;
  jawab = x => x.path.startsWith('/v2/rates') ? ok({ quote_id: 'q', rates: [{ courier_name: 'JNT Express', service_code: 'EZ', courier_code: 'jnt', total_price: 9000 }] }) : ok({ balance: 50000 });
  const H = { id: 'o1', tujuan: '327302', gram: 250, cara: 'antar' };
  await minta('hitung', H).catch(() => {}); const asli = hitungTarif.n;
  await minta('hitung', H, { ...env, KIRIM_MODE: 'uji' }).catch(() => {}); assert.equal(hitungTarif.n, asli);
  assert.equal(asli, tanya.filter(x => x.path.startsWith('/v2/rates') && x.key === 'live').length);
  hitungTarif.n = 3; const tulis = [];
  await simpanHitungan(env, { ...alat, commit: async (_, w) => tulis.push(...w) });
  assert.equal(hitungTarif.n, 0); assert.match(tulis[0].path, /^kirimApi\/_pakai_\d{4}-\d{2}$/); assert.deepEqual(tulis[0].o, { increment: { n: 3 } });
  hitungTarif.n = 2; await simpanHitungan(env, { ...alat, commit: async () => { throw new Error('putus'); } }); assert.equal(hitungTarif.n, 2);
  const bulan = tulis[0].path.slice(-7); db.set('kirimApi/_pakai_' + bulan, { n: 40, waktu: 5 });
  assert.deepEqual(await minta('pemakaian'), { bulan, n: 42 + (AWAL_TARIF[bulan] || 0), awal: AWAL_TARIF[bulan] || 0, sejak: null, waktu: 5, saldo: 50000 });
  hitungTarif.n = 0;
});
test('pemakaian ongkir: bukan admin ditolak', async () => { await assert.rejects(minta('pemakaian', {}, env, await token({ email: 'b@tes' })), { status: 403 }); });
