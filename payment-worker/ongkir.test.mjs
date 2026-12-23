// Tes ongkir tanpa jaringan: api.co.id ditiru. Kode wilayah dan tarif di sini fiktif.
// Jalankan: cd payment-worker && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const env = { APICOID_KEY: 'k-tes', ALLOWED_ORIGINS: 'https://toko.tes', ASAL_ONGKIR: 'DI Yogyakarta|Kabupaten Sleman|Ngemplak' };
const W = {
  provinces: [{ code: '34', name: 'DAERAH ISTIMEWA YOGYAKARTA' }, { code: '32', name: 'Jawa Barat' }],
  'cities?province=34': [{ code: '3404', name: 'KAB. SLEMAN' }],
  'cities?province=32': [{ code: '3204', name: 'KAB. BANDUNG' }, { code: '3273', name: 'KOTA BANDUNG' }],
  'districts?city=3404': [{ code: '340411', name: 'Ngemplak' }],
  'districts?city=3273': [{ code: '327302', name: 'COBLONG' }],
  'districts?city=3204': [{ code: '320401', name: 'Cileunyi' }]
};
let tarif, status, nama;
globalThis.fetch = async (url, o) => {
  assert.equal(o.headers['x-api-co-id'], 'k-tes');
  const path = String(url).replace('https://use.api.co.id/courier', '');
  const res = (data, s = 200) => new Response(JSON.stringify({ is_success: s === 200, message: 'x', data }), { status: s });
  if (path.startsWith('/v1/locations/')) return res(W[path.slice(14)]);
  tarif.push(path);
  return res({ rates: [{ courier_name: 'JNT Cargo', service_code: 'EZ', price: 1 }, { courier_name: 'JNE Express', service_code: 'REG', price: 9000 }, { courier_name: nama, service_code: 'EZ', price: 20000, total_price: 20000 }] }, status);
};
let ip = 0;
const minta = (body, h = {}) => worker.fetch(new Request('https://w.tes/ongkir', { method: 'POST', headers: { Origin: 'https://toko.tes', 'CF-Connecting-IP': String(++ip), ...h }, body: JSON.stringify(body) }), env, {});
const A = { provinsi: 'Jawa Barat', kota: 'Kota Bandung', kecamatan: 'Coblong', berat: 250 };
test.beforeEach(() => { tarif = []; status = 200; nama = 'JNT Express'; });

test('tarif J&T Express per kecamatan, permintaan kedua dari simpanan', async () => {
  const r = await minta(A); assert.equal(r.status, 200); assert.equal((await r.json()).harga, 20000);
  assert.match(tarif[0], /origin_district_code=340411&destination_district_code=327302&weight=0\.25$/);
  await minta(A); assert.equal(tarif.length, 1);
});
test('kota dan kabupaten bernama sama tidak tertukar', async () => {
  await minta({ ...A, kota: 'Kabupaten Bandung', kecamatan: 'Cileunyi' }); assert.match(tarif[0], /=320401&/);
});
test('wilayah tidak dikenal ditolak tanpa memakai jatah', async () => {
  assert.equal((await minta({ ...A, kecamatan: 'Tidak Ada' })).status, 404); assert.equal(tarif.length, 0);
});
test('jatah habis dibalas 503 dan tidak disimpan', async () => {
  status = 429; assert.equal((await minta({ ...A, berat: 500 })).status, 503);
  status = 200; assert.equal((await minta({ ...A, berat: 500 })).status, 200);
});
test('isian tidak valid, tanpa Origin, dan Origin asing ditolak', async () => {
  assert.equal((await minta({ ...A, berat: 0 })).status, 400);
  assert.equal((await minta({ ...A, kota: '' })).status, 400);
  assert.equal((await minta(A, { Origin: '' })).status, 403);
  assert.equal((await minta(A, { Origin: 'https://lain.tes' })).status, 403);
});
test('satu IP dibatasi per jam', async () => {
  let r; for (let i = 0; i < 31; i++) r = await minta(A, { 'CF-Connecting-IP': 'sama' });
  assert.equal(r.status, 429);
});
test('key belum dipasang', async () => {
  const r = await worker.fetch(new Request('https://w.tes/ongkir', { method: 'POST', headers: { Origin: 'https://toko.tes' }, body: '{}' }), { ...env, APICOID_KEY: '' }, {});
  assert.equal(r.status, 503);
});
test('nama J&T ditulis dua cara, dan J&T Cargo tidak ikut', async () => {
  nama = 'J&T Express'; assert.equal((await (await minta({ ...A, berat: 700 })).json()).harga, 20000);
  nama = 'Kurir Lain'; const r = await minta({ ...A, berat: 800 }); assert.equal(r.status, 404); assert.match((await r.json()).error, /JNE Express REG/);
});
