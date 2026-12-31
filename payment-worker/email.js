/* Email ke pembeli lewat Resend, untuk FvcktheRules dan Gloriam: invoice saat pesan, dan kabar saat pembayaran diterima.
   Rahasia: RESEND_KEY. Domain pengirim harus sudah aktif di Resend.
   Balas true hanya kalau Resend menerimanya. Selain itu pemanggil tetap memakai Apps Script (Gmail). */
const PENGIRIM = 'pesanan@fucktherules.my.id';
const TOKO = {
  frls: { nama: 'FvcktheRules', situs: 'https://fucktherules.my.id', balas: 'fvcktherules3404@gmail.com' },
  gloriam: { nama: 'Gloriam', situs: 'https://gloriam.id', balas: 'gloriammakestand@gmail.com' }
};
const rp = n => 'Rp' + Number(n || 0).toLocaleString('id-ID');
const aman = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function kirim(env, d, judul, kabar, isi) {
  if (!env.RESEND_KEY || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email || '')) return false;
  const t = TOKO[env.TOKO === 'gloriam' ? 'gloriam' : 'frls'], garis = 'padding:8px 0;border-bottom:1px solid #ddd';
  isi = [['ID Pesanan', d.kodePelunasan], ...isi].filter(x => x[1]);
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        from: `${t.nama} <${PENGIRIM}>`, to: [d.email], reply_to: t.balas, subject: `${judul} ${d.kodePelunasan} | ${t.nama}`,
        text: `Hai ${d.nama},\n${kabar}\n\n${isi.map(x => x.join(': ')).join('\n')}\n\nCek pesanan: ${t.situs}/pantau`,
        html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111"><h2 style="background:#000;color:#fff;padding:18px;margin:0">${t.nama.toUpperCase()}</h2><p>Hai ${aman(d.nama)},<br>${kabar}</p><table style="width:100%;border-collapse:collapse">${isi.map(x => `<tr><td style="${garis}">${aman(x[0])}</td><td style="${garis};text-align:right"><b>${aman(x[1])}</b></td></tr>`).join('')}</table><p><a href="${t.situs}/pantau" style="display:inline-block;background:#000;color:#fff;padding:12px 20px;text-decoration:none">Cek pesanan</a></p></div>`
      })
    });
    if (!r.ok) console.error('Resend', r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.error('Resend gagal:', e && e.message || e); return false; }
}

export function emailBayar(env, d) {
  const dp = Number(d.sisa) > 0;
  return kirim(env, d, dp ? 'DP diterima' : 'Pembayaran diterima', dp ? 'DP kamu sudah kami terima.' : 'Pembayaran kamu sudah kami terima.',
    [['Produk', d.produkText], ['Warna', d.warna], ['Ukuran', d.size], ['Total', rp(d.totalAkhir)], ['Dibayar', rp(d.dibayar)], ['Sisa', dp && rp(d.sisa)]]);
}

export function emailInvoice(env, o) {
  const barang = Array.isArray(o.produk) ? o.produk : [{ nama: o.produk, warna: o.warna, size: o.size, tambahan: o.tambahan, harga: o.hargaKaos }];
  const potongan = Number(o.hargaKaos || 0) + Number(o.ongkir || 0) - Number(o.totalAkhir || 0), jam = (Number(env.PAYMENT_EXPIRY_MINUTES) || 180) / 60;
  return kirim(env, o, 'Invoice', `Pesanan kamu sudah kami catat. Kalau belum dibayar, selesaikan pembayarannya dalam ${jam} jam.`, [
    ...barang.map(b => [[b.nama, b.jenis !== 'aksesoris' && b.warna, b.jenis !== 'aksesoris' && b.size, b.tambahan].filter(Boolean).join(', '), rp(b.harga)]),
    ['Ongkir', rp(o.ongkir)], ['Potongan ' + (o.voucherKode || ''), potongan > 0 && '-' + rp(potongan)], ['Total', rp(o.totalAkhir)],
    ['Dibayar sekarang (DP)', o.payMode === 'dp' && rp(o.payAmount)], ['Alamat', o.alamat]
  ]);
}
