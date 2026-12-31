/* Buat resi J&T dari panel admin (tab Pengiriman > API.CO.ID).
     POST /kirim/info   -> {mode, saldo, alamat}             mode 'uji' atau 'live'
     POST /kirim/alamat -> {nama, hp, alamat, pos}           simpan alamat pengirim (kecamatan = ASAL_ONGKIR)
     POST /kirim/tarif  -> {id, tujuan, gram, cara, alamatId} {quote, kurir, layanan, total, etd}
     POST /kirim/buat   -> {id, quote, kurir, layanan, jemput, paksa}  {resi, biaya, mode}. SALDO TERPOTONG di mode live
     POST /kirim/label  -> {id} PDF
     POST /kirim/batal  -> {id}
   Semua alamat wajib membawa token login Firebase milik admin. Data penerima dibaca dari pesanan di server, bukan dari browser.
   Setiap pesanan dikunci di kirimApi/{id} (tertutup untuk publik) sebelum api.co.id dipanggil, jadi klik dua kali
   atau dua admin sekaligus tidak memotong saldo dua kali. Mode uji memakai kunci dan catatan terpisah.
   KIRIM_MODE di wrangler.toml: 'uji' memakai APICOID_TEST_KEY, 'live' memakai APICOID_KEY. */
const API = 'https://use.api.co.id/courier';
const JWK = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const RAGU_MS = 2 * 60000;
const teks = (v, n = 500) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

// Ditulis "JNT Express" atau "J&T Express". J&T Cargo adalah layanan lain dan tidak boleh ikut.
export const cariJnt = rates => (rates || []).find(x => /^j\s*(&|n)\s*t\b/i.test(x.courier_name || '')
  && !/cargo/i.test([x.courier_name, x.courier_code, x.service_name, x.service_code].join(' '))
  && /\bEZ\b/i.test([x.service_code, x.service_name, x.service_type].join(' ')));

/* ---------- Login admin ---------- */
let kunciGoogle = { t: 0, keys: [] };
const dariB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export async function pastikanAdmin(env, req, HttpError) {
  const tolak = m => { throw new HttpError(401, m || 'Login admin tidak valid. Muat ulang lalu masuk lagi.'); };
  const b = (/^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(req.headers.get('Authorization') || '') || []).slice(1);
  if (b.length !== 3) tolak();
  let h, p;
  try { [h, p] = b.slice(0, 2).map(x => JSON.parse(new TextDecoder().decode(dariB64u(x)))); } catch { tolak(); }
  if (h.alg !== 'RS256') tolak();
  if (Date.now() - kunciGoogle.t > 3600e3 || !kunciGoogle.keys.some(k => k.kid === h.kid && Date.now() - kunciGoogle.t < 3600e3)) {
    const r = await fetch(JWK, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new HttpError(503, 'Pemeriksaan login sedang gangguan.');
    kunciGoogle = { t: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = kunciGoogle.keys.find(k => k.kid === h.kid);
  if (!jwk) tolak();
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, dariB64u(b[2]), new TextEncoder().encode(b[0] + '.' + b[1]))) tolak();
  const kini = Date.now() / 1000, pid = env.FIREBASE_PROJECT_ID;
  if (p.aud !== pid || p.iss !== 'https://securetoken.google.com/' + pid || !p.sub || !(p.exp > kini) || !(p.iat <= kini + 300)) tolak();
  if (!String(env.ADMIN_EMAIL || '').split(',').map(s => s.trim()).filter(Boolean).includes(p.email)) throw new HttpError(403, 'Akun ini bukan admin.');
  // Tombol ini memakai uang, jadi email harus terbukti milik pemiliknya
  if (p.email_verified !== true) throw new HttpError(403, 'Email admin belum terverifikasi. Keluar, lalu masuk lagi dengan tombol Google.');
}

/* ---------- api.co.id ---------- */
const live = env => env.KIRIM_MODE === 'live';

/* Hitungan jatah cek ongkir untuk halaman Pemakaian Kuota di admin. api.co.id tidak punya API pemakaian, jadi dihitung di sini:
   hanya /v2/rates yang berhasil dengan kunci asli yang memotong jatah, dan jatahnya penuh lagi tiap tanggal 1 (WIB). */
export const hitungTarif = { n: 0 };
export const hitungJatah = path => { if (path.startsWith('/v2/rates')) hitungTarif.n++; };
// Hitungan baru mulai 29 Des 2026 malam. Dashboard api.co.id saat itu menunjukkan 41 cek tarif, satu di antaranya sudah tercatat di sini.
export const AWAL_TARIF = { '2026-12': 40 };
const bulanWib = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
export async function simpanHitungan(env, { commit, wUpdate }) {
  const n = hitungTarif.n; if (!n) return;
  hitungTarif.n = 0;
  try { await commit(env, [wUpdate(env, 'kirimApi/_pakai_' + bulanWib(), { waktu: Date.now() }, { increment: { n } })]); }
  catch (e) { hitungTarif.n += n; console.error('hitungan ongkir', String(e && e.message).slice(0, 120)); }   // dicoba lagi di permintaan berikutnya
}
class GalatApi extends Error { constructor(status, m) { super(m); this.status = status; } }   // status 0 = tidak ada jawaban
async function panggil(env, method, path, body) {
  const key = live(env) ? env.APICOID_KEY : env.APICOID_TEST_KEY;
  let r;
  try {
    r = await fetch(API + path, {
      method, headers: { 'x-api-co-id': key, Accept: 'application/json, application/pdf', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000)
    });
    if (r.ok && /pdf/i.test(r.headers.get('Content-Type') || '')) return await r.arrayBuffer();
  } catch { throw new GalatApi(0, 'api.co.id tidak menjawab.'); }
  const d = await r.json().catch(() => null);
  if (r.ok && d && d.is_success !== false) { if (live(env)) hitungJatah(path); return d.data; }
  console.error('kirim', r.status, method, path.split('?')[0]);                 // tanpa isi: bisa memuat data penerima
  throw new GalatApi(r.ok && !d ? 0 : r.ok ? 422 : r.status, teks(d && d.message, 200) || 'api.co.id membalas ' + r.status);
}
const pesan = e => e.status === 402 ? 'Saldo api.co.id tidak cukup. Isi saldo dulu di dashboard.'
  : e.status === 401 ? 'Kunci api.co.id ditolak. Periksa kuncinya di GitHub Secrets.'
  : e.status === 429 ? 'Jatah cek ongkir api.co.id bulan ini habis.' : 'api.co.id: ' + e.message;

const hp = v => { const s = String(v || '').replace(/\D/g, ''); return s.startsWith('62') ? '0' + s.slice(2) : s && !s.startsWith('0') ? '0' + s : s; };
const barang = o => {
  const l = Array.isArray(o.produk) ? o.produk : [{ nama: o.produk || o.produkText }], n = new Map();
  l.forEach(p => { const k = teks(p && p.nama); if (k) n.set(k, (n.get(k) || 0) + (Math.floor(Number(p.qty || p.jumlah)) || 1)); });
  return teks([...n].map(([k, q]) => k + (q > 1 ? ' x' + q : '')).join(', ') || 'Kaos', 100);
};

export async function kirim(env, jalur, req, { HttpError, getDocRaw, commit, wUpdate }) {
  await pastikanAdmin(env, req, HttpError);
  const mode = live(env) ? 'live' : 'uji';
  if (jalur === '/kirim/pemakaian') {                                               // hanya membaca, tidak memotong jatah atau saldo
    const bulan = bulanWib(), [x, s] = await Promise.all([getDocRaw(env, 'kirimApi/_pakai_' + bulan), env.APICOID_KEY && live(env) ? panggil(env, 'GET', '/v1/balance').catch(() => null) : null]);
    const awal = AWAL_TARIF[bulan] || 0;
    return { bulan, n: awal + (x ? Number(x.data.n) || 0 : 0) + hitungTarif.n, awal, sejak: (x && x.createTime) || null, waktu: (x && Number(x.data.waktu)) || null, saldo: s ? Number(s.balance) || 0 : null };
  }
  if (!(live(env) ? env.APICOID_KEY : env.APICOID_TEST_KEY)) throw new HttpError(503, `Kunci api.co.id mode ${mode} belum dipasang di GitHub Secrets.`);
  const b = await req.json().catch(() => ({}));
  const api = async (...a) => { try { return await panggil(env, ...a); } catch (e) { throw new HttpError(e.status >= 400 && e.status < 500 ? 422 : 502, pesan(e)); } };

  const pilihan = 'kirimApi/_alamat_' + mode;                                       // alamat pengirim yang dipakai
  if (jalur === '/kirim/info') {
    const [s, a, p] = await Promise.all([api('GET', '/v1/balance'), api('GET', '/v1/addresses'), getDocRaw(env, pilihan)]);
    const x = (a || []).find(v => p && String(v.id) === p.data.alamatId) || (a || []).find(v => v.is_default) || (a || [])[0];
    return { mode, saldo: Number(s && s.balance) || 0, alamat: x ? { id: x.id, nama: x.contact_name, teks: x.address_line, hp: x.contact_phone || '', pos: x.postal_code || '' } : null };
  }
  if (jalur === '/kirim/alamat') {
    const kec = String(env.ASAL_ONGKIR), isi = { label: env.TOKO_NAMA || 'FvcktheRules', contact_name: teks(b.nama, 30), contact_phone: hp(b.hp), province_code: kec.slice(0, 2), city_code: kec.slice(0, 4), district_code: kec, address_line: teks(b.alamat), postal_code: teks(b.pos, 5), is_default: true };
    if (isi.contact_name.length < 3 || isi.contact_phone.length < 9 || isi.address_line.length < 10) throw new HttpError(400, 'Nama, nomor HP, dan alamat pengirim harus lengkap.');
    // api.co.id tidak punya "ubah alamat": alamat yang sama dipakai lagi, yang berbeda dibuat baru, lalu pilihannya dicatat di sini
    const cari = async () => (await api('GET', '/v1/addresses') || []).find(v => ['contact_name', 'contact_phone', 'district_code', 'address_line', 'postal_code'].every(k => String(v[k] || '') === isi[k]));
    let x = await cari();
    if (!x) { x = await api('POST', '/v1/addresses', isi); if (!x || !x.id) x = await cari(); }
    if (!x || !x.id) throw new HttpError(502, 'Alamat terkirim tetapi belum terbaca dari api.co.id. Muat ulang halaman ini sebentar lagi.');
    await commit(env, [wUpdate(env, pilihan, { alamatId: String(x.id), waktu: Date.now() })]);
    return { ok: true };
  }

  const id = String(b.id || '');
  if (!/^[\w-]{1,80}$/.test(id)) throw new HttpError(400, 'Pesanan tidak valid.');
  const jalan = 'kirimApi/' + (live(env) ? '' : 'uji_') + id;
  const [order, rec] = await Promise.all([getDocRaw(env, 'orders/' + id), getDocRaw(env, jalan)]);
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  const o = order.data, r = rec && rec.data;
  const tulis = (isi, opts) => commit(env, [wUpdate(env, jalan, { ...isi, waktu: Date.now() }, opts)]);
  const wajibJadi = () => { if (!r || r.status !== 'jadi') throw new HttpError(404, 'Pesanan ini belum punya resi dari api.co.id.'); };

  if (jalur === '/kirim/label') {
    wajibJadi();
    return await api('POST', `/v1/orders/${encodeURIComponent(r.orderId)}/label`, { format: 'thermal-10x15' });
  }
  if (jalur === '/kirim/batal') {
    wajibJadi();
    await api('POST', `/v1/orders/${encodeURIComponent(r.orderId)}/cancel`, {});
    await tulis({ status: 'batal' });
    return { ok: true, resi: r.resi, mode };
  }
  if (jalur !== '/kirim/tarif' && jalur !== '/kirim/buat') throw new HttpError(404, 'Not found');

  // Sudah pernah dibuat: kembalikan resi yang sama, tidak membuat baru
  if (r && r.status === 'jadi') {
    let resi = r.resi;
    if (!resi) { const d = await api('GET', '/v1/orders/' + encodeURIComponent(r.orderId)); resi = teks(d && d.resi, 60); if (resi) await tulis({ resi }); }
    return { ada: true, resi, biaya: r.biaya || 0, mode };
  }
  if (o.status !== 'lunas') throw new HttpError(409, o.status === 'dp' ? 'Pesanan ini masih DP. Tunggu pelunasan dulu.' : 'Pesanan ini belum lunas.');
  if (live(env) && o.resi) throw new HttpError(409, 'Pesanan ini sudah punya resi.');

  if (jalur === '/kirim/tarif') {
    const tujuan = String(b.tujuan || '').replace(/\./g, ''), gram = Math.round(Number(b.gram));
    if (!/^\d{6}$/.test(tujuan)) throw new HttpError(400, 'Kode kecamatan tidak valid.');
    if (!(gram >= 100 && gram <= 50000)) throw new HttpError(400, 'Berat harus 100 gram sampai 50 kg.');
    const q = new URLSearchParams({ sender_address_id: teks(b.alamatId, 60), destination_district_code: tujuan, weight: String(gram / 1000), sender_type: b.cara === 'antar' ? 'dropped' : 'picked up' });
    const d = await api('GET', '/v2/rates?' + q), x = cariJnt(d && d.rates);
    if (!x) throw new HttpError(404, 'J&T EZ tidak tersedia untuk tujuan dan cara kirim ini.');
    return { quote: d.quote_id, kurir: x.courier_code, layanan: x.service_code, total: Number(x.total_price) || Number(x.price) || 0, etd: teks(x.etd, 30) };
  }

  if (!b.quote || !b.kurir || !b.layanan) throw new HttpError(400, 'Cek ongkir dulu sebelum mengirim.');
  const tunda = r && (r.status === 'ragu' || r.status === 'proses');
  if (r && r.status === 'proses' && Date.now() - r.waktu < RAGU_MS) throw new HttpError(409, 'Resi pesanan ini sedang dibuat. Tunggu 2 menit.');
  if (tunda && b.paksa !== true) throw new HttpError(428, 'Percobaan sebelumnya tidak mendapat jawaban. Cek dulu di dashboard api.co.id apakah pesanan ini sudah terbuat.');
  const isi = {
    quote_id: teks(b.quote, 200), courier_code: teks(b.kurir, 60), service_code: teks(b.layanan, 60),
    recipient_name: teks(o.nama, 30), recipient_phone: hp(o.wa), recipient_address: teks(o.alamat),
    product_name: barang(o), product_price: Math.max(1, Math.round(Number(o.hargaKaos)) || 1), quantity: 1, insurance: false, note: teks(o.kodePelunasan || id, 60)
  };
  if (isi.recipient_name.length < 3 || isi.recipient_phone.length < 9 || isi.recipient_phone.length > 20 || isi.recipient_address.length < 10) throw new HttpError(422, 'Nama, nomor HP, atau alamat penerima belum lengkap.');
  if (teks(o.alamat, 5000).length > 500) throw new HttpError(422, 'Alamat penerima lebih dari 500 huruf. Kirim manual supaya tidak terpotong.');
  if (b.jemput) {
    const t = Date.parse(b.jemput);
    if (!(t > Date.now())) throw new HttpError(400, 'Waktu jemput sudah lewat.');
    isi.picked_up_time = new Date(t + 7 * 3600e3).toISOString().slice(0, 19) + '+07:00';
  }

  // Kunci dulu, baru membayar
  try { await tulis({ status: 'proses', orderId: '', resi: '', biaya: 0 }, rec ? { updateTime: rec.updateTime } : { mustNotExist: true }); }
  catch (e) {
    if ([400, 409].includes(e.status) || ['ABORTED', 'FAILED_PRECONDITION', 'ALREADY_EXISTS'].includes(e.fsStatus)) throw new HttpError(409, 'Resi pesanan ini sedang dibuat dari tempat lain.');
    throw e;
  }
  let d;
  try { d = await panggil(env, 'POST', '/v1/orders', isi); }
  catch (e) {
    const pasti = e.status >= 400 && e.status < 500;                               // ditolak: pasti tidak terbuat, boleh dicoba lagi
    await tulis({ status: pasti ? 'gagal' : 'ragu' }).catch(() => {});
    throw new HttpError(pasti ? 422 : 502, pasti ? pesan(e) : 'api.co.id tidak memberi jawaban jelas. Cek dashboard api.co.id sebelum mencoba lagi.');
  }
  const hasil = { orderId: String((d && d.id) || ''), resi: teks(d && d.resi, 60), biaya: Number(d && d.charged_amount) || 0 };
  await tulis({ status: 'jadi', ...hasil }).catch(e => console.error('catat kirim', e.message));   // resi tetap dibalas ke admin
  return { resi: hasil.resi, biaya: hasil.biaya, mode };
}
