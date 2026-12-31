/* Email ke pembeli lewat Resend: pesanan diterima, pembayaran diterima, dan pesanan dikirim. Email ke admin dikirim Apps Script.
   Rahasia: RESEND_KEY. Domain pengirim harus sudah aktif di Resend.
   Balas true hanya kalau Resend menerimanya. Selain itu pemanggil tetap memakai Apps Script (Gmail). */
const PENGIRIM = 'Gloriam <pesanan@gloriam.id>', BALAS = 'gloriammakestand@gmail.com';

async function kirim(env, ke, subject, paket) {
  if (!env.RESEND_KEY || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ke || '')) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ from: PENGIRIM, to: [ke], reply_to: BALAS, subject, text: paket.teks, html: paket.html })
    });
    if (!r.ok) console.error('Resend', r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.error('Resend gagal:', e && e.message || e); return false; }
}
// Pesanan dari database dijadikan baris spreadsheet seperti bacaBaris() di Apps Script
function baris(o) {
  const p = ringkasProduk(o), t = v => String(v == null ? '' : v);
  return {
    waktu: new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' }).replace(/(\d+)-(\d+)-(\d+)/, '$3/$2/$1') + ' WIB',
    nama: t(o.nama), alamat: t(o.alamat), produk: t(p.nama), warna: t(p.warna), size: t(p.size), kaos: num(o.hargaKaos), ongkir: num(o.ongkir),
    voucher: t(o.voucherKode), vdesk: t(o.voucherDeskripsi), total: num(o.totalAkhir), kode: t(o.kodePelunasan), resi: t(o.resi).trim()
  };
}

export function emailInvoice(env, o) {
  const info = { fase: 'baru', payMode: o.payMode, payAmount: num(o.payAmount) };
  return kirim(env, o.email, 'Pesanan Anda Telah Kami Terima - Menunggu Pembayaran' + (o.payMode === 'dp' ? ' DP' : '') + ' (' + o.kodePelunasan + ')', emailPelangganBaru(baris(o), info));
}
export function emailBayar(env, d) {
  const label = String(d.status).toLowerCase() === 'dp' ? 'DP' : 'Lunas', pelunasan = d.tahap === 'P';
  const info = { fase: 'bayar', dibayar: num(d.dibayar), sisa: num(d.sisa), metode: String(d.metode || ''), pelunasan, label };
  return kirim(env, d.email, (pelunasan ? 'Pelunasan' : label === 'DP' ? 'Pembayaran DP' : 'Pembayaran') + ' Anda Telah Kami Terima (' + d.kodePelunasan + ')', emailPelangganBayar(baris(d), info));
}
export const emailKirim = (env, o) => kirim(env, o.email, 'Pesanan Anda Telah Dikirim (' + o.kodePelunasan + ')', emailPelangganKirim(baris(o)));

/* ---------- Isi email: sama dengan Apps Script pesanan. Kalau salah satunya diubah, ubah juga yang lain ---------- */
const CFG = { NAMA_TOKO: 'GLORIAM', SITUS: 'https://gloriam.id' };
const WARNA = { tinta: '#111111', abu: '#6b7280', garis: '#e5e7eb', latar: '#f3f4f6', amber: '#b45309', biru: '#1d4ed8', hijau: '#047857' };
const FONT = 'Arial,Helvetica,sans-serif';
const TABEL = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
const FOOTER_PELANGGAN = 'Email ini dikirim otomatis karena Anda melakukan pemesanan di ' + CFG.NAMA_TOKO + '.\nUntuk pertanyaan, balas email ini dengan mencantumkan ID Order.\n' + CFG.SITUS;
function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
function rp(n) { return 'Rp' + String(Math.round(num(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function h(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function hBr(t) { return h(t).replace(/\r?\n/g, '<br>'); }
function ringkasProduk(d) {
  if (Array.isArray(d.produk)) {
    return {
      nama: d.produk.map(function (i) { return i.nama + (i.tambahan ? ' + ' + i.tambahan : ''); }).join('\n'),
      warna: d.produk.map(function (i) { return i.warna || '-'; }).join('\n'),
      size: d.produk.map(function (i) { return i.size || '-'; }).join('\n')
    };
  }
  return { nama: (d.produk || '') + (d.tambahan ? ' + ' + d.tambahan : ''), warna: d.warna || '', size: d.size || '' };
}
function daftarProduk(r) {
  var n = r.produk.split('\n'), w = r.warna.split('\n'), s = r.size.split('\n'), out = [];
  for (var i = 0; i < n.length; i++) {
    if (!n[i]) continue;
    var rinci = [w[i], s[i]].filter(function (x) { return x && x !== '-'; }).join(' | ');
    out.push('- ' + n[i] + (rinci ? ' (' + rinci + ')' : ''));
  }
  return out.join('\n');
}
function rincianBiaya(r) {
  var t = 'Harga Produk : ' + rp(r.kaos) + '\nOngkos Kirim : ' + rp(r.ongkir) + '\n';
  if (r.voucher) t += 'Voucher      : ' + r.voucher + (r.vdesk ? ' (' + r.vdesk + ')' : '') + '\n';
  return t + 'Total Pesanan : ' + rp(r.total) + '\n';
}
function ttd() { return '\n\nHormat kami,\n' + CFG.NAMA_TOKO + '\n' + CFG.SITUS; }
function barisBayar(r, info) {
  var met = info.metode ? ' (' + info.metode + ')' : '', b = [];
  if (info.fase === 'baru') {
    if (info.payMode === 'dp') b.push(['Pilihan Bayar', 'DP (uang muka)'], ['Nominal DP', rp(info.payAmount)], ['Sisa Pelunasan', rp(r.total - info.payAmount)]);
    else b.push(['Pilihan Bayar', 'Lunas']);
  } else if (info.pelunasan) {
    b.push(['DP Sebelumnya', rp(r.total - info.dibayar)], ['Nominal Pelunasan', rp(info.dibayar) + met], ['Status', 'LUNAS']);
  } else if (info.label === 'DP') {
    b.push(['Nominal DP Diterima', rp(info.dibayar) + met], ['Sisa Pelunasan', rp(info.sisa)], ['Status', 'DP']);
  } else {
    b.push(['Jumlah Dibayar', rp(info.dibayar) + met], ['Status', 'LUNAS']);
  }
  return b;
}
function blokBayar(r, info) {
  return barisBayar(r, info).map(function (x) { return (x[0] + '                    ').slice(0, 20) + ': ' + x[1]; }).join('\n') + '\n';
}
function teksPelangganBaru(r, info) {
  var dp = info.payMode === 'dp';
  return 'Yth. ' + r.nama + ',\n\nTerima kasih telah berbelanja di ' + CFG.NAMA_TOKO + '. Pesanan Anda telah kami terima dan saat ini menunggu penyelesaian pembayaran' + (dp ? ' DP' : '') + '.\n\n' +
    'ID Order : ' + r.kode + '\nWaktu    : ' + r.waktu + '\nStatus   : Menunggu Pembayaran' + (dp ? ' DP' : '') + '\n\nPRODUK:\n' + daftarProduk(r) + '\n\n' + rincianBiaya(r) + '\n' + blokBayar(r, info) +
    (dp ? '\nSisa pelunasan dapat diselesaikan kemudian melalui menu Pelunasan pada ' + CFG.SITUS + ' setelah DP diterima.\n' : '') +
    '\nMohon selesaikan pembayaran melalui tautan berikut:\n' + urlBayar(r.kode, 'F') + '\n\nPesanan akan dibatalkan secara otomatis apabila pembayaran tidak diselesaikan dalam batas waktu yang berlaku.\n\n' +
    'Status pesanan dapat dipantau pada ' + CFG.SITUS + '/pantau dengan memasukkan ID Order di atas.' + ttd();
}
function teksPelangganBayar(r, info) {
  var sapa = 'Yth. ' + r.nama + ',\n\n';
  var judul = info.pelunasan ? 'Pelunasan pesanan Anda telah kami terima. Terima kasih.' : info.label === 'DP' ? 'Pembayaran DP pesanan Anda telah kami terima. Terima kasih.' : 'Pembayaran Anda telah kami terima. Terima kasih.';
  var t = sapa + judul + '\n\nID Order : ' + r.kode + '\nAtas Nama : ' + r.nama + '\n\nPRODUK:\n' + daftarProduk(r) + '\n\n' + rincianBiaya(r) + '\n' + blokBayar(r, info);
  if (info.label === 'DP' && !info.pelunasan) t += '\nSisa pembayaran dapat diselesaikan melalui menu Pelunasan pada ' + CFG.SITUS + ' dengan kode pelunasan Anda, atau langsung lewat tautan berikut:\n' + urlBayar(r.kode, 'P') + '\n';
  return t + '\nPesanan Anda akan segera kami proses. Informasi pengiriman beserta nomor resi akan kami kirimkan melalui email ini.\nStatus pesanan dapat dipantau pada ' + CFG.SITUS + '/pantau.' + ttd();
}
function teksPelangganKirim(r) {
  return 'Yth. ' + r.nama + ',\n\nPesanan Anda telah kami serahkan kepada pihak pengiriman.\n\n' +
    'ID Order  : ' + r.kode + '\nNomor Resi : ' + r.resi + '\n\nPRODUK:\n' + daftarProduk(r) + '\n\nAlamat Tujuan:\n' + r.alamat + '\n\n' +
    'Nomor resi dapat dilacak melalui ' + CFG.SITUS + '/resi. Mohon pastikan paket diperiksa saat diterima. Apabila terdapat kendala, silakan hubungi kami dengan menyebutkan ID Order.' + ttd();
}
function hBagian(judul, isi) {
  return '<tr><td style="padding:0 24px 22px"><div style="font:bold 12px ' + FONT + ';letter-spacing:1px;text-transform:uppercase;color:' + WARNA.abu + ';padding-bottom:8px;border-bottom:2px solid ' + WARNA.tinta + '">' + h(judul) + '</div>' + isi + '</td></tr>';
}
function hKV(pasang) {
  return '<table ' + TABEL + '>' + pasang.map(function (x) {
    return '<tr><td width="38%" valign="top" style="padding:9px 12px 9px 0;border-bottom:1px solid ' + WARNA.garis + ';font:13px/1.5 ' + FONT + ';color:' + WARNA.abu + '">' + h(x[0]) +
      '</td><td valign="top" style="padding:9px 0;border-bottom:1px solid ' + WARNA.garis + ';font:bold 13px/1.5 ' + FONT + ';color:' + WARNA.tinta + '">' + hBr(x[1] === '' || x[1] == null ? '-' : x[1]) + '</td></tr>';
  }).join('') + '</table>';
}
function hProduk(r) {
  var n = r.produk.split('\n'), w = r.warna.split('\n'), s = r.size.split('\n');
  var th = function (t, rata) { return '<td align="' + rata + '" style="padding:8px 8px;background:' + WARNA.latar + ';font:bold 12px ' + FONT + ';color:' + WARNA.abu + ';border-bottom:1px solid ' + WARNA.garis + '">' + t + '</td>'; };
  var td = function (t, rata, tebal) { return '<td align="' + rata + '" valign="top" style="padding:10px 8px;border-bottom:1px solid ' + WARNA.garis + ';font:' + (tebal ? 'bold ' : '') + '13px/1.5 ' + FONT + ';color:' + WARNA.tinta + '">' + h(t) + '</td>'; };
  var baris = '';
  for (var i = 0; i < n.length; i++) { if (!n[i]) continue; baris += '<tr>' + td(n[i], 'left', true) + td(w[i] && w[i] !== '-' ? w[i] : '-', 'left') + td(s[i] && s[i] !== '-' ? s[i] : '-', 'center') + '</tr>'; }
  return '<table ' + TABEL + ' style="margin-top:8px"><tr>' + th('Produk', 'left') + th('Warna', 'left') + th('Ukuran', 'center') + '</tr>' + baris + '</table>';
}
function hBiaya(r) {
  var sel = function (a, b, total) {
    var gaya = total ? 'padding:12px 0 0;border-top:2px solid ' + WARNA.tinta + ';font:bold 15px ' + FONT : 'padding:7px 0;font:13px ' + FONT;
    return '<tr><td style="' + gaya + ';color:' + (total ? WARNA.tinta : WARNA.abu) + '">' + h(a) + '</td><td align="right" style="' + gaya + ';color:' + WARNA.tinta + '">' + h(b) + '</td></tr>';
  };
  var t = '<table ' + TABEL + ' style="margin-top:6px">' + sel('Harga Produk', rp(r.kaos)) + sel('Ongkos Kirim', rp(r.ongkir));
  if (r.voucher) t += sel('Voucher', r.voucher + (r.vdesk ? ' (' + r.vdesk + ')' : ''));
  return t + sel('Total Pesanan', rp(r.total), true) + '</table>';
}
function urlBayar(kode, tahap) { return CFG.SITUS + '/?pindah=' + encodeURIComponent(JSON.stringify({ b: [kode, tahap] })); }   // dibaca "pindahan" di script.js toko
function hTombol(teks, url, warna) {
  warna = warna || WARNA.tinta;
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:6px"><tr><td bgcolor="' + warna + '" style="background:' + warna + ';padding:11px 22px"><a href="' + h(url) + '" style="font:bold 13px ' + FONT + ';color:#ffffff;text-decoration:none;letter-spacing:.5px">' + h(teks) + '</a></td></tr></table>';
}
function hLayout(o) {
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background:' + WARNA.latar + '"><table ' + TABEL + ' bgcolor="' + WARNA.latar + '" style="background:' + WARNA.latar + '"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border:1px solid ' + WARNA.garis + '">' +
    '<tr><td bgcolor="' + WARNA.tinta + '" style="background:' + WARNA.tinta + ';padding:18px 24px;font:bold 18px ' + FONT + ';letter-spacing:3px;color:#ffffff">' + h(CFG.NAMA_TOKO) + '</td></tr>' +
    '<tr><td style="padding:26px 24px 6px;font:bold 21px/1.3 ' + FONT + ';color:' + WARNA.tinta + '">' + h(o.judul) + '</td></tr>' +
    '<tr><td style="padding:6px 24px 14px"><span style="display:inline-block;padding:5px 12px;background:' + o.warna + ';font:bold 11px ' + FONT + ';letter-spacing:1px;color:#ffffff">' + h(o.label) + '</span></td></tr>' +
    '<tr><td style="padding:0 24px 20px;font:14px/1.6 ' + FONT + ';color:#374151">' + hBr(o.pengantar) + '</td></tr>' +
    o.bagian.join('') +
    '<tr><td style="padding:18px 24px;background:' + WARNA.latar + ';border-top:1px solid ' + WARNA.garis + ';font:12px/1.6 ' + FONT + ';color:' + WARNA.abu + '">' + hBr(o.footer) + '</td></tr>' +
    '</table></td></tr></table></body></html>';
}
function emailPelangganBaru(r, info) {
  var dp = info.payMode === 'dp';
  var o = { judul: 'Pesanan Anda Telah Kami Terima', label: 'MENUNGGU PEMBAYARAN' + (dp ? ' DP' : ''), warna: WARNA.amber, footer: FOOTER_PELANGGAN,
    pengantar: 'Yth. ' + r.nama + ',\n\nTerima kasih telah berbelanja di ' + CFG.NAMA_TOKO + '. Pesanan Anda telah kami terima dan saat ini menunggu penyelesaian pembayaran' + (dp ? ' DP' : '') + '. Mohon selesaikan pembayaran melalui tombol BAYAR SEKARANG di bawah. Pesanan dibatalkan otomatis apabila pembayaran tidak diselesaikan dalam batas waktu yang berlaku.' };
  o.bagian = [hBagian('Ringkasan Pesanan', hKV([['ID Order', r.kode], ['Waktu Order', r.waktu], ['Status', 'Menunggu Pembayaran' + (dp ? ' DP' : '')]])), hBagian('Pembayaran', hKV(barisBayar(r, info))), hBagian('Produk', hProduk(r)), hBagian('Rincian Biaya', hBiaya(r)),
    '<tr><td style="padding:0 24px 22px">' + (dp ? '<div style="font:13px/1.6 ' + FONT + ';color:#374151;padding-bottom:10px">Sisa pelunasan dapat diselesaikan kemudian melalui menu Pelunasan pada ' + h(CFG.SITUS) + ' setelah DP diterima.</div>' : '') + hTombol('BAYAR SEKARANG', urlBayar(r.kode, 'F'), WARNA.hijau) + hTombol('PANTAU PESANAN', CFG.SITUS + '/pantau') + '</td></tr>'];
  return { teks: teksPelangganBaru(r, info), html: hLayout(o) };
}
function emailPelangganBayar(r, info) {
  var dp = info.label === 'DP' && !info.pelunasan;
  var judul = info.pelunasan ? 'Pelunasan Anda Telah Kami Terima' : dp ? 'Pembayaran DP Anda Telah Kami Terima' : 'Pembayaran Anda Telah Kami Terima';
  var o = { judul: judul, label: info.pelunasan ? 'PELUNASAN DITERIMA' : dp ? 'DP DITERIMA' : 'LUNAS', warna: dp ? WARNA.biru : WARNA.hijau, footer: FOOTER_PELANGGAN,
    pengantar: 'Yth. ' + r.nama + ',\n\nTerima kasih. ' + (info.pelunasan ? 'Pelunasan pesanan Anda telah kami terima.' : dp ? 'Pembayaran DP pesanan Anda telah kami terima.' : 'Pembayaran Anda telah kami terima.') + ' Pesanan Anda akan segera kami proses. Informasi pengiriman beserta nomor resi akan kami kirimkan melalui email ini.' };
  o.bagian = [hBagian('Ringkasan Pesanan', hKV([['ID Order', r.kode], ['Atas Nama', r.nama], ['Status', info.pelunasan ? 'Lunas' : dp ? 'DP Diterima' : 'Lunas']])), hBagian('Pembayaran', hKV(barisBayar(r, info))), hBagian('Produk', hProduk(r)), hBagian('Rincian Biaya', hBiaya(r)),
    '<tr><td style="padding:0 24px 22px">' + (dp ? '<div style="font:13px/1.6 ' + FONT + ';color:#374151;padding-bottom:10px">Sisa pembayaran dapat diselesaikan melalui menu Pelunasan pada ' + h(CFG.SITUS) + ' dengan kode pelunasan Anda.</div>' + hTombol('LUNASI SEKARANG', urlBayar(r.kode, 'P'), WARNA.hijau) : '') + hTombol('PANTAU PESANAN', CFG.SITUS + '/pantau') + '</td></tr>'];
  return { teks: teksPelangganBayar(r, info), html: hLayout(o) };
}
function emailPelangganKirim(r) {
  var o = { judul: 'Pesanan Anda Telah Dikirim', label: 'DIKIRIM', warna: WARNA.tinta, footer: FOOTER_PELANGGAN,
    pengantar: 'Yth. ' + r.nama + ',\n\nPesanan Anda telah kami serahkan kepada pihak pengiriman. Mohon periksa paket saat diterima. Apabila terdapat kendala, hubungi kami dengan menyebutkan ID Order.' };
  o.bagian = [
    '<tr><td style="padding:0 24px 22px"><table ' + TABEL + ' style="border:2px solid ' + WARNA.tinta + '"><tr><td align="center" style="padding:16px 12px"><div style="font:bold 11px ' + FONT + ';letter-spacing:1px;color:' + WARNA.abu + '">NOMOR RESI</div><div style="font:bold 22px/1.4 \'Courier New\',Courier,monospace;color:' + WARNA.tinta + ';padding-top:4px">' + h(r.resi) + '</div></td></tr></table></td></tr>',
    hBagian('Ringkasan Pesanan', hKV([['ID Order', r.kode], ['Atas Nama', r.nama]])), hBagian('Produk', hProduk(r)), hBagian('Alamat Tujuan', hKV([['Penerima', r.nama], ['Alamat', r.alamat]])),
    '<tr><td style="padding:0 24px 22px">' + hTombol('LACAK RESI', CFG.SITUS + '/resi') + '</td></tr>'];
  return { teks: teksPelangganKirim(r), html: hLayout(o) };
}
