// Tes pintu pembayaran Wfactory tanpa jaringan: Midtrans ditiru. Semua kunci di sini dibuat saat tes berjalan.
// Jalankan: cd payment-worker && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const b64 = b => Buffer.from(b).toString('base64'), A = { name: 'ECDSA', namedCurve: 'P-256' };
const pasangan = await crypto.subtle.generateKey(A, true, ['sign', 'verify']), asing = await crypto.subtle.generateKey(A, true, ['sign', 'verify']);
const env = { MIDTRANS_SERVER_KEY: 'SB-tes', ALLOWED_ORIGINS: 'https://toko.tes', APICOID_KEY: 'k-tes', WFACTORY_SITUS: 'https://wf-baru.tes,https://wf.tes', WFACTORY_KUNCI: b64(await crypto.subtle.exportKey('raw', pasangan.publicKey)) };
let dikirim, status;
globalThis.fetch = async (url, o) => {
  dikirim.push({ url: String(url), h: new Headers(o.headers), b: o.body && JSON.parse(o.body) });
  if (String(url).includes('/snap/v1/')) return new Response(JSON.stringify({ token: 't', redirect_url: 'https://app.sandbox.midtrans.com/snap/v4/t' }), { status: 201 });
  if (String(url).includes('/courier/v2/rates')) return new Response(JSON.stringify({ is_success: true, data: { quote_id: 'q', rates: [{ courier_name: 'JNE Express', service_code: 'REG', normal_price: 9000, price: 8000, etd: '1-2', courier_image: 'x' }] } }));
  return new Response(JSON.stringify(status || { status_code: '404' }));
};
async function minta(jalur, isi, { kunci = pasangan.privateKey, waktu = Date.now(), tandaJalur = jalur, ubah = x => x } = {}) {
  const t = JSON.stringify(isi), s = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kunci, new TextEncoder().encode(`${waktu}.${tandaJalur}.${t}`));
  const r = await worker.fetch(new Request('https://w.tes' + jalur, { method: 'POST', headers: { 'X-Tanda': `${waktu}.${b64(s)}` }, body: ubah(t) }), env); return { s: r.status, d: await r.json() };
}
const P = { kode: 'WF-0123456789', jumlah: 55000, barang: 'Wfactory Siap pakai, kapas', nama: 'Budi', email: 'budi@tes.id', selesai: 'https://wf.tes/pesanan/?k=1' };
test.beforeEach(() => { dikirim = []; status = null; });

test('transaksi dibuat dengan jumlah, alamat selesai, dan alamat kabar milik Wfactory', async () => {
  const r = await minta('/wfactory/snap', P); assert.equal(r.s, 200); assert.deepEqual(r.d, { url: 'https://app.sandbox.midtrans.com/snap/v4/t' });
  const [{ b, h }] = dikirim; assert.deepEqual(b.transaction_details, { order_id: P.kode, gross_amount: 55000 }); assert.equal(b.callbacks.finish, P.selesai); assert.equal(h.get('X-Override-Notification'), 'https://wf.tes/api/notif');
});
test('tanda tangan salah, kedaluwarsa, isi diubah, atau untuk jalur lain ditolak sebelum ke Midtrans', async () => {
  assert.equal((await minta('/wfactory/snap', P, { kunci: asing.privateKey })).s, 403);
  assert.equal((await minta('/wfactory/snap', P, { waktu: Date.now() - 6 * 60000 })).s, 403);
  assert.equal((await minta('/wfactory/snap', P, { ubah: t => t.replace('55000', '1000') })).s, 403);
  assert.equal((await minta('/wfactory/snap', P, { tandaJalur: '/wfactory/status' })).s, 403);
  assert.equal((await worker.fetch(new Request('https://w.tes/wfactory/snap', { method: 'POST', body: JSON.stringify(P) }), env)).status, 403);
  assert.equal(dikirim.length, 0);
});
test('isian yang tidak wajar ditolak', async () => {
  for (const x of [{ kode: 'FTR-ABC123_Fabcde' }, { jumlah: 0 }, { jumlah: 5e6 }, { jumlah: 1000.5 }, { selesai: 'https://wf.tes.jahat.id/' }]) assert.equal((await minta('/wfactory/snap', { ...P, ...x })).s, 400, JSON.stringify(x));
  assert.equal(dikirim.length, 0);
});
test('status hanya untuk pesanan Wfactory, tanpa data pembeli', async () => {
  assert.deepEqual((await minta('/wfactory/status', { kode: P.kode })).d, { kode: P.kode });
  status = { status_code: '200', transaction_status: 'settlement', gross_amount: '55000.00', payment_type: 'qris', customer_details: { email: 'x' } };
  assert.deepEqual((await minta('/wfactory/status', { kode: P.kode })).d, { kode: P.kode, transaction_status: 'settlement', gross_amount: '55000.00', payment_type: 'qris' });
  assert.equal((await minta('/wfactory/status', { kode: 'FTR-ABC123_Fabcde' })).s, 400);
});
test('tarif ongkir untuk langganan: hanya dengan tanda tangan dan isian yang benar', async () => {
  const T = { kode: P.kode, asal: '340411', tujuan: '327302', gram: 500 }, r = await minta('/wfactory/ongkir', T); assert.equal(r.s, 200); assert.deepEqual(r.d.rates, [{ courier_name: 'JNE Express', service_code: 'REG', etd: '1-2', normal_price: 9000, price: 8000 }]);
  assert.match(dikirim[0].url, /origin_district_code=340411&destination_district_code=327302&weight=0\.5$/); assert.equal(dikirim[0].h.get('x-api-co-id'), 'k-tes'); dikirim = [];
  for (const x of [{ asal: '34' }, { tujuan: 'abc' }, { gram: 0 }, { gram: 6e4 }]) assert.equal((await minta('/wfactory/ongkir', { ...T, ...x })).s, 400); assert.equal((await minta('/wfactory/ongkir', T, { kunci: asing.privateKey })).s, 403); assert.equal(dikirim.length, 0);
});
test('tanpa WFACTORY_KUNCI pintunya tertutup', async () => { const k = env.WFACTORY_KUNCI; delete env.WFACTORY_KUNCI; assert.equal((await minta('/wfactory/snap', P)).s, 403); env.WFACTORY_KUNCI = k; });
