/* Pintu pembayaran untuk toko Wfactory (web.gloriam.id), supaya kunci Midtrans tetap hanya ada di Worker ini.
     POST /wfactory/snap   -> {kode, jumlah, barang, nama, email, selesai}  buat transaksi Snap, balas {url}
     POST /wfactory/ongkir -> {kode, asal, tujuan, gram}  tarif semua kurir dari api.co.id untuk pelanggan yang berlangganan cek ongkir
     POST /wfactory/status -> {kode}  status transaksi Wfactory. Pesanan toko baju tidak bisa dibaca dari sini
   Tiap permintaan ditandatangani server Wfactory (ECDSA P-256) lewat header X-Tanda: <waktu ms>.<tanda tangan base64>,
   atas teks `<waktu>.<alamat>.<isi>`. Kunci umumnya WFACTORY_KUNCI di wrangler.toml, kunci rahasianya di Cloudflare milik Wfactory. */
const KODE = /^WF-[0-9A-F]{10}$/, MAKS = 1000000, UMUR = 5 * 60000;
const dari64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), potong = (v, n) => String(v || '').trim().slice(0, n);

async function sah(env, alamat, isi, tanda) {
  const m = /^(\d{13})\.([A-Za-z0-9+/=]{80,120})$/.exec(tanda || '');
  if (!m || !env.WFACTORY_KUNCI || Math.abs(Date.now() - Number(m[1])) > UMUR) return false;
  const A = { name: 'ECDSA', namedCurve: 'P-256' }, kunci = await crypto.subtle.importKey('raw', dari64(env.WFACTORY_KUNCI), A, false, ['verify']);
  return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kunci, dari64(m[2]), new TextEncoder().encode(`${m[1]}.${alamat}.${isi}`)).catch(() => false);
}

export async function wfactory(env, alamat, req, { HttpError, snapBase, midAuth, midtransStatus, apiCoId }) {
  const isi = await req.text();
  if (isi.length > 4000 || !await sah(env, alamat, isi, req.headers.get('X-Tanda'))) throw new HttpError(403, 'Tanda tangan tidak valid.');
  const b = JSON.parse(isi);
  if (!KODE.test(b.kode)) throw new HttpError(400, 'Kode pesanan tidak valid.');

  if (alamat === '/wfactory/status') {
    const st = await midtransStatus(env, b.kode);
    return st ? { kode: b.kode, transaction_status: st.transaction_status, fraud_status: st.fraud_status, gross_amount: st.gross_amount, payment_type: st.payment_type } : { kode: b.kode };
  }
  // Memakai jatah api.co.id yang sama dengan toko baju, jadi hak dan batas bulanannya sudah diperiksa Wfactory
  if (alamat === '/wfactory/ongkir') {
    if (!env.APICOID_KEY) throw new HttpError(503, 'Layanan ongkir belum dipasang.');
    if (!/^\d{6}$/.test(b.asal) || !/^\d{6}$/.test(b.tujuan) || !(b.gram > 0 && b.gram <= 50000)) throw new HttpError(400, 'Permintaan ongkir tidak valid.');
    const d = await apiCoId(env, `/v2/rates?origin_district_code=${b.asal}&destination_district_code=${b.tujuan}&weight=${b.gram / 1000}`);
    return { rates: ((d && d.rates) || []).map(({ courier_code, courier_name, service_code, service_name, etd, normal_price, price }) => ({ courier_code, courier_name, service_code, service_name, etd, normal_price, price })) };
  }
  if (alamat !== '/wfactory/snap') throw new HttpError(404, 'Not found');

  if (!Number.isInteger(b.jumlah) || b.jumlah < 1000 || b.jumlah > MAKS) throw new HttpError(400, 'Jumlah tidak valid.');
  const situs = String(env.WFACTORY_SITUS || '').split(',').find(s => s && String(b.selesai || '').startsWith(s + '/')); if (!situs) throw new HttpError(400, 'Alamat selesai tidak valid.');
  const res = await fetch(`${snapBase(env)}/snap/v1/transactions`, {
    method: 'POST',
    // Kabar pembayarannya dikirim langsung ke Wfactory, bukan ke /notify toko baju
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: midAuth(env), 'X-Override-Notification': situs + '/api/notif' },
    body: JSON.stringify({
      transaction_details: { order_id: b.kode, gross_amount: b.jumlah },
      item_details: [{ id: 'wfactory', price: b.jumlah, quantity: 1, name: potong(b.barang, 50) || 'Wfactory' }],
      customer_details: { first_name: potong(b.nama, 60) || 'Pembeli', email: potong(b.email, 120) },
      expiry: { unit: 'hours', duration: 24 }, callbacks: { finish: b.selesai }
    })
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.redirect_url) { console.error('wfactory snap', res.status, JSON.stringify(d.error_messages || '').slice(0, 300)); throw new HttpError(502, 'Midtrans: ' + ((d.error_messages || []).join(', ') || res.status)); }
  return { url: d.redirect_url };
}
