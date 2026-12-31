/* Email "pembayaran diterima" ke pembeli lewat Brevo, untuk FvcktheRules dan Gloriam.
   Rahasia: BREVO_KEY (kunci API Brevo). Domain pengirim harus sudah aktif di Brevo.
   Balas true hanya kalau Brevo menerimanya. Selain itu pemanggil tetap memakai Apps Script (Gmail). */
const PENGIRIM = 'pesanan@fucktherules.my.id';
const TOKO = {
  frls: { nama: 'FvcktheRules', situs: 'https://fucktherules.my.id', balas: 'fvcktherules3404@gmail.com' },
  gloriam: { nama: 'Gloriam', situs: 'https://gloriam.id', balas: 'gloriammakestand@gmail.com' }
};
const rp = n => 'Rp' + Number(n || 0).toLocaleString('id-ID');
const aman = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function kirimEmail(env, d) {
  if (!env.BREVO_KEY || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email || '')) return false;
  const t = TOKO[env.TOKO === 'gloriam' ? 'gloriam' : 'frls'], dp = Number(d.sisa) > 0;
  const isi = [['ID Pesanan', d.kodePelunasan], ['Produk', d.produkText], ['Warna', d.warna], ['Ukuran', d.size], ['Total', rp(d.totalAkhir)], ['Dibayar', rp(d.dibayar)], ['Sisa', dp && rp(d.sisa)]].filter(x => x[1]);
  const kabar = dp ? 'DP kamu sudah kami terima.' : 'pembayaran kamu sudah kami terima.', garis = 'padding:8px 0;border-bottom:1px solid #ddd';
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': env.BREVO_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        sender: { name: t.nama, email: PENGIRIM }, to: [{ email: d.email }], replyTo: { email: t.balas },
        subject: `${dp ? 'DP' : 'Pembayaran'} diterima ${d.kodePelunasan} | ${t.nama}`,
        textContent: `Hai ${d.nama},\n${kabar}\n\n${isi.map(x => x.join(': ')).join('\n')}\n\nLacak pesanan: ${t.situs}/pantau`,
        htmlContent: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111"><h2 style="background:#000;color:#fff;padding:18px;margin:0">${t.nama.toUpperCase()}</h2><p>Hai ${aman(d.nama)}, ${kabar}</p><table style="width:100%;border-collapse:collapse">${isi.map(x => `<tr><td style="${garis}">${x[0]}</td><td style="${garis};text-align:right"><b>${aman(x[1])}</b></td></tr>`).join('')}</table><p><a href="${t.situs}/pantau" style="display:inline-block;background:#000;color:#fff;padding:12px 20px;text-decoration:none">Lacak pesanan</a></p></div>`
      })
    });
    if (!r.ok) console.error('Brevo', r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.error('Brevo gagal:', e && e.message || e); return false; }
}
