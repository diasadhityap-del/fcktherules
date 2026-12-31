// Tes email Resend tanpa jaringan. Semua data fiktif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emailBayar, emailInvoice } from './email.js';

let kirim, kode;
globalThis.fetch = async (url, o) => { if (!kode) throw new Error('putus'); kirim.push([url, o.headers.Authorization, JSON.parse(o.body)]); return new Response('{}', { status: kode }); };
const env = { RESEND_KEY: 'k' }, d = { email: 'a@tes.id', nama: '<b>A</b>', kodePelunasan: 'FVCK-1', produkText: 'KAOS', totalAkhir: 135000, dibayar: 135000, sisa: 0 };
test.beforeEach(() => { kirim = []; kode = 200; });

test('nama toko dan alamat balasan sesuai tokonya, isian pembeli tidak jadi HTML', async () => {
  assert.equal(await emailBayar(env, d), true); assert.equal(await emailBayar({ ...env, TOKO: 'gloriam' }, { ...d, dibayar: 70000, sisa: 65000 }), true);
  const [a, b] = kirim.map(x => x[2]);
  assert.equal(a.from, 'FvcktheRules <pesanan@fucktherules.my.id>'); assert.match(a.subject, /^Pembayaran diterima FVCK-1/); assert.ok(!a.html.includes('<b>A</b>')); assert.ok(!a.html.includes('Sisa'));
  assert.equal(b.from, 'Gloriam <pesanan@fucktherules.my.id>'); assert.equal(b.reply_to, 'gloriammakestand@gmail.com'); assert.match(b.subject, /^DP diterima/); assert.match(b.html, /Rp65\.000/); assert.ok(!/fvckthe/i.test(b.html + b.subject));
});
test('gagal atau belum diatur = false, supaya Apps Script yang mengirim', async () => {
  assert.equal(await emailBayar({}, d), false); assert.equal(await emailBayar(env, { ...d, email: '' }), false); assert.equal(kirim.length, 0);
  kode = 401; assert.equal(await emailBayar(env, d), false); kode = 0; assert.equal(await emailBayar(env, d), false);
});
test('invoice: rincian keranjang dan satu barang, potongan dan DP hanya kalau ada', async () => {
  const o = { ...d, hargaKaos: 270000, ongkir: 12000, totalAkhir: 262000, voucherKode: 'V20', payMode: 'dp', payAmount: 150000, alamat: 'Jl <i>', produk: [{ nama: 'KAOS A', warna: 'Hitam', size: 'L', harga: 135000 }, { nama: 'TOPI', warna: '-', size: '-', jenis: 'aksesoris', harga: 135000 }] };
  await emailInvoice(env, o); await emailInvoice(env, { ...d, produk: 'KAOS B', warna: 'Putih', size: 'M', hargaKaos: 135000, ongkir: 0, payMode: 'lunas' });
  const [a, b] = kirim.map(x => x[2].text);
  assert.match(a, /KAOS A, Hitam, L: Rp135\.000\nTOPI: Rp135\.000\nOngkir: Rp12\.000\nPotongan V20: -Rp20\.000\nTotal: Rp262\.000\nDibayar sekarang \(DP\): Rp150\.000/);
  assert.match(b, /KAOS B, Putih, M: Rp135\.000/); assert.ok(!/Potongan|DP/.test(b)); assert.ok(!kirim[0][2].html.includes('<i>'));
});
