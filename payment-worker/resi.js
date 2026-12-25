/* Lacak resi langsung di toko, tanpa membuka situs J&T.
     POST /resi -> {kode: ID pesanan}  balas {ada, resi, tahap, status, riwayat:[{teks, waktu, kota}], dicek}
   Browser hanya mengirim ID pesanan. Nomor resinya dibaca dari lacak/{kode}, jadi alamat ini tidak bisa dipakai orang lain
   untuk melacak resi sembarangan dan menghabiskan jatah. Hasil disimpan di resiSimpan/{kode} (tertutup untuk publik):
   30 menit selama paket berjalan, selamanya setelah diterima.
   Penyedia: api.co.id dulu (gratis, pasti mengenal resi yang dibuat lewat kirim.js), lalu RajaOngkir bila RAJAONGKIR_KEY dipasang.
   Bila keduanya tidak mengenal resinya, balasannya 503 dan toko menampilkan tautan J&T seperti dulu. */
const SUMBER_CO = 'https://use.api.co.id/courier/v1/orders/track/';
const SUMBER = 'https://rajaongkir.komerce.id/api/v1/track/waybill';
const SIMPAN = 30 * 60000, PER_IP = 40, JEDA_GALAT = 5 * 60000;
const ipResi = new Map();
let matiSampai = 0;

const teks = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
// Siapa pun yang tahu ID pesanan bisa membaca hasilnya, jadi nama penerima, nama kurir, dan nomor HP tidak ikut dikirim
export const samarkan = s => teks(s)
  .replace(/((?:diterima|received)\s+(?:oleh|by)|(?:kurir|sprinter|courier)(?:\s+(?:bernama|kami))?)\b\s*:?.*$/i, (_, a) => a.replace(/\s+(oleh|by)$/i, ''))
  .replace(/\+?\d[\d\s-]{7,}\d/g, '***').trim();

/* tahap: 0 diserahkan ke J&T, 1 dalam perjalanan, 2 diantar ke alamat, 3 diterima */
export function rapikan(d) {
  const s = (d && d.summary) || {}, status = teks(s.status || (d && d.delivery_status && d.delivery_status.status));
  const mentah = ((d && Array.isArray(d.manifest) && d.manifest) || [])
    .map(m => ({ asli: teks(m.manifest_description), waktu: teks(`${m.manifest_date || ''} ${String(m.manifest_time || '').slice(0, 5)}`), kota: teks(m.city_name) }))
    .filter(m => m.asli).sort((a, b) => b.waktu.localeCompare(a.waktu));
  const kini = mentah[0] ? mentah[0].asli : '', retur = /retur|return|dikembalikan/i.test(status + ' ' + kini);
  const terima = !retur && ((d && d.delivered === true) || /^(delivered|terkirim)$/i.test(status));
  const tahap = terima ? 3 : !retur && /alamat penerima|sedang diantar|akan diantar|out for delivery|with delivery courier/i.test(kini) ? 2 : mentah.length > 1 ? 1 : 0;
  return { tahap, retur, status, riwayat: mentah.slice(0, 40).map(m => ({ teks: samarkan(m.asli) || 'Status diperbarui', waktu: m.waktu, kota: m.kota })) };
}

// Jawaban api.co.id: {status, history:[{status, message, occurred_at}]}
export function rapikanCo(d) {
  const status = teks(d && d.status).toLowerCase(), jam = v => { const t = Date.parse(v); return t ? new Date(t + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : ''; };
  const riwayat = ((d && Array.isArray(d.history) && d.history) || []).map(h => ({ teks: samarkan(h.message) || 'Status diperbarui', waktu: jam(h.occurred_at), kota: '' }))
    .sort((a, b) => b.waktu.localeCompare(a.waktu)).slice(0, 40);
  const retur = /return|retur/.test(status), kini = riwayat[0] ? riwayat[0].teks : '';
  const tahap = retur ? 1 : /^(delivered|completed)$/.test(status) ? 3 : /alamat penerima|sedang diantar|akan diantar|out for delivery/i.test(kini) ? 2 : /^(shipping|problem)$/.test(status) ? 1 : 0;
  return { tahap, retur, status, riwayat };
}
async function tanyaCo(env, resi) {   // null = tidak dikenal atau gangguan, lanjut ke penyedia berikutnya
  try {
    const r = await fetch(SUMBER_CO + encodeURIComponent(resi), { headers: { 'x-api-co-id': env.APICOID_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.is_success !== false && d.data) return rapikanCo(d.data);
    if (r.status !== 404) console.error('lacak api.co.id', r.status);
  } catch (e) { console.error('lacak api.co.id', e && e.name); }
  return null;
}

async function tanya(env, resi, HttpError) {
  if (Date.now() < matiSampai) throw new HttpError(503, 'Layanan lacak resi sedang penuh.');
  let r, d;
  try {
    r = await fetch(`${SUMBER}?awb=${encodeURIComponent(resi)}&courier=jnt`, { method: 'POST', headers: { key: env.RAJAONGKIR_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    d = await r.json().catch(() => ({}));
  } catch (e) { console.error('lacak resi', e && e.name); throw new HttpError(502, 'Layanan lacak resi gangguan.'); }
  const kode = Number(d.meta && d.meta.code) || r.status, pesan = teks(d.meta && d.meta.message);
  if (r.ok && kode < 300 && d.data) return rapikan(d.data);
  // Resi baru sering belum terbaca sampai paket dipindai pertama kali
  if (kode === 404 || (kode === 400 && /not found|tidak ditemukan|invalid (awb|waybill)/i.test(pesan))) return { tahap: 0, retur: false, status: '', riwayat: [] };
  console.error('lacak resi', kode, pesan.slice(0, 200));
  if ([401, 402, 403, 429].includes(kode)) matiSampai = Date.now() + JEDA_GALAT;   // key salah, paket tidak mencakup, atau jatah habis
  throw new HttpError([402, 403, 429].includes(kode) ? 503 : 502, 'Layanan lacak resi gangguan.');
}

export async function lacakResi(env, kode, ip, { HttpError, getDocRaw, commit, wUpdate }) {
  if (!kode) throw new HttpError(400, 'Kode pesanan kosong.');
  if (!env.RAJAONGKIR_KEY && !env.APICOID_KEY) throw new HttpError(503, 'Layanan lacak resi belum dipasang.');
  const jam = Math.floor(Date.now() / 3600e3), n = ipResi.get(ip);
  if (n && n.jam === jam) { if (++n.n > PER_IP) throw new HttpError(429, 'Terlalu banyak permintaan, coba lagi nanti.'); }
  else { if (ipResi.size > 5000) ipResi.clear(); ipResi.set(ip, { jam, n: 1 }); }

  const l = await getDocRaw(env, 'lacak/' + kode);
  if (!l) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  const resi = teks(l.data.resi).toUpperCase();
  if (!resi) return { ada: false };
  if (!/^[A-Z0-9]{8,30}$/.test(resi)) throw new HttpError(422, 'Nomor resi tidak bisa dilacak otomatis.');

  const s = await getDocRaw(env, 'resiSimpan/' + kode), simpan = s && s.data.resi === resi ? s.data : null;
  const balas = (hasil, dicek) => ({ ada: true, resi, ...hasil, dicek });
  if (simpan && (simpan.hasil.tahap === 3 || Date.now() - simpan.dicek < SIMPAN)) return balas(simpan.hasil, simpan.dicek);
  let hasil;
  try {
    hasil = env.APICOID_KEY ? await tanyaCo(env, resi) : null;
    if (!hasil && !env.RAJAONGKIR_KEY) throw new HttpError(503, 'Resi ini belum bisa dilacak di sini.');
    if (!hasil) hasil = await tanya(env, resi, HttpError);
  }
  catch (e) { if (simpan) return balas(simpan.hasil, simpan.dicek); throw e; }   // lebih baik data terakhir daripada kosong
  const dicek = Date.now();
  if (simpan && !hasil.riwayat.length && simpan.hasil.riwayat.length) hasil = simpan.hasil;
  await commit(env, [wUpdate(env, 'resiSimpan/' + kode, { resi, dicek, hasil })]).catch(e => console.error('simpan resi', e.message));
  return balas(hasil, dicek);
}
