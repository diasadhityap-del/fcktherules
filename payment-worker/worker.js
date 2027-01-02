/* ============================================================================
   Gloriam — API Pembayaran (Midtrans Snap) di Cloudflare Workers
   ----------------------------------------------------------------------------
   Endpoint:
     GET  /config   -> client key + mode (dipakai browser untuk memuat Snap.js)
     POST /snap     -> {kode, tahap:'F'|'P', halaman?}  buat transaksi Snap, balas token + redirectUrl
                       halaman:true = dibuka sebagai halaman penuh (browser Instagram), selesai bayar kembali ke toko
                       F = pembayaran awal (lunas / DP), P = pelunasan sisa DP
     POST /sync     -> {kode, tahap}  tanya status ke Midtrans lalu update order
     POST /voucher  -> {kode}  cek 1 kode voucher (daftar voucher tidak pernah dikirim ke browser)
     POST /voucher/pakai -> {kode: ID pesanan}  potong kuota voucher milik pesanan itu (sekali per pesanan)
     POST /ongkir   -> {kode: kode kecamatan Kemendagri, berat (gram)}  tarif J&T dari api.co.id. Tanpa data pembeli
     POST /resi     -> {kode: ID pesanan}  perjalanan paket J&T untuk Cek Resi dan Cek Pesanan, lihat resi.js
     POST /kirim/*  -> buat resi J&T dari panel admin, wajib login admin, lihat kirim.js
     POST /notify   -> webhook dari Midtrans (diverifikasi signature + dicek ulang ke API Midtrans)
     POST /wfactory/snap, /wfactory/status, /wfactory/ongkir -> pembayaran dan langganan ongkir toko Wfactory, lihat wfactory.js
   Terjadwal (cron di wrangler.toml):
     bersihkanPending -> order yang lewat batas bayar tanpa transaksi: ditolak + stok dikembalikan
     salinGloriam     -> isi database Gloriam lama disalin ke database toko ini, lihat salin.js

   Secret (dari GitHub Secrets, TIDAK ada di kode):
     MIDTRANS_SERVER_KEY, MIDTRANS_CLIENT_KEY, FIREBASE_SERVICE_ACCOUNT, APICOID_KEY, APICOID_TEST_KEY, RAJAONGKIR_KEY
   FvcktheRules dan Gloriam sudah digabung jadi satu toko: Gloriam. Kode pesanan lama dari keduanya tetap berlaku.
   ========================================================================== */

import { wfactory } from './wfactory.js';
import { emailBayar, emailInvoice, emailKirim } from './email.js';
import { lacakResi } from './resi.js';
import { salinGloriam } from './salin.js';
import { earlyDari, idStokEarly } from './early.js';
import { kirim, cariJnt, hitungTarif, hitungJatah, simpanHitungan } from './kirim.js';

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });

/* ---------- Midtrans ---------- */
const isProd = env => !String(env.MIDTRANS_SERVER_KEY || '').startsWith('SB-');   // key sandbox diawali "SB-"
const apiBase = env => isProd(env) ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
const snapBase = env => isProd(env) ? 'https://app.midtrans.com' : 'https://app.sandbox.midtrans.com';
const midAuth = env => 'Basic ' + btoa(env.MIDTRANS_SERVER_KEY + ':');

async function midtransStatus(env, orderId) {
  const r = await fetch(`${apiBase(env)}/v2/${encodeURIComponent(orderId)}/status`, { headers: { Authorization: midAuth(env), Accept: 'application/json' } });
  const d = await r.json().catch(() => ({}));
  if (String(d.status_code) === '404') return null;            // belum ada transaksi (token dibuat tapi belum dipilih metode)
  if (!d.transaction_status) throw new HttpError(502, 'Midtrans: ' + (d.status_message || r.status));
  return d;
}

async function sha512hex(s) {
  const b = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/* ---------- Firestore REST (service account, melewati security rules) ---------- */
const _tok = new Map();   // satu token per database
const b64u = buf => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (const c of b) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64uStr = s => b64u(new TextEncoder().encode(s));

async function googleToken(env) {
  const ada = _tok.get(env.FIREBASE_PROJECT_ID);
  if (ada && ada.exp > Date.now() + 60000) return ada.v;
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new HttpError(503, 'Pembayaran toko ini belum dipasang.');
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const head = b64uStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64uStr(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const pem = String(sa.private_key).replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + claim));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + b64u(sig) })
  });
  const d = await r.json();
  if (!r.ok) throw new Error('Auth Google gagal: ' + (d.error_description || d.error));
  _tok.set(env.FIREBASE_PROJECT_ID, { v: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 });
  return d.access_token;
}

const fsBase = env => `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const fsName = (env, path) => `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`;

function enc(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
}
function dec(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec);
  if ('mapValue' in v) return decFields(v.mapValue.fields || {});
  return null;
}
const decFields = f => Object.fromEntries(Object.entries(f).map(([k, x]) => [k, dec(x)]));
const toDoc = d => ({ id: d.name.split('/').pop(), updateTime: d.updateTime, createTime: d.createTime, data: decFields(d.fields || {}) });

async function fsFetch(env, method, url, body) {
  const res = await fetch(url, {
    method, headers: { Authorization: 'Bearer ' + await googleToken(env), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 404 && method === 'GET') return null;
  const text = await res.text();
  let data = {}; try { data = JSON.parse(text); } catch { /* biarkan */ }
  if (!res.ok) { const e = new Error('Firestore ' + res.status + ': ' + text.slice(0, 300)); e.status = res.status; e.fsStatus = data && data.error && data.error.status; throw e; }
  return data;
}
const getDocRaw = async (env, path) => { const d = await fsFetch(env, 'GET', `${fsBase(env)}/${path}`); return d ? toDoc(d) : null; };
async function listDocs(env, col) {
  const out = []; let tok = '';
  do {
    const d = await fsFetch(env, 'GET', `${fsBase(env)}/${col}?pageSize=300${tok ? '&pageToken=' + encodeURIComponent(tok) : ''}`);
    ((d && d.documents) || []).forEach(x => out.push(toDoc(x)));
    tok = (d && d.nextPageToken) || '';
  } while (tok);
  return out;
}
async function queryEq(env, col, field, val) {
  const r = await fsFetch(env, 'POST', `${fsBase(env)}:runQuery`, {
    structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: val } } }, limit: 1 }
  });
  const hit = (r || []).find(x => x.document);
  return hit ? toDoc(hit.document) : null;
}
// Bentuk 1 operasi tulis. opts: updateTime | mustExist | mustNotExist | append{field:val} | increment{field:n} | serverTime[field]
function wUpdate(env, path, fields, opts = {}) {
  const w = {
    update: { name: fsName(env, path), fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, enc(v)])) },
    updateMask: { fieldPaths: Object.keys(fields) }
  };
  if (opts.updateTime) w.currentDocument = { updateTime: opts.updateTime };
  else if (opts.mustExist) w.currentDocument = { exists: true };
  else if (opts.mustNotExist) w.currentDocument = { exists: false };
  const tr = [];
  Object.entries(opts.append || {}).forEach(([k, v]) => tr.push({ fieldPath: k, appendMissingElements: { values: [enc(v)] } }));
  Object.entries(opts.increment || {}).forEach(([k, n]) => tr.push({ fieldPath: k, increment: { integerValue: String(n) } }));
  (opts.serverTime || []).forEach(k => tr.push({ fieldPath: k, setToServerValue: 'REQUEST_TIME' }));
  if (tr.length) w.updateTransforms = tr;
  return w;
}
const commit = (env, writes) => fsFetch(env, 'POST', `${fsBase(env)}:commit`, { writes });

/* ---------- Aturan DP (sama persis dengan di browser) ---------- */
// Persen -> dibulatkan ke kelipatan Rp5.000 terdekat (tepat di tengah dibulatkan ke atas: 87.500 -> 90.000, 86.000 -> 85.000)
function hitungMinDP(total, s) {
  const val = Number(s && s.dpValue) || 0;
  if (s && s.dpMode === 'percent') return Math.max(5000, Math.floor((total * val / 100 + 2500) / 5000) * 5000);
  return Math.max(1, Math.round(val));
}
// Minimal DP per produk (rumus sama dengan minDPType di script.js). items: [{ harga, dpMode, dpValue }]
const dpMilikSendiri = i => !!(i && (i.dpMode === 'percent' || i.dpMode === 'nominal') && Number(i.dpValue) > 0);
function hitungMinDPItems(items, total, s) {
  const own = items.filter(dpMilikSendiri), def = items.filter(i => !dpMilikSendiri(i));
  if (!own.length) return hitungMinDP(total, s);
  let min = own.reduce((a, i) => a + hitungMinDP(i.harga, { dpMode: i.dpMode, dpValue: i.dpValue }), 0);
  if (def.length) min += hitungMinDP(def.reduce((a, i) => a + i.harga, 0), s);
  return min;
}
async function ambilSetting(env) {
  const d = await getDocRaw(env, 'settings/payment');
  return Object.assign({ dpMode: 'nominal', dpValue: 70000 }, d ? d.data : {});
}

/* ---------- Validasi harga (total order dibuat di browser, jadi dicek ulang di server) ---------- */
async function hargaResmi(env) {
  const out = {};
  for (const col of ['produk', 'aksesoris']) {
    (await listDocs(env, col)).forEach(({ data: p }) => {
      if (!p.nama) return;
      const add = {};
      (Array.isArray(p.tambahan) ? p.tambahan : []).forEach(a => { if (a && a.nama) add[String(a.nama)] = Number(a.harga) || 0; });
      out[p.nama] = { harga: Number(String(p.harga || '').replace(/\D/g, '')) || 0, add, dpAllowed: p.dpAllowed || 'yes', dpMode: p.dpMode || '', dpValue: Number(p.dpValue) || 0, aksesoris: col === 'aksesoris', early: earlyDari({ ...p, badge: 'pre', poClosed: false }), pernahEarly: !!p.early };
    });
  }
  return out;
}
// Harga early pre-order hanya untuk pesanan yang dibuat sebelum hitungan mundurnya habis (jam server, lebih 2 menit untuk jam HP dan jaringan).
// Pembayarannya masih boleh dibuka sampai 3 jam sesudahnya, sama dengan umur halaman bayar.
const earlyBerlaku = (e, dibuat, kini = Date.now()) => !!e && dibuat <= e.sampai + 2 * 60000 && kini <= e.sampai + 3 * 3600000;
// Stok early: pesanan harus sudah memotongnya (stokItems) sebanyak isinya. Pesanan yang dibuat sebelum angkanya diisi atau diubah admin tidak kena.
async function stokEarlyTerpotong(env, o, e, n, dibuat) {
  const id = idStokEarly(e), s = id && await getDocRaw(env, `stok/${id}`);
  if (!s || dibuat <= Date.parse(s.data.updatedAt)) return true;
  return (Array.isArray(o.stokItems) ? o.stokItems : []).some(i => i && i.id === id && Number(i.n) >= n);
}
async function validasiHarga(env, o, dibuat) {
  const kat = await hargaResmi(env);
  const items = Array.isArray(o.produk) ? o.produk : [{ nama: o.produk, tambahan: o.tambahan }];
  const dapatEarly = {};
  for (const nama of new Set(items.map(i => i.nama))) {
    const e = kat[nama] && kat[nama].early;
    dapatEarly[nama] = earlyBerlaku(e, dibuat) && await stokEarlyTerpotong(env, o, e, items.filter(i => i.nama === nama).length, dibuat);
  }
  let minKaos = 0, jumlahKaos = 0, dpOk = true, pernahEarly = false;
  const dpItems = [];
  for (const it of items) {
    const p = kat[it.nama];
    if (!p) throw new HttpError(400, `Produk "${it.nama}" sudah tidak tersedia. Silakan pesan ulang.`);
    const awalKaos = minKaos;
    minKaos += dapatEarly[it.nama] ? p.early.harga : p.harga;
    if (p.pernahEarly) pernahEarly = true;
    if (!p.aksesoris) jumlahKaos++;
    String(it.tambahan || '').split(',').map(s => s.trim()).filter(Boolean).forEach(n => { if (p.add[n] !== undefined) minKaos += p.add[n]; });
    if (p.dpAllowed === 'no') dpOk = false;
    dpItems.push({ harga: minKaos - awalKaos, dpMode: p.dpMode, dpValue: p.dpValue });
  }
  const kaos = Number(o.hargaKaos), ongkir = Number(o.ongkir), total = Math.round(Number(o.totalAkhir));
  if (![kaos, ongkir, total].every(Number.isFinite) || ongkir < 0 || total <= 0) throw new HttpError(400, 'Data harga pesanan tidak valid.');
  if (kaos < minKaos) throw new HttpError(400, pernahEarly ? 'Masa early pre-order sudah selesai atau stoknya habis. Silakan pesan ulang.' : 'Harga pesanan tidak sesuai dengan harga produk.');
  const diskon = kaos + ongkir - total;
  let maxDiskon = 0;
  if (o.voucherKode) {
    const v = await cariVoucher(env, o.voucherKode);
    if (v) {
      if (jumlahKaos < minQtyVoucher(v)) throw new HttpError(400, `Voucher ini berlaku untuk minimal ${minQtyVoucher(v)} pcs. Silakan pesan ulang.`);
      const n = Number(v.data.nilai) || 0, t = v.data.tipe;
      maxDiskon = t === 'nominal' ? Math.min(n, kaos + ongkir) : t === 'persen' ? Math.ceil(kaos * n / 100) + 1 : t === 'free_ongkir' ? ongkir : 0;
    }
  }
  if (diskon < -1 || diskon > maxDiskon) throw new HttpError(400, 'Diskon pesanan tidak valid.');
  return { total, dpOk, dpItems };
}

/* ---------- Voucher (koleksi "vouchers" tertutup untuk publik, hanya dibaca di sini & admin) ---------- */
const cariVoucher = (env, kode) => queryEq(env, 'vouchers', 'kode', String(kode || '').trim().toUpperCase());
const minQtyVoucher = v => Math.max(0, Math.floor(Number(v.data.minQty)) || 0);   // 0 = tanpa minimum

// Rem tebak-tebakan kode: hanya kode SALAH yang dihitung, per IP. Disimpan di memori Worker (bukan batas mutlak).
const TEBAK_MAKS = 20, TEBAK_MS = 10 * 60000, tebakan = new Map();
async function cekVoucher(env, kode, ip) {
  const now = Date.now(), t = tebakan.get(ip);
  if (t && t.sampai > now && t.n >= TEBAK_MAKS) throw new HttpError(429, 'Terlalu banyak percobaan kode. Coba lagi 10 menit lagi.');
  kode = String(kode || '').trim();
  const v = kode && kode.length <= 40 ? await cariVoucher(env, kode) : null;
  if (!v) {
    if (tebakan.size > 5000) tebakan.clear();
    tebakan.set(ip, t && t.sampai > now ? { n: t.n + 1, sampai: t.sampai } : { n: 1, sampai: now + TEBAK_MS });
    return null;
  }
  // kuota asli tidak dibuka: cukup 1 (masih ada) atau 0 (habis)
  return { kode: v.data.kode, tipe: v.data.tipe, nilai: Number(v.data.nilai) || 0, kuota: Number(v.data.kuota) > 0 ? 1 : 0, minQty: minQtyVoucher(v) };
}

// Potong kuota tepat 1x per pesanan (ditandai voucherDipotong). Kuota dan tanda ditulis bersamaan, jadi aman walau dipanggil berbarengan.
async function potongKuotaVoucher(env, kodePesanan) {
  for (let i = 0; i < 4; i++) {
    const oDoc = await queryEq(env, 'orders', 'kodePelunasan', kodePesanan);
    if (!oDoc) throw new HttpError(404, 'Pesanan tidak ditemukan.');
    const o = oDoc.data;
    if (!o.voucherKode || o.voucherDipotong || o.status !== 'pending') return;
    const v = await cariVoucher(env, o.voucherKode);
    if (!v) return;                                                          // kode tidak ada: diskonnya ditolak validasiHarga
    const kuota = Number(v.data.kuota) || 0;
    if (kuota <= 0) throw new HttpError(409, 'Kuota voucher ini sudah habis. Silakan pesan ulang tanpa voucher.');
    try {
      await commit(env, [
        wUpdate(env, `vouchers/${v.id}`, { kuota: kuota - 1 }, { updateTime: v.updateTime }),
        wUpdate(env, `orders/${oDoc.id}`, { voucherDipotong: true }, { updateTime: oDoc.updateTime })
      ]);
      return;
    } catch (e) {
      if (e.status === 409 || e.fsStatus === 'ABORTED' || e.fsStatus === 'FAILED_PRECONDITION') continue;   // berubah di tengah jalan -> baca ulang
      throw e;
    }
  }
  throw new HttpError(503, 'Voucher sedang diproses, coba lagi.');
}

/* ---------- Notifikasi ke Google Apps Script (spreadsheet + email) ---------- */
// Dipanggil hanya saat status order benar-benar berpindah (pending -> dp/lunas, dp -> lunas), jadi tidak terkirim ganda.
// Kegagalan di sini tidak boleh menggagalkan pencatatan pembayaran.
async function kirimGAS(env, payload) {
  if (!env.GAS_URL || !env.GAS_SECRET) { console.warn('GAS_URL / GAS_SECRET belum diatur: spreadsheet dan email dilewati'); return; }
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(env.GAS_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...payload, event: 'bayar', secret: env.GAS_SECRET }), signal: ctrl.signal });
    const tx = await r.text();
    if (!/^OK/.test(tx)) console.error('Apps Script:', tx.slice(0, 200));
  } catch (e) { console.error('Apps Script gagal:', e && e.message || e); }
  finally { clearTimeout(t); }
}

/* ---------- Helper data ---------- */
const bersihKode = k => String(k || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
const maskNama = n => { const w = String(n || '').trim().split(/\s+/)[0] || ''; return w.length > 2 ? w.slice(0, 2) + '*'.repeat(Math.min(w.length - 2, 4)) : w; };
const produkText = o => o.produkText || (Array.isArray(o.produk) ? o.produk.map(p => p.nama).join(', ') : (o.produk || ''));
function randId(n) {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return Array.from(a, x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
}

/* ---------- POST /invoice ---------- */
// Tepat 1x per pesanan. ok:false = email tidak terkirim, toko meneruskan alamatnya ke Apps Script (Gmail).
async function kirimInvoice(env, kode) {
  if (!env.RESEND_KEY) return { ok: false };
  return kirimSekali(env, kode, o => o.status === 'pending' && 'invoiceDikirim', true, emailInvoice);
}

/* ---------- POST /dikirim ---------- */
// Tepat 1x per nomor resi, dipanggil admin setelah resi disimpan. Resi dan alamat email dibaca dari pesanan, bukan dari pemanggil.
async function kirimResi(env, kode) {
  if (!env.RESEND_KEY) return { ok: false };
  return kirimSekali(env, kode, o => o.resi && ['dp', 'lunas'].includes(o.status) && 'resiDikirim', o => o.resi, emailKirim);
}
async function kirimSekali(env, kode, tanda, nilai, email) {
  for (let i = 0; i < 4; i++) {
    const oDoc = await queryEq(env, 'orders', 'kodePelunasan', kode);
    if (!oDoc) throw new HttpError(404, 'Pesanan tidak ditemukan.');
    const o = oDoc.data, k = tanda(o), v = typeof nilai === 'function' ? nilai(o) : nilai;
    if (k && o[k] === v) return { ok: true };
    if (!k || !o.email) return { ok: false };
    try { await commit(env, [wUpdate(env, `orders/${oDoc.id}`, { [k]: v }, { updateTime: oDoc.updateTime })]); }   // ditandai dulu supaya tidak dobel
    catch (e) { if (e.status === 409 || e.fsStatus === 'ABORTED' || e.fsStatus === 'FAILED_PRECONDITION') continue; throw e; }   // /snap menulis pesanan yang sama bersamaan
    return { ok: await email(env, o) };
  }
  return { ok: false };
}

/* ---------- POST /snap ---------- */
async function buatSnap(env, kode, tahap, pulang) {
  const oDoc = await queryEq(env, 'orders', 'kodePelunasan', kode);
  if (!oDoc) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  const o = oDoc.data;
  let amount, mode, label;

  if (tahap === 'F') {
    if (o.status !== 'pending') throw new HttpError(409, 'Pesanan ini sudah dibayar atau sudah tidak aktif.');
    if (o.buktiURL) throw new HttpError(409, 'Pesanan ini memakai pembayaran manual (bukti transfer). Hubungi admin.');
    const { total, dpOk, dpItems } = await validasiHarga(env, o, Date.parse(oDoc.createTime));
    mode = o.payMode === 'dp' ? 'dp' : 'lunas';
    if (mode === 'dp') {
      const min = hitungMinDPItems(dpItems, total, await ambilSetting(env));
      amount = Math.round(Number(o.payAmount));
      if (!dpOk || !(min < total)) throw new HttpError(400, 'Pesanan ini tidak bisa DP. Pilih lunas.');
      if (!Number.isInteger(amount) || amount < min || amount >= total) throw new HttpError(400, `Nominal DP minimal Rp${min.toLocaleString('id-ID')} dan kurang dari total.`);
      label = 'DP ' + kode;
    } else { amount = total; label = 'Lunas ' + kode; }
    await potongKuotaVoucher(env, kode);
  } else {
    if (o.status !== 'dp') throw new HttpError(409, 'Pesanan ini tidak punya sisa pelunasan.');
    amount = Math.round(Number(o.sisaBayar));
    if (!(amount > 0)) throw new HttpError(409, 'Sisa pelunasan tidak valid.');
    mode = 'pelunasan'; label = 'Pelunasan ' + kode;
  }

  // Pakai ulang token yang masih berlaku (mencegah dua transaksi hidup untuk satu tagihan)
  const key = 'snap_' + tahap, prev = o[key];
  if (prev && prev.token && prev.amount === amount && Date.parse(prev.expireAt) > Date.now() + 120000) {
    return { token: prev.token, orderId: prev.orderId, amount, mode, redirectUrl: prev.redirectUrl || '' };
  }

  const menit = Number(env.PAYMENT_EXPIRY_MINUTES) || 180;
  const orderId = `${kode}_${tahap}${randId(5)}`;
  const body = {
    transaction_details: { order_id: orderId, gross_amount: amount },
    item_details: [{ id: kode, price: amount, quantity: 1, name: ('Gloriam ' + label).slice(0, 50) }],
    customer_details: { first_name: String(o.nama || 'Customer').slice(0, 60), phone: String(o.wa || '').slice(0, 20), ...(o.email ? { email: o.email } : {}) },
    expiry: { unit: 'minutes', duration: menit },
    custom_field1: kode, custom_field2: tahap,
    ...(pulang ? { callbacks: { finish: pulang } } : {})   // mode halaman penuh: pembeli dipulangkan ke toko setelah bayar
  };
  const res = await fetch(`${snapBase(env)}/snap/v1/transactions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: midAuth(env) }, body: JSON.stringify(body)
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.token) throw new HttpError(502, 'Midtrans: ' + ((d.error_messages || []).join(', ') || res.status));

  await commit(env, [wUpdate(env, `orders/${oDoc.id}`, { [key]: { orderId, token: d.token, redirectUrl: d.redirect_url || '', amount, mode, expireAt: new Date(Date.now() + menit * 60000).toISOString() } })]);
  return { token: d.token, orderId, amount, mode, redirectUrl: d.redirect_url || '' };
}

/* ---------- Proses hasil transaksi -> update order (idempotent, aman dipanggil berulang) ---------- */
async function prosesTransaksi(env, midOrderId, st, ctx) {
  const m = /^(.+)_([FP])([A-Za-z0-9]+)$/.exec(midOrderId);
  if (!m) return { abaikan: true };
  const kode = m[1], tahap = m[2];
  const ts = st.transaction_status, fraud = st.fraud_status;
  const dibayar = ts === 'settlement' || (ts === 'capture' && (!fraud || fraud === 'accept'));
  const gagal = ['deny', 'cancel', 'expire', 'failure'].includes(ts);
  const amt = Math.round(Number(st.gross_amount) || 0);
  const logE = { id: midOrderId, ts, amt, type: st.payment_type || '' };

  for (let i = 0; i < 4; i++) {
    const oDoc = await queryEq(env, 'orders', 'kodePelunasan', kode);
    if (!oDoc) return { abaikan: true };
    const o = oDoc.data, snap = o['snap_' + tahap] || {};
    const iso = new Date().toISOString();
    const total = Math.round(Number(o.totalAkhir || o.hargaKaos || 0));
    const lacak = await getDocRaw(env, `lacak/${kode}`);
    const writes = []; let status = o.status, tulisTimeline = false, notif = null;
    const orderOpts = extra => ({ updateTime: oDoc.updateTime, append: { payLog: logE }, ...extra });

    if (dibayar) {
      if (snap.amount !== amt) {
        writes.push(wUpdate(env, `orders/${oDoc.id}`, { payAnomali: 'jumlah_tidak_cocok' }, orderOpts()));
      } else if (tahap === 'F' && (o.status === 'pending' || o.status === 'rejected')) {
        const mode = snap.mode === 'dp' ? 'dp' : 'lunas';
        const upd = mode === 'dp' ? { status: 'dp', dpNominal: amt, sisaBayar: total - amt } : { status: 'lunas', sisaBayar: 0 };
        Object.assign(upd, { paidAt: iso, payVia: 'midtrans', payMethod: st.payment_type || '' });
        if (o.status === 'rejected' && o.stokDikembalikan && Array.isArray(o.stokItems)) {   // sempat ditolak lalu ternyata dibayar: potong stok lagi
          for (const it of o.stokItems) {
            const s = await getDocRaw(env, `stok/${it.id}`);
            if (s) writes.push(wUpdate(env, `stok/${it.id}`, { qty: Math.max(0, (Number(s.data.qty) || 0) - it.n) }, { mustExist: true }));
          }
          upd.stokDikembalikan = false;
        }
        writes.push(wUpdate(env, `orders/${oDoc.id}`, upd, orderOpts()));
        if (mode === 'dp') writes.push(wUpdate(env, `pelunasan/${kode}`, { kode, orderId: oDoc.id, orderNo: o.orderNo || '', nama: maskNama(o.nama), produk: produkText(o), totalAkhir: total, dpNominal: amt, sisa: total - amt, status: 'dp', createdAt: iso }));
        if (lacak) writes.push(wUpdate(env, `lacak/${kode}`, mode === 'dp' ? { pay: 'dp', payAt: iso, sisa: total - amt, dpNominal: amt } : { pay: 'lunas', payAt: iso, sisa: 0, dpNominal: null }));
        status = upd.status;
        notif = { tahap: 'F', status: upd.status, dibayar: amt, sisa: upd.status === 'dp' ? total - amt : 0 };
      } else if (tahap === 'P' && o.status === 'dp') {
        writes.push(wUpdate(env, `orders/${oDoc.id}`, { status: 'lunas', sisaBayar: 0, paidLunasAt: iso, payMethodLunas: st.payment_type || '' }, orderOpts()));
        if (await getDocRaw(env, `pelunasan/${kode}`)) writes.push(wUpdate(env, `pelunasan/${kode}`, { status: 'lunas', paidAt: iso }, { mustExist: true }));
        if (lacak) writes.push(wUpdate(env, `lacak/${kode}`, { pay: 'lunas', payAt: iso, sisa: 0 }));
        tulisTimeline = !!o.isPO;
        status = 'lunas';
        notif = { tahap: 'P', status: 'lunas', dibayar: amt, sisa: 0 };
      } else {
        // Sudah tercatat / dobel bayar: hanya dicatat di payLog supaya admin bisa cek & refund manual bila perlu
        writes.push(wUpdate(env, `orders/${oDoc.id}`, { payAnomali: 'bayar_dobel_atau_telat' }, orderOpts()));
      }
    } else if (gagal && tahap === 'F' && o.status === 'pending' && snap.orderId === midOrderId) {
      const upd = { status: 'rejected', rejectReason: 'midtrans_' + ts };
      if (Array.isArray(o.stokItems) && o.stokItems.length && !o.stokDikembalikan) {
        for (const it of o.stokItems) if (await getDocRaw(env, `stok/${it.id}`)) writes.push(wUpdate(env, `stok/${it.id}`, {}, { mustExist: true, increment: { qty: it.n } }));
        upd.stokDikembalikan = true;
      }
      writes.push(wUpdate(env, `orders/${oDoc.id}`, upd, orderOpts()));
      if (lacak) writes.push(wUpdate(env, `lacak/${kode}`, { pay: 'ditolak', payAt: null, sisa: 0, dpNominal: null }));
      status = 'rejected';
    } else if (['refund', 'partial_refund', 'chargeback'].includes(ts)) {
      writes.push(wUpdate(env, `orders/${oDoc.id}`, { payAnomali: ts }, orderOpts()));
    }

    if (!writes.length) return { status, trx: ts };
    try { await commit(env, writes); }
    catch (e) {
      if (e.status === 409 || e.fsStatus === 'ABORTED' || e.fsStatus === 'FAILED_PRECONDITION') continue;   // order berubah di tengah jalan -> baca ulang
      throw e;
    }
    if (notif) {
      const data = {
        kodePelunasan: kode, tahap: notif.tahap, status: notif.status, dibayar: notif.dibayar, sisa: notif.sisa, metode: st.payment_type || '',
        produkText: produkText(o), orderNo: o.orderNo || '', sumber: o.sumber || '', nama: o.nama || '', wa: o.wa || '', email: o.email || '', alamat: o.alamat || '',
        produk: o.produk, tambahan: o.tambahan || '', warna: o.warna || '', size: o.size || '',
        hargaKaos: Number(o.hargaKaos) || 0, ongkir: Number(o.ongkir) || 0, voucherKode: o.voucherKode || '', voucherDeskripsi: o.voucherDeskripsi || '', totalAkhir: total
      };
      // Sudah terkirim lewat Resend: Apps Script hanya mencatat, supaya pembeli tidak mendapat dua email
      const p = emailBayar(env, data).then(ok => kirimGAS(env, ok ? { ...data, email: '', emailPembeli: data.email } : data));
      if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
    }
    if (tulisTimeline) {
      try {   // id dokumen tetap + mustNotExist => timeline "Pelunasan" hanya terbuat sekali
        await commit(env, [wUpdate(env, `lacak/${kode}/timeline/pelunasan`, { kode, orderId: oDoc.id, text: 'Pelunasan', type: 'automatic', kind: 'pelunasan' }, { mustNotExist: true, serverTime: ['createdAt'] })]);
      } catch { /* sudah ada */ }
    }
    return { status, trx: ts };
  }
  throw new HttpError(503, 'Order sedang diproses, coba lagi.');
}

/* ---------- Terjadwal: order yang ditinggal tanpa memilih metode bayar ---------- */
// Midtrans tidak mengirim webhook saat halaman Snap kedaluwarsa sebelum metode bayar dipilih, jadi order seperti itu
// harus dicari sendiri. Order yang punya transaksi di Midtrans tetap diurus prosesTransaksi.
const JEDA_MS = 15 * 60000;          // setelah halaman bayar kedaluwarsa, beri jeda untuk transaksi yang sedang diproses
const TANPA_SNAP_MS = 4 * 3600000;   // order yang halaman bayarnya tidak pernah terbuka
const MAKS_PER_JALAN = 4;            // batas subrequest Workers (50 per jalan); sisanya diambil jadwal berikutnya

// rejectReason terisi = pernah ditolak otomatis lalu dipulihkan admin ke pending: keputusan admin tidak ditimpa
function pendingKedaluwarsa(env, o, now) {
  if (o.status !== 'pending' || !o.payMode || o.buktiURL || o.rejectReason || !o.kodePelunasan) return false;
  const dibuat = Date.parse(o.createdAt);
  if (!(dibuat >= Date.parse(env.PEMBERSIHAN_SEJAK))) return false;
  const s = o.snap_F;
  return s && s.orderId ? Date.parse(s.expireAt) + JEDA_MS < now : dibuat + TANPA_SNAP_MS < now;
}

// stokItems ditulis browser pembeli: hanya dipercaya kalau jumlahnya tidak melebihi isi pesanan (stok early dihitung terpisah dari stok varian)
function stokItemsWajar(o) {
  const items = o.stokItems, pcs = Array.isArray(o.produk) ? o.produk.length : 1, early = i => i.id.startsWith('early__'), jumlah = a => a.reduce((t, i) => t + i.n, 0);
  return items.every(i => i && typeof i.id === 'string' && /^[^/]+$/.test(i.id) && Number.isInteger(i.n) && i.n > 0)
    && new Set(items.map(i => i.id)).size === items.length && jumlah(items.filter(early)) <= pcs && jumlah(items.filter(i => !early(i))) <= pcs;
}

async function tolakKedaluwarsa(env, id, now) {
  const oDoc = await getDocRaw(env, `orders/${id}`);
  if (!oDoc || !pendingKedaluwarsa(env, oDoc.data, now)) return 'dilewati';   // berubah sejak daftar dibaca
  const o = oDoc.data;
  if (o.snap_F && o.snap_F.orderId) {
    const st = await midtransStatus(env, o.snap_F.orderId);
    if (st) { await prosesTransaksi(env, o.snap_F.orderId, st); return 'midtrans'; }
  }
  const upd = { status: 'rejected', rejectReason: 'kedaluwarsa_tanpa_metode' }, writes = [];
  if (Array.isArray(o.stokItems) && o.stokItems.length && !o.stokDikembalikan) {
    if (stokItemsWajar(o)) {
      for (const it of o.stokItems) if (await getDocRaw(env, `stok/${it.id}`)) writes.push(wUpdate(env, `stok/${it.id}`, {}, { mustExist: true, increment: { qty: it.n } }));
      upd.stokDikembalikan = true;
    } else upd.payAnomali = 'stok_tidak_wajar';
  }
  writes.push(wUpdate(env, `orders/${id}`, upd, { updateTime: oDoc.updateTime }));   // order berubah di tengah jalan => semua tulisan batal
  if (await getDocRaw(env, `lacak/${o.kodePelunasan}`)) writes.push(wUpdate(env, `lacak/${o.kodePelunasan}`, { pay: 'ditolak', payAt: null, sisa: 0, dpNominal: null }, { mustExist: true }));
  try { await commit(env, writes); }
  catch (e) {
    if (e.status === 409 || e.fsStatus === 'ABORTED' || e.fsStatus === 'FAILED_PRECONDITION') return 'dilewati';   // dicoba lagi di jadwal berikutnya
    throw e;
  }
  return 'ditolak';
}

async function bersihkanPending(env, now = Date.now()) {
  const mode = env.PEMBERSIHAN;
  if ((mode !== 'aktif' && mode !== 'catat') || !Number.isFinite(Date.parse(env.PEMBERSIHAN_SEJAK))) return;
  const r = await fsFetch(env, 'POST', `${fsBase(env)}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: 'orders' }], where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'pending' } } },
      select: { fields: ['status', 'payMode', 'buktiURL', 'rejectReason', 'kodePelunasan', 'createdAt', 'snap_F'].map(fieldPath => ({ fieldPath })) }
    }
  });
  const ids = (r || []).filter(x => x.document).map(x => toDoc(x.document)).filter(d => pendingKedaluwarsa(env, d.data, now)).map(d => d.id);
  const hasil = { mode, kedaluwarsa: ids.length, ditolak: 0, midtrans: 0, dilewati: 0, gagal: 0 };
  if (mode === 'aktif') {
    // mulai dari posisi acak supaya order yang terus gagal tidak menghalangi yang lain
    const mulai = Math.floor(Math.random() * ids.length);
    for (const id of [...ids.slice(mulai), ...ids.slice(0, mulai)].slice(0, MAKS_PER_JALAN)) {
      try { hasil[await tolakKedaluwarsa(env, id, now)]++; }
      catch (e) { hasil.gagal++; console.error('Pembersihan gagal:', e && e.message || e); }
    }
  }
  console.log('Pembersihan pending:', JSON.stringify(hasil));   // hanya jumlah, tanpa data pelanggan
}

/* ---------- Router ---------- */
/* ---------- Ongkir (api.co.id, jatah gratis 1.000 cek tarif berhasil per bulan; daftar wilayahnya gratis) ---------- */
const APICOID = 'https://use.api.co.id/courier';
const ONGKIR_SIMPAN = 24 * 3600e3, ONGKIR_PER_IP = 30;      // tarif disimpan 24 jam, tiap IP maksimal 30 permintaan per jam
const memoTarif = new Map(), ongkirIp = new Map();

async function apiCoId(env, path) {
  const r = await fetch(APICOID + path, { headers: { 'x-api-co-id': env.APICOID_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  const d = await r.json().catch(() => ({}));
  if (r.ok && d.is_success !== false) { hitungJatah(path); return d.data; }
  console.error('api.co.id', r.status, path.split('?')[0], String(d.message || '').slice(0, 200));
  throw new HttpError(r.status === 429 || r.status === 402 ? 503 : 502, r.status === 429 || r.status === 402 ? 'Jatah layanan ongkir habis.' : 'Layanan ongkir gangguan.');
}
async function cekOngkir(env, b, ip) {
  if (!env.APICOID_KEY) throw new HttpError(503, 'Layanan ongkir belum dipasang.');
  const jam = Math.floor(Date.now() / 3600e3), n = ongkirIp.get(ip);
  if (n && n.jam === jam) { if (++n.n > ONGKIR_PER_IP) throw new HttpError(429, 'Terlalu banyak permintaan, coba lagi nanti.'); }
  else { if (ongkirIp.size > 5000) ongkirIp.clear(); ongkirIp.set(ip, { jam, n: 1 }); }
  const berat = Math.round(Number(b.berat));
  if (!(berat > 0 && berat <= 50000)) throw new HttpError(400, 'Berat tidak valid.');
  // api.co.id memakai kode kecamatan Kemendagri 6 angka, sama dengan wilayah.json di toko (dicocokkan 23 Des 2026 di 8 kecamatan).
  const asal = String(env.ASAL_ONGKIR || ''), tujuan = String(b.kode || '').replace(/\./g, '');
  if (!/^\d{6}$/.test(tujuan)) throw new HttpError(400, 'Kode kecamatan tidak valid.');
  const kunci = tujuan + '|' + berat, ada = memoTarif.get(kunci);
  if (ada && Date.now() - ada.t < ONGKIR_SIMPAN) return ada.hasil;

  const d = await apiCoId(env, `/v2/rates?origin_district_code=${asal}&destination_district_code=${tujuan}&weight=${berat / 1000}`);
  const rates = (d && d.rates) || [];
  const jnt = cariJnt(rates);
  // normal_price = tarif resmi J&T, sama dengan yang dipakai toko lewat RajaOngkir. price = tarif potongan mitra, tidak dipakai supaya ongkir tidak kurang bayar.
  const harga = jnt && Math.round(Number(jnt.normal_price));
  if (!(harga > 0)) {
    console.error('ongkir tanpa J&T', tujuan, JSON.stringify(rates.map(x => [x.courier_code, x.courier_name, x.service_code, x.service_name, x.price])).slice(0, 1500));
    throw new HttpError(404, 'Tarif J&T ke wilayah ini tidak ada. Kurir yang ada: ' + (rates.map(x => `${x.courier_name} ${x.service_code}`).join(', ').slice(0, 400) || 'kosong'));
  }
  const hasil = { harga, layanan: 'EZ', etd: jnt.etd || '' };
  if (memoTarif.size > 5000) memoTarif.clear();
  memoTarif.set(kunci, { t: Date.now(), hasil });
  return hasil;
}

// Database Gloriam lama, hanya dibaca
const envGloriam = env => ({ ...env, FIREBASE_PROJECT_ID: env.GLORIAM_PROJECT_ID, FIREBASE_SERVICE_ACCOUNT: env.FIREBASE_SERVICE_ACCOUNT_GLORIAM });
const salin = env => salinGloriam(envGloriam(env), env, { fsFetch, fsBase, fsName, getDocRaw, commit, wUpdate });
const bisaSalin = env => !!(env.GLORIAM_PROJECT_ID && env.FIREBASE_SERVICE_ACCOUNT_GLORIAM);
// Pesanan yang baru dibuat di web Gloriam lama belum tentu sudah tersalin: ambil saat itu juga, supaya pembayarannya tidak hilang.
async function pastikanAda(env, kode) {
  if (kode.startsWith('GLRM-') && bisaSalin(env) && !await queryEq(env, 'orders', 'kodePelunasan', kode) && await queryEq(envGloriam(env), 'orders', 'kodePelunasan', kode)) await salin(env);
}

const layanan = {
  // Menit ke-7 tiap jam untuk menyalin dari database Gloriam lama. Dipisah supaya jatah permintaan per jalan tidak dibagi dua.
  async scheduled(event, env) {
    const menit = event && event.scheduledTime ? new Date(event.scheduledTime).getUTCMinutes() : 0;
    if (menit % 15 !== 7) return bersihkanPending(env);
    if (bisaSalin(env)) await salin(env);
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    const voucherPath = url.pathname === '/voucher' || url.pathname === '/voucher/pakai';
    const kirimPath = url.pathname.startsWith('/kirim/') || url.pathname === '/dikirim';
    const allowed = String((env.ALLOWED_ORIGINS || '') + (voucherPath || url.pathname === '/invoice' ? ',' + (env.VOUCHER_ORIGINS || '') : '') + (kirimPath ? ',' + (env.ADMIN_ORIGINS || '') : '')).split(',').map(s => s.trim()).filter(Boolean);
    const cors = origin && allowed.includes(origin)
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': kirimPath ? 'Content-Type, Authorization' : 'Content-Type', Vary: 'Origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      if (url.pathname === '/notify' && req.method === 'POST') {          // dari Midtrans (tanpa Origin)
        const b = await req.json();
        const sig = await sha512hex(String(b.order_id) + String(b.status_code) + String(b.gross_amount) + env.MIDTRANS_SERVER_KEY);
        if (sig !== b.signature_key) return json({ error: 'signature tidak valid' }, 403);
        const st = await midtransStatus(env, b.order_id);                   // sumber kebenaran = API Midtrans, bukan isi webhook
        if (st) { await pastikanAda(env, String(b.order_id).split('_')[0]); await prosesTransaksi(env, b.order_id, st, ctx); }
        return json({ ok: true });
      }

      if (url.pathname.startsWith('/wfactory/') && req.method === 'POST') return json(await wfactory(env, url.pathname, req, { HttpError, snapBase, midAuth, midtransStatus, apiCoId }));   // dari server Wfactory (tanpa Origin)

      if (origin && !cors['Access-Control-Allow-Origin']) return json({ error: 'Origin tidak diizinkan' }, 403);

      if (url.pathname === '/config' && req.method === 'GET') {
        return json({ clientKey: env.MIDTRANS_CLIENT_KEY, production: isProd(env), snapJs: snapBase(env) + '/snap/snap.js' }, 200, cors);
      }

      if (voucherPath && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        if (url.pathname === '/voucher') return json({ voucher: await cekVoucher(env, b.kode, req.headers.get('CF-Connecting-IP') || '-') }, 200, cors);
        const kode = bersihKode(b.kode);
        if (!kode) throw new HttpError(400, 'Kode pesanan kosong.');
        await pastikanAda(env, kode);
        await potongKuotaVoucher(env, kode);
        return json({ ok: true }, 200, cors);
      }

      if (url.pathname === '/ongkir' && req.method === 'POST') {
        if (!origin) return json({ error: 'Origin tidak diizinkan' }, 403);
        return json(await cekOngkir(env, await req.json().catch(() => ({})), req.headers.get('CF-Connecting-IP') || '-'), 200, cors);
      }

      if (url.pathname === '/resi' && req.method === 'POST') {
        if (!origin) return json({ error: 'Origin tidak diizinkan' }, 403);
        const b = await req.json().catch(() => ({}));
        const kode = bersihKode(b.kode);
        await pastikanAda(env, kode);
        return json(await lacakResi(env, kode, req.headers.get('CF-Connecting-IP') || '-', { HttpError, getDocRaw, commit, wUpdate }), 200, cors);
      }

      if (kirimPath && req.method === 'POST') {
        if (!origin) return json({ error: 'Origin tidak diizinkan' }, 403);
        const h = await kirim(env, url.pathname, req, { HttpError, getDocRaw, commit, wUpdate });
        return h instanceof ArrayBuffer ? new Response(h, { headers: { 'Content-Type': 'application/pdf', ...cors } }) : json(h, 200, cors);
      }

      if (['/snap', '/sync', '/invoice', '/dikirim'].includes(url.pathname) && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        const kode = bersihKode(b.kode), tahap = b.tahap === 'P' ? 'P' : 'F';
        if (!kode) throw new HttpError(400, 'Kode pesanan kosong.');
        await pastikanAda(env, kode);
        if (url.pathname === '/invoice') return json(await kirimInvoice(env, kode), 200, cors);
        if (url.pathname === '/dikirim') return json(await kirimResi(env, kode), 200, cors);
        if (url.pathname === '/snap') return json(await buatSnap(env, kode, tahap, b.halaman === true && origin ? origin + '/' : ''), 200, cors);   // origin sudah lolos ALLOWED_ORIGINS

        const oDoc = await queryEq(env, 'orders', 'kodePelunasan', kode);
        if (!oDoc) throw new HttpError(404, 'Pesanan tidak ditemukan.');
        const snap = oDoc.data['snap_' + tahap];
        if (!snap || !snap.orderId) return json({ status: oDoc.data.status, trx: null }, 200, cors);
        const st = await midtransStatus(env, snap.orderId);
        if (!st) return json({ status: oDoc.data.status, trx: null }, 200, cors);
        const r = await prosesTransaksi(env, snap.orderId, st, ctx);
        return json({ status: r.status || oDoc.data.status, trx: st.transaction_status }, 200, cors);
      }

      return json({ error: 'Not found' }, 404, cors);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status >= 500) console.error(e && e.stack || e);
      return json({ error: status >= 500 && !(e instanceof HttpError) ? 'Terjadi kesalahan di server.' : e.message }, status, cors);
    }
  }
};

export default {
  scheduled: layanan.scheduled,
  async fetch(req, env, ctx) {
    const r = await layanan.fetch(req, env, ctx);
    if (hitungTarif.n && env.FIREBASE_SERVICE_ACCOUNT) {   // dicatat sesudah jawaban siap, pembeli tidak menunggu
      const p = simpanHitungan(env, { commit, wUpdate });
      if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
    }
    return r;
  }
};
