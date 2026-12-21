/* Inti logika Dinding (grafiti + stiker): validasi gambar, aturan, penyimpanan SQLite, pembatasan unggahan.
   Dipakai oleh Durable Object di worker.js. Tidak bergantung API Cloudflare, sehingga bisa diuji di Node.
   v39: hapus = hapus PERMANEN (baris dibuang, tanpa status "deleted"); lapisan yang tertutup total otomatis dibuang (mask.js);
        luas satu stiker maksimal 50% luas papan. */
import { prep, overlaps, isHidden, eraseNeeded } from './mask.js';

// Semua tembok luar yang bisa dilukis (termasuk 3 tembok lapangan; kecuali rumah poster, kafe) + papan stiker. Ukuran = 170,67 px per meter tembok.
// id hanya huruf kecil (rute /v1/walls/:wall). Harus sama dengan SURF/BOARDS di game (outdoor.js); ada uji yang membandingkan.
const G = (W, H) => ({ W, H, kinds: ['graffiti', 'erase'], maxW: 2048, maxH: H, maxPieces: 1500 }), S = { W: 1024, H: 1536, kinds: ['sticker'], maxW: 1024, maxH: 1536, maxPieces: 400 };
export const WALLS = {
  outdoor: G(4845, 785),   // tembok utara (belakang), 28,4 m
  east: G(4342, 785),      // tembok timur, 25,4 m
  south: G(2026, 785),     // tembok selatan di halaman timur, 11,9 m
  back: G(2733, 751),      // dinding belakang (utara) toko, 16 m
  side: G(2557, 751),      // dinding samping (timur) toko, 15 m
  fieldw: G(2739, 785),    // tembok barat lapangan, 16 m
  fields: G(1403, 785),    // tembok selatan lapangan, 8,2 m
  fielde: G(2558, 751),    // tembok timur lapangan (sisi barat toko), 15 m
  sticker: { ...S },       // papan kaca di rumah poster
  stikera: { ...S }, stikerb: { ...S }, stikerc: { ...S }   // tiga area stiker di luar
};
/* v40: dinding KOTA (city.fucktherules.my.id): id dinamis "k-" + id permukaan kota (tembok grafiti panjang, tiang & papan stiker).
   Ukuran asli tiap permukaan diatur kota; Worker memakai batas umum (tembok terpanjang 23,9 m = 4079 px). */
export const CITY_RE = /^k-[a-z0-9_-]{1,60}$/;
const KOTA = { W: 4096, H: 1536, kinds: ['graffiti', 'erase', 'sticker'], maxW: 2048, maxH: 1536, maxPieces: 800, city: true };
export const wallOf = id => (Object.prototype.hasOwnProperty.call(WALLS, id) ? WALLS[id] : (typeof id === 'string' && CITY_RE.test(id) ? KOTA : null));
export const STICKER_MAX = 0.5;   // luas satu stiker maksimal 50% luas papan (harus sama dengan sticker.js di game)
export const LIMITS = { maxBytes: 350000, maxDim: 2048, maxArea: 2048 * 1024, minDim: 2 };
// aturan unggahan: [kunci, jendela (ms), maksimal]
export const RATE = {
  ip: [[10 * 60e3, 12], [24 * 3600e3, 80]],
  dev: [[10 * 60e3, 10], [24 * 3600e3, 60]],
  all: [[24 * 3600e3, 1500]]
};

const u16 = (b, i) => b[i] | (b[i + 1] << 8);
const u32be = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const tag = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

/* Baca jenis dan ukuran gambar dari byte-nya sendiri (bukan dari klaim klien). Hanya PNG dan WEBP. */
export function parseImage(b) {
  if (!(b instanceof Uint8Array) || b.length < 30) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    if (tag(b, 12) !== 'IHDR') return null;
    return { mime: 'image/png', w: u32be(b, 16), h: u32be(b, 20) };
  }
  if (tag(b, 0) === 'RIFF' && tag(b, 8) === 'WEBP') {
    const riff = (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0;
    if (riff + 8 > b.length + 1 || riff + 8 < 20) return null;
    const c = tag(b, 12);
    if (c === 'VP8 ') { if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null; return { mime: 'image/webp', w: u16(b, 26) & 0x3fff, h: u16(b, 28) & 0x3fff }; }
    if (c === 'VP8L') { if (b[20] !== 0x2f) return null; const bits = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0; return { mime: 'image/webp', w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 }; }
    if (c === 'VP8X') return { mime: 'image/webp', w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
  }
  return null;
}

export function b64ToBytes(s) {
  if (typeof s !== 'string' || s.length > Math.ceil(LIMITS.maxBytes * 4 / 3) + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  try { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; } catch { return null; }
}

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const err = (status, message) => ({ ok: false, status, message });

/* Periksa isi permintaan unggah. Mengembalikan { ok:true, piece, img } atau { ok:false, status, message }. */
export function validateUpload(wallId, body, bytes) {
  const wall = wallOf(wallId);
  if (!wall) return err(404, 'Dinding tidak dikenal.');
  if (!body || typeof body !== 'object') return err(400, 'Permintaan tidak valid.');
  if (!wall.kinds.includes(body.kind)) return err(400, 'Jenis tidak diizinkan di dinding ini.');
  const x = num(body.x), y = num(body.y), w = num(body.w), h = num(body.h), rot = body.rot == null ? 0 : num(body.rot);
  if ([x, y, w, h, rot].some(Number.isNaN)) return err(400, 'Posisi atau ukuran tidak valid.');
  if (w < 4 || h < 4 || w > wall.maxW || h > wall.maxH) return err(400, 'Ukuran gambar di dinding di luar batas.');
  if (body.kind === 'sticker' && w * h > wall.W * wall.H * STICKER_MAX + 1e-6) return err(400, 'Stiker terlalu besar: maksimal 50% luas papan.');
  if (x < -0.5 || y < -0.5 || x + w > wall.W + 0.5 || y + h > wall.H + 0.5) return err(400, 'Gambar harus berada di dalam dinding.');
  if (body.kind !== 'sticker' ? rot !== 0 : (rot < -180 || rot > 180)) return err(400, 'Rotasi tidak valid.');
  if (!bytes) return err(400, 'Gambar tidak terbaca.');
  if (bytes.length > LIMITS.maxBytes) return err(413, 'Ukuran file terlalu besar.');
  const img = parseImage(bytes);
  if (!img) return err(415, 'Hanya gambar PNG atau WEBP.');
  if (img.w < LIMITS.minDim || img.h < LIMITS.minDim || img.w > LIMITS.maxDim || img.h > LIMITS.maxDim || img.w * img.h > LIMITS.maxArea) return err(413, 'Dimensi gambar di luar batas.');
  return { ok: true, piece: { kind: body.kind, x, y, w, h, rot }, img };
}

export class WallStore {
  constructor(sql, now = () => Date.now()) { this.sql = sql; this.now = now; this.init(); }
  q(text, ...b) { return this.sql.exec(text, ...b).toArray(); }
  init() {
    this.q(`CREATE TABLE IF NOT EXISTS pieces(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, wall TEXT, kind TEXT, x REAL, y REAL, w REAL, h REAL, rot REAL, mime TEXT, bytes INTEGER, status TEXT, t INTEGER, by TEXT, ip TEXT, data BLOB, mk INTEGER, am BLOB, fm BLOB)`);
    for (const c of ['mk INTEGER', 'am BLOB', 'fm BLOB']) { try { this.q(`ALTER TABLE pieces ADD COLUMN ${c}`); } catch { /* kolom sudah ada */ } }   // basis data lama
    this.q(`DELETE FROM pieces WHERE status=?`, 'deleted');            // sisa hapus-lunak versi lama: dibuang total
    this.q(`CREATE INDEX IF NOT EXISTS pieces_wall ON pieces(wall, status, seq)`);
    this.q(`CREATE INDEX IF NOT EXISTS pieces_by ON pieces(by)`);
    this.q(`CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)`);
    this.q(`CREATE TABLE IF NOT EXISTS rl(k TEXT, t INTEGER)`);
    this.q(`CREATE INDEX IF NOT EXISTS rl_k ON rl(k, t)`);
    this.q(`CREATE TABLE IF NOT EXISTS bans(by TEXT PRIMARY KEY, t INTEGER, why TEXT)`);
  }
  kvGet(k, d = '') { const r = this.q('SELECT v FROM kv WHERE k=?', k); return r.length ? r[0].v : d; }
  kvSet(k, v) { this.q('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, String(v)); }
  rev(wall) { return Number(this.kvGet('rev:' + wall, '0')); }
  bump(wall) { this.kvSet('rev:' + wall, this.rev(wall) + 1); }

  settings() { return { approval: this.kvGet('approval', '0') === '1', locked: this.kvGet('locked', '0') === '1', autoPrune: this.kvGet('autoPrune', '1') === '1' }; }
  setSettings(s) {
    if (typeof s.approval === 'boolean') this.kvSet('approval', s.approval ? '1' : '0');
    if (typeof s.autoPrune === 'boolean') this.kvSet('autoPrune', s.autoPrune ? '1' : '0');
    if (typeof s.locked === 'boolean') this.kvSet('locked', s.locked ? '1' : '0');
    return this.settings();
  }

  manifest(wallId, rev) {
    const spec = wallOf(wallId); if (!spec) return null;
    const cur = this.rev(wallId);
    if (rev !== undefined && rev !== null && Number(rev) === cur) return { rev: cur, same: true };
    const rows = this.q('SELECT seq,id,kind,x,y,w,h,rot,t FROM pieces WHERE wall=? AND status=? ORDER BY seq', wallId, 'visible');
    return { rev: cur, W: spec.W, H: spec.H, total: rows.length, pieces: rows.map(r => [r.seq, r.id, r.kind, r.x, r.y, r.w, r.h, r.rot, r.t]) };
  }
  image(id) {
    const r = this.q('SELECT mime,data FROM pieces WHERE id=? AND status=?', String(id), 'visible');
    return r.length && r[0].data ? { mime: r[0].mime, data: r[0].data } : null;
  }

  /* batas unggahan: tiap kunci (ip, perangkat, semua) dicek terhadap jendela waktunya */
  rateCheck(ipH, devH) {
    const t = this.now();
    const sets = [['ip:' + ipH, RATE.ip], ['dev:' + devH, RATE.dev], ['all', RATE.all]];
    for (const [k, rules] of sets) for (const [win, max] of rules) {
      const c = this.q('SELECT COUNT(*) AS n FROM rl WHERE k=? AND t>?', k, t - win)[0].n;
      if (c >= max) return { ok: false, retryMs: win };
    }
    return { ok: true };
  }
  rateHit(ipH, devH) { const t = this.now(); ['ip:' + ipH, 'dev:' + devH, 'all'].forEach(k => this.q('INSERT INTO rl(k,t) VALUES(?,?)', k, t)); this.q('DELETE FROM rl WHERE t<?', t - 2 * 24 * 3600e3); }

  isBanned(devH) { return this.q('SELECT 1 FROM bans WHERE by=?', devH).length > 0; }
  ban(devH, why = '') { this.q('INSERT INTO bans(by,t,why) VALUES(?,?,?) ON CONFLICT(by) DO UPDATE SET t=excluded.t, why=excluded.why', devH, this.now(), String(why).slice(0, 80)); }
  unban(devH) { this.q('DELETE FROM bans WHERE by=?', devH); }
  bans() { return this.q('SELECT by,t,why FROM bans ORDER BY t DESC LIMIT 200'); }

  /* Pemeriksaan sebelum unggahan diproses (murah): bentuk gambar, kunci, blokir, batas unggah, dinding penuh. */
  gate(wallId, body, bytes, who) {
    const v = validateUpload(wallId, body, bytes);
    if (!v.ok) return v;
    const st = this.settings();
    if (st.locked) return err(423, 'Dinding sedang dikunci admin.');
    if (this.isBanned(who.dev)) return err(403, 'Perangkat ini tidak diizinkan mengunggah.');
    const rc = this.rateCheck(who.ip, who.dev);
    if (!rc.ok) return { ok: false, status: 429, message: 'Terlalu banyak unggahan. Tunggu sebentar lalu coba lagi.', retryMs: rc.retryMs };
    const cnt = this.q('SELECT COUNT(*) AS n FROM pieces WHERE wall=? AND status IN (?,?)', wallId, 'visible', 'pending')[0].n;
    if (cnt >= wallOf(wallId).maxPieces) return err(409, 'Dinding sudah penuh. Hubungi admin.');
    return { ok: true, v, st };
  }
  /* Simpan unggahan yang sudah lolos gate(). mask = hasil analyzeImage (mask.js); tanpa mask = tak diketahui (aman: tidak menutup apa pun). */
  insert(wallId, g, bytes, who, mask) {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16), status = g.st.approval ? 'pending' : 'visible';
    const buf = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
    const ab = u => u ? u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) : null;
    const p = g.v.piece, m = mask || {};
    this.q('INSERT INTO pieces(id,wall,kind,x,y,w,h,rot,mime,bytes,status,t,by,ip,data,mk,am,fm) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, wallId, p.kind, p.x, p.y, p.w, p.h, p.rot, g.v.img.mime, bytes.length, status, this.now(), who.dev, who.ip, buf, mask ? 1 : null, ab(m.am), ab(m.fm));
    this.rateHit(who.ip, who.dev);
    if (status === 'visible') this.bump(wallId);
    const seq = this.q('SELECT seq FROM pieces WHERE id=?', id)[0].seq;
    const gone = status === 'visible' && this.settings().autoPrune ? this.prune(wallId, id) : [];           // yang kini tertutup total langsung dibuang permanen
    return { ok: true, id, seq, status, gone };
  }
  add(wallId, body, bytes, who, mask) {
    const g = this.gate(wallId, body, bytes, who);
    return g.ok ? this.insert(wallId, g, bytes, who, mask) : g;
  }

  /* ---- pembersihan otomatis: lapisan yang sudah tertutup total dibuang PERMANEN (baris + gambar + peta), tanpa jejak ---- */
  maskOf(id) {
    const r = this.q('SELECT mk,am,fm FROM pieces WHERE id=?', String(id))[0] || {};
    const u = v => v ? new Uint8Array(v) : null;
    return r.mk ? { am: u(r.am), fm: u(r.fm) } : { am: null, fm: null };   // belum dianalisis = tak diketahui (aman)
  }
  /* seedId = lapisan yang baru tampil (baru diunggah / baru disetujui): hanya lapisan di bawahnya yang beririsan diperiksa.
     seedId kosong = sapu seluruh dinding. Mengembalikan daftar id yang dibuang. */
  prune(wallId, seedId, dry = false) {
    const rows = this.q('SELECT seq,id,kind,x,y,w,h,rot FROM pieces WHERE wall=? AND status=? ORDER BY seq', wallId, 'visible').map(prep);
    const seed = seedId ? rows.find(r => r.id === seedId) : null;
    if (!rows.length || (seedId && !seed)) return [];
    const alive = rows.slice(), gone = [], cache = new Map();
    const ml = r => { let m = cache.get(r.id); if (!m) { m = this.maskOf(r.id); cache.set(r.id, m); } return m; };
    const kill = r => { alive.splice(alive.indexOf(r), 1); gone.push(r); };
    // 1) grafiti / stiker yang tertutup total oleh lapisan yang lebih baru (terbaru diperiksa dulu)
    const cands = alive.filter(r => r.kind !== 'erase' && (!seed || (r.seq <= seed.seq && overlaps(r, seed)))).sort((a, b) => b.seq - a.seq);
    for (const r of cands) if (isHidden(r, alive, ml)) kill(r);
    // 2) penghapus (erase) yang sudah tidak menghapus apa pun
    const area = seed ? [seed, ...gone] : null;
    const ers = alive.filter(r => r.kind === 'erase' && (!area || area.some(z => overlaps(z, r)))).sort((a, b) => b.seq - a.seq);
    for (const e of ers) if (!eraseNeeded(e, alive, ml)) kill(e);
    if (gone.length && !dry) { gone.forEach(r => this.q('DELETE FROM pieces WHERE id=?', r.id)); this.bump(wallId); }
    return gone.map(r => r.id);
  }
  sweepAll(dry = false) { const gone = []; for (const w of new Set([...Object.keys(WALLS), ...this.q('SELECT DISTINCT wall FROM pieces').map(r => r.wall)])) gone.push(...this.prune(w, null, dry)); return gone; }
  /* lapisan lama (dari versi sebelum v39) belum punya peta: dianalisis bertahap oleh Worker */
  needMask(limit = 10) { return this.q('SELECT id,wall,w,h FROM pieces WHERE mk IS NULL LIMIT ?', limit); }
  needMaskCount() { return this.q('SELECT COUNT(*) AS n FROM pieces WHERE mk IS NULL')[0].n; }
  rawData(id) { const r = this.q('SELECT data FROM pieces WHERE id=?', String(id)); return r.length && r[0].data ? new Uint8Array(r[0].data) : null; }
  setMask(id, m) { const ab = u => u ? u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) : null; this.q('UPDATE pieces SET mk=1, am=?, fm=? WHERE id=?', ab(m.am), ab(m.fm), String(id)); }

  /* zone: 'kota' = dinding kota (id "k-..."), 'game' = dinding game; kosong = semua */
  adminList({ wall, kind, status, zone, limit = 60, before } = {}) {
    const w = [], b = [], zw = zone === 'kota' ? "(wall LIKE 'k-%' AND wall NOT LIKE 'k-gstudio%')" : zone === 'game' ? "(wall NOT LIKE 'k-%' OR wall LIKE 'k-gstudio%')" : '';   // v42: tembok VIP game (k-gstudio-*) masuk menu Game
    if (wall && wallOf(wall)) { w.push('wall=?'); b.push(wall); }
    if (zw) w.push(zw);
    if (kind && ['graffiti', 'sticker'].includes(kind)) { if (kind === 'graffiti') w.push("kind IN ('graffiti','erase')"); else { w.push('kind=?'); b.push(kind); } }               // semua tembok sekaligus (tab admin)
    if (status && ['visible', 'pending'].includes(status)) { w.push('status=?'); b.push(status); }
    if (before) { w.push('seq<?'); b.push(Number(before)); }
    const lim = Math.max(1, Math.min(200, Number(limit) || 60));
    const rows = this.q(`SELECT seq,id,wall,kind,x,y,w,h,rot,mime,bytes,status,t,by FROM pieces ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY seq DESC LIMIT ${lim}`, ...b);
    const count = s => this.q(`SELECT COUNT(*) AS n FROM pieces WHERE status=?${zw ? ' AND ' + zw : ''}`, s)[0].n;
    return { pieces: rows, counts: { visible: count('visible'), pending: count('pending') }, settings: this.settings() };
  }
  adminImage(id) { const r = this.q('SELECT mime,data FROM pieces WHERE id=?', String(id)); return r.length && r[0].data ? { mime: r[0].mime, data: r[0].data } : null; }
  /* hapus PERMANEN: baris, gambar, dan petanya dibuang; tidak ada status "dihapus" yang tersisa */
  remove(id) {
    const r = this.q('SELECT wall,status FROM pieces WHERE id=?', String(id));
    if (!r.length) return { ok: false, status: 404, message: 'Tidak ditemukan.' };
    this.q('DELETE FROM pieces WHERE id=?', String(id));
    if (r[0].status === 'visible') this.bump(r[0].wall);
    return { ok: true, gone: [String(id)] };
  }
  approve(id) {
    const r = this.q('SELECT wall,status FROM pieces WHERE id=?', String(id));
    if (!r.length || r[0].status !== 'pending') return { ok: false, status: 404, message: 'Tidak ada yang menunggu persetujuan.' };
    this.q('UPDATE pieces SET status=? WHERE id=?', 'visible', String(id)); this.bump(r[0].wall);
    return { ok: true, gone: this.settings().autoPrune ? this.prune(r[0].wall, String(id)) : [] };
  }
  /* v41: SALIN lapisan dari satu dinding ke dinding lain (admin). Urutan lapisan (seq) dipertahankan; posisi digeser dx,dy (px dinding).
     bys = awalan kode perangkat (mis. 8 huruf dari admin). dry = hanya hitung. Lapisan asli TIDAK dihapus. */
  copyPieces({ from, to, bys = [], dx = 0, dy = 0, dry = false, dstW = 0 } = {}) {
    const src = wallOf(from), dst = wallOf(to); if (!src || !dst) return { ok: false, status: 400, message: 'Dinding tidak dikenal.' };
    const pre = bys.map(b => String(b).toLowerCase().replace(/[^0-9a-f]/g, '')).filter(b => b.length >= 4); if (!pre.length) return { ok: false, status: 400, message: 'Kode pemain kosong.' };
    const rows = this.q(`SELECT seq,id,kind,x,y,w,h,rot,mime,bytes,t,by,ip,data,mk,am,fm FROM pieces WHERE wall=? AND status=? AND (${pre.map(() => 'by LIKE ?').join(' OR ')}) ORDER BY seq`, from, 'visible', ...pre.map(b => b + '%'));
    const out = rows.map(r => ({ seq: r.seq, id: r.id, by: r.by, kind: r.kind, x: r.x + dx, y: r.y + dy, w: r.w, h: r.h }));
    const outside = out.filter(r => r.x < 0 || r.y < 0 || r.x + r.w > (Number(dstW) || dst.W) || r.y + r.h > dst.H).length;
    if (dry) return { ok: true, dry: true, count: rows.length, outside, dst: { W: dst.W, H: dst.H }, src: { W: src.W, H: src.H }, pieces: out.slice(0, 80) };
    const made = [];
    for (const r of rows) {
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      this.q('INSERT INTO pieces(id,wall,kind,x,y,w,h,rot,mime,bytes,status,t,by,ip,data,mk,am,fm) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id, to, r.kind, r.x + dx, r.y + dy, r.w, r.h, r.rot, r.mime, r.bytes, 'visible', this.now(), r.by, r.ip, r.data, r.mk, r.am, r.fm);
      made.push(id); }
    if (made.length) this.bump(to);
    return { ok: true, count: made.length, ids: made };
  }
  removeByAuthor(devH) {
    const rows = this.q('SELECT id,wall,status FROM pieces WHERE by=?', devH);
    const walls = new Set();
    rows.forEach(r => { if (r.status === 'visible') walls.add(r.wall); });
    this.q('DELETE FROM pieces WHERE by=?', devH);
    walls.forEach(w => this.bump(w));
    return { ok: true, removed: rows.length, gone: rows.map(r => r.id) };
  }
}

export async function shortHash(text, salt = '') {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + text));
  return [...new Uint8Array(d)].slice(0, 6).map(x => x.toString(16).padStart(2, '0')).join('');
}
