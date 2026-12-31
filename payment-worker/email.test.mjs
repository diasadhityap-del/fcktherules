// Tes email Resend tanpa jaringan. Semua data fiktif. Judul dan isinya harus sama dengan Apps Script pesanan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emailBayar, emailInvoice, emailKirim } from './email.js';

let kirim, kode;
globalThis.fetch = async (url, o) => { if (!kode) throw new Error('putus'); kirim.push([url, o.headers.Authorization, JSON.parse(o.body)]); return new Response('{}', { status: kode }); };
const env = { RESEND_KEY: 'k' }, d = { email: 'a@tes.id', nama: '<b>A</b>', kodePelunasan: 'FVCK-1', alamat: 'Jl <i>', produk: 'KAOS B', warna: 'Putih', size: 'M', hargaKaos: 120000, ongkir: 15000, totalAkhir: 135000 };
const isi = () => kirim.map(x => x[2]);
test.beforeEach(() => { kirim = []; kode = 200; });

test('pembayaran: judul lunas, DP, dan pelunasan; isian pembeli tidak jadi HTML', async () => {
  for (const x of [{ status: 'lunas', dibayar: 135000 }, { status: 'dp', dibayar: 70000, sisa: 65000 }, { status: 'lunas', tahap: 'P', dibayar: 65000 }]) assert.equal(await emailBayar(env, { ...d, ...x }), true);
  assert.deepEqual(isi().map(m => m.subject), ['Pembayaran Anda Telah Kami Terima (FVCK-1)', 'Pembayaran DP Anda Telah Kami Terima (FVCK-1)', 'Pelunasan Anda Telah Kami Terima (FVCK-1)']);
  assert.match(isi()[1].text, /Sisa Pelunasan +: Rp65\.000/); assert.match(isi()[2].text, /DP Sebelumnya +: Rp70\.000/);
  for (const m of isi()) { assert.equal(m.from, 'Gloriam <pesanan@gloriam.id>'); assert.equal(m.reply_to, 'gloriammakestand@gmail.com'); assert.ok(!/<b>A|<i>/.test(m.html)); assert.ok(!/f[uv]ckthe/i.test(m.html + m.text + m.subject)); }
});
test('gagal atau belum diatur = false, supaya Apps Script yang mengirim', async () => {
  assert.equal(await emailBayar({}, d), false); assert.equal(await emailBayar(env, { ...d, email: '' }), false); assert.equal(kirim.length, 0);
  kode = 401; assert.equal(await emailBayar(env, d), false); kode = 0; assert.equal(await emailBayar(env, d), false);
});
test('pesanan baru: keranjang dan satu barang, voucher dan DP hanya kalau ada', async () => {
  await emailInvoice(env, { ...d, hargaKaos: 270000, totalAkhir: 262000, voucherKode: 'V20', payMode: 'dp', payAmount: 150000, produk: [{ nama: 'KAOS A', warna: 'Hitam', size: 'L' }, { nama: 'TOPI', warna: '-', size: '-' }] });
  await emailInvoice(env, { ...d, payMode: 'lunas' });
  const [a, b] = isi();
  assert.equal(a.subject, 'Pesanan Anda Telah Kami Terima - Menunggu Pembayaran DP (FVCK-1)'); assert.equal(b.subject, 'Pesanan Anda Telah Kami Terima - Menunggu Pembayaran (FVCK-1)');
  assert.match(a.text, /- KAOS A \(Hitam \| L\)\n- TOPI\n/); assert.match(a.text, /Voucher +: V20/); assert.match(a.text, /Sisa Pelunasan +: Rp112\.000/);
  const tautan = (m, tahap) => m.html.includes('/?pindah=' + encodeURIComponent(JSON.stringify({ b: ['FVCK-1', tahap] })));
  await emailBayar(env, { ...d, status: 'dp', dibayar: 70000, sisa: 65000 }); await emailBayar(env, { ...d, status: 'lunas', dibayar: 135000 });
  assert.ok(tautan(b, 'F')); assert.ok(tautan(isi()[2], 'P')); assert.ok(!isi()[3].html.includes('pindah'));   // tombol bayar hanya selama masih ada tagihan
  assert.match(b.text, /- KAOS B \(Putih \| M\)/); assert.ok(!/Voucher|DP/.test(b.text));
});
test('pesanan dikirim memuat nomor resi dan alamat', async () => {
  assert.equal(await emailKirim(env, { ...d, resi: 'JP123' }), true);
  assert.equal(isi()[0].subject, 'Pesanan Anda Telah Dikirim (FVCK-1)'); assert.match(isi()[0].text, /Nomor Resi : JP123/); assert.match(isi()[0].html, /JP123/);
});
