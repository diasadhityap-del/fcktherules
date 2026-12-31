// Tes email Brevo tanpa jaringan. Semua data fiktif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { kirimEmail } from './email.js';

let kirim, kode;
globalThis.fetch = async (url, o) => { if (!kode) throw new Error('putus'); kirim.push([url, o.headers['api-key'], JSON.parse(o.body)]); return new Response('{}', { status: kode }); };
const env = { BREVO_KEY: 'k' }, d = { email: 'a@tes.id', nama: '<b>A</b>', kodePelunasan: 'FVCK-1', produkText: 'KAOS', totalAkhir: 135000, dibayar: 135000, sisa: 0 };
test.beforeEach(() => { kirim = []; kode = 201; });

test('nama toko dan alamat balasan sesuai tokonya, isian pembeli tidak jadi HTML', async () => {
  assert.equal(await kirimEmail(env, d), true); assert.equal(await kirimEmail({ ...env, TOKO: 'gloriam' }, { ...d, dibayar: 70000, sisa: 65000 }), true);
  const [a, b] = kirim.map(x => x[2]);
  assert.equal(a.sender.name, 'FvcktheRules'); assert.match(a.subject, /^Pembayaran diterima FVCK-1/); assert.ok(!a.htmlContent.includes('<b>A</b>')); assert.ok(!a.htmlContent.includes('Sisa'));
  assert.equal(b.sender.name, 'Gloriam'); assert.equal(b.replyTo.email, 'gloriammakestand@gmail.com'); assert.match(b.subject, /^DP diterima/); assert.match(b.htmlContent, /Rp65\.000/); assert.ok(!/fvckthe/i.test(b.htmlContent + b.subject));
});
test('gagal atau belum diatur = false, supaya Apps Script yang mengirim', async () => {
  assert.equal(await kirimEmail({}, d), false); assert.equal(await kirimEmail(env, { ...d, email: '' }), false); assert.equal(kirim.length, 0);
  kode = 401; assert.equal(await kirimEmail(env, d), false); kode = 0; assert.equal(await kirimEmail(env, d), false);
});
