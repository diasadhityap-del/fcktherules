// Tes lacak resi tanpa jaringan: Firestore dan RajaOngkir ditiru. Resi, nama, dan nomor di sini fiktif.
// Jalankan: cd payment-worker && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { lacakResi, rapikan, samarkan } from './resi.js';

class HttpError extends Error { constructor(status, m) { super(m); this.status = status; } }
const env = { RAJAONGKIR_KEY: 'k' };
let db, tanya, jawab;
const alat = {
  HttpError, wUpdate: (_, path, f) => [path, f], commit: async (_, w) => w.forEach(([p, f]) => db.set(p, structuredClone(f))),
  getDocRaw: async (_, p) => db.has(p) ? { data: db.get(p) } : null
};
globalThis.fetch = async (url, o) => { tanya.push([String(url), o]); return new Response(JSON.stringify(jawab.body), { status: jawab.status || 200 }); };
const m = (d, t, x, k = 'SLEMAN') => ({ manifest_description: x, manifest_date: d, manifest_time: t, city_name: k });
const jalan = { delivered: false, summary: { status: 'ON PROCESS' }, manifest: [m('2026-12-20', '10:00:00', 'Paket diterima oleh drop point'), m('2026-12-21', '08:30:00', 'Paket telah sampai di BANDUNG', 'BANDUNG')] };
let ip = 0;
const minta = (kode = 'FVCK-1', dari = 'ip' + (++ip)) => lacakResi(env, kode, dari, alat);
test.beforeEach(() => { tanya = []; jawab = { body: { meta: { code: 200 }, data: jalan } }; db = new Map([['lacak/FVCK-1', { resi: 'jp1234567890' }], ['lacak/FVCK-2', { resi: '' }]]); });

test('riwayat terbaru di atas, permintaan kedua dari simpanan', async () => {
  const r = await minta(); assert.equal(r.tahap, 1); assert.equal(r.riwayat[0].kota, 'BANDUNG'); assert.equal(r.riwayat[0].waktu, '2026-12-21 08:30');
  assert.match(tanya[0][0], /awb=JP1234567890&courier=jnt$/); assert.equal(tanya[0][1].headers.key, 'k');
  await minta(); assert.equal(tanya.length, 1);
});
test('simpanan basi ditanya ulang, paket diterima tidak pernah', async () => {
  await minta(); db.get('resiSimpan/FVCK-1').dicek -= 31 * 60000; jawab.body.data = { ...jalan, delivered: true };
  assert.equal((await minta()).tahap, 3); assert.equal(tanya.length, 2);
  db.get('resiSimpan/FVCK-1').dicek = 0; await minta(); assert.equal(tanya.length, 2);
});
test('resi diganti admin tidak memakai simpanan lama', async () => {
  await minta(); db.set('lacak/FVCK-1', { resi: 'JP9999999999' }); await minta(); assert.equal(tanya.length, 2);
});
test('belum dikirim dan pesanan tidak ada: penyedia tidak dihubungi', async () => {
  assert.deepEqual(await minta('FVCK-2'), { ada: false });
  await assert.rejects(minta('X-0'), { status: 404 }); assert.equal(tanya.length, 0);
});
test('api.co.id dipakai lebih dulu; resi yang tidak dikenal diteruskan ke RajaOngkir atau tautan J&T', async () => {
  const e = { APICOID_KEY: 'c' }, co = { is_success: true, data: { status: 'shipping', history: [{ status: 'processing', message: 'Order dibuat', occurred_at: '2026-08-07T14:03:00+07:00' }, { status: 'shipping', message: 'Paket dijemput kurir', occurred_at: '2026-08-08T09:20:00+07:00' }] } };
  jawab = { body: co };
  const r = await lacakResi(e, 'FVCK-1', 'co1', alat); assert.equal(r.tahap, 1); assert.equal(r.riwayat[0].waktu, '2026-08-08 09:20'); assert.match(tanya[0][0], /orders\/track\/JP1234567890$/);
  db.delete('resiSimpan/FVCK-1'); co.data.status = 'delivered'; assert.equal((await lacakResi(e, 'FVCK-1', 'co2', alat)).tahap, 3);
  db.delete('resiSimpan/FVCK-1'); jawab = { status: 404, body: { is_success: false } }; tanya = [];
  await assert.rejects(lacakResi(e, 'FVCK-1', 'co3', alat), { status: 503 }); assert.equal(tanya.length, 1);
  await lacakResi({ ...e, RAJAONGKIR_KEY: 'k' }, 'FVCK-1', 'co4', alat); assert.equal(tanya.length, 3);
});
test('resi belum dipindai: riwayat kosong, bukan galat', async () => {
  jawab = { status: 404, body: { meta: { code: 404, message: 'Waybill not found' } } };
  const r = await minta(); assert.equal(r.ada, true); assert.equal(r.riwayat.length, 0);
});
test('nama penerima, kurir, dan nomor HP disamarkan', () => {
  assert.equal(samarkan('Paket telah diterima oleh BUDI SANTOSO'), 'Paket telah diterima');
  assert.equal(samarkan('Paket dibawa kurir ANDI 081234567890'), 'Paket dibawa kurir');
  assert.equal(samarkan('Hubungi 0812-3456-7890'), 'Hubungi ***');
  assert.doesNotMatch(JSON.stringify(rapikan({ delivered: true, summary: { status: 'DELIVERED', receiver_name: 'BUDI' }, delivery_status: { pod_receiver: 'BUDI' }, manifest: [m('2026-12-22', '11:00', 'Delivered. Received by BUDI')] })), /BUDI/);
});
test('tahap diantar, dan retur tidak dianggap diterima', () => {
  assert.equal(rapikan({ manifest: [m('2026-12-22', '08:00', 'Paket akan dikirim ke alamat penerima')] }).tahap, 2);
  const r = rapikan({ delivered: true, summary: { status: 'RETUR' }, manifest: [m('2026-12-22', '08:00', 'Paket dikembalikan'), m('2026-12-21', '08:00', 'x')] });
  assert.equal(r.retur, true); assert.equal(r.tahap, 1);
});
test('satu IP dibatasi per jam, key kosong 503', async () => {
  for (let i = 0; i < 40; i++) await minta('FVCK-1', 'sama');
  await assert.rejects(minta('FVCK-1', 'sama'), { status: 429 });
  await assert.rejects(lacakResi({}, 'FVCK-1', 'z', alat), { status: 503 });
});
test('gangguan: pakai data terakhir kalau ada, galat kalau tidak, dan jatah habis tidak ditembak terus', async () => {
  await minta(); db.get('resiSimpan/FVCK-1').dicek = 0; jawab = { status: 429, body: { meta: { code: 429, message: 'limit' } } };
  assert.equal((await minta()).tahap, 1);
  db.delete('resiSimpan/FVCK-1'); const n = tanya.length; await assert.rejects(minta(), { status: 503 }); assert.equal(tanya.length, n);
});
