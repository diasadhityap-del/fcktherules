/* mask.js - peta transparansi (alpha) tiap lapisan dan uji "tertutup total". Murni (tanpa API Cloudflare), bisa diuji di Node.
   Cara kerja:
   - Tiap lapisan yang diunggah dibaca piksel alpha-nya di server (bukan klaim klien), lalu diringkas jadi dua peta bit per blok B x B satuan dinding:
       am ("ada")  = ada piksel yang terlihat (alpha >= A_SEE) di blok itu      -> blok yang masih harus ditutup
       fm ("penuh") = SEMUA piksel di blok itu pekat (alpha >= A_FULL)           -> blok yang bisa menutup lapisan di bawahnya
   - Lapisan P dianggap tertutup total bila setiap blok "ada" miliknya (5 titik uji per blok) jatuh di blok "penuh" lapisan yang lebih baru.
   - Selalu condong ke AMAN: bila ragu (format tak terbaca, WEBP, PNG aneh) lapisan itu dianggap "tidak menutup apa pun" dan "terlihat di seluruh kotaknya",
     jadi tidak pernah ikut menghapus lapisan lain dan hanya terhapus bila kotaknya tertutup seluruhnya oleh lapisan yang terbaca. */
export const B = 4;          // sisi blok (satuan dinding; 1 satuan = sekitar 0,6 cm)
export const A_SEE = 8;      // alpha >= 8/255 dianggap terlihat
export const A_FULL = 250;   // alpha >= 250/255 dianggap menutup penuh
const SAMPLE = [[.5, .5], [.06, .06], [.94, .06], [.06, .94], [.94, .94]];   // titik uji di dalam blok (pecahan lebar/tinggi blok)

export const getBit = (a, k) => (a[k >> 3] >> (k & 7)) & 1;
const setBit = (a, k) => { a[k >> 3] |= 1 << (k & 7); };
export const gridOf = p => ({ cols: Math.max(1, Math.ceil(p.w / B)), rows: Math.max(1, Math.ceil(p.h / B)) });

/* ---------- baca alpha PNG ---------- */
const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const tg = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

async function inflateLimited(u8, max) {            // batasi hasil agar "bom kompresi" tidak menghabiskan memori
  const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter();
  w.write(u8).catch(() => { }); w.close().catch(() => { });
  const rd = ds.readable.getReader(), out = new Uint8Array(max); let n = 0;
  for (; ;) {
    const { done, value } = await rd.read(); if (done) break;
    if (n + value.length > max) { rd.cancel().catch(() => { }); return null; }
    out.set(value, n); n += value.length;
  }
  return out.subarray(0, n);
}

/* PNG -> { w, h, alpha: Uint8Array(w*h) }, atau null bila bentuknya tidak didukung / rusak. Didukung: tanpa interlace, 8 bit (16 bit bila bukan palet). */
export async function decodePngAlpha(b) {
  try {
    if (!(b instanceof Uint8Array) || b.length < 45 || b[0] !== 0x89 || b[1] !== 0x50) return null;
    let p = 8, ih = null, trns = null, total = 0; const idat = [];
    while (p + 12 <= b.length) {
      const len = u32(b, p), t = tg(b, p + 4), d = p + 8; if (d + len + 4 > b.length) return null;
      if (t === 'IHDR' && len >= 13) ih = { w: u32(b, d), h: u32(b, d + 4), bd: b[d + 8], ct: b[d + 9], il: b[d + 12] };
      else if (t === 'tRNS') trns = b.subarray(d, d + len);
      else if (t === 'IDAT') { idat.push(b.subarray(d, d + len)); total += len; }
      else if (t === 'IEND') break;
      p = d + len + 4;
    }
    if (!ih || !total || ih.il !== 0 || !ih.w || !ih.h || ih.w * ih.h > 2048 * 2048) return null;
    const { w, h, bd, ct } = ih, ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
    if (!ch || (bd !== 8 && !(bd === 16 && ct !== 3))) return null;
    if ((ct === 0 || ct === 2) && trns) return null;                       // transparansi kunci-warna: tidak didukung
    const bpp = ch * bd / 8, stride = w * bpp, need = h * (stride + 1);
    const z = new Uint8Array(total); let o = 0; for (const c of idat) { z.set(c, o); o += c.length; }
    const raw = await inflateLimited(z, need); if (!raw || raw.length < need) return null;
    const out = new Uint8Array(h * stride);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)], s = y * (stride + 1) + 1, d = y * stride, up = d - stride;
      if (f === 0) for (let x = 0; x < stride; x++) out[d + x] = raw[s + x];
      else if (f === 1) for (let x = 0; x < stride; x++) out[d + x] = raw[s + x] + (x >= bpp ? out[d + x - bpp] : 0);
      else if (f === 2) for (let x = 0; x < stride; x++) out[d + x] = raw[s + x] + (y ? out[up + x] : 0);
      else if (f === 3) for (let x = 0; x < stride; x++) out[d + x] = raw[s + x] + (((x >= bpp ? out[d + x - bpp] : 0) + (y ? out[up + x] : 0)) >> 1);
      else if (f === 4) for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? out[d + x - bpp] : 0, u = y ? out[up + x] : 0, c = (y && x >= bpp) ? out[up + x - bpp] : 0, pp = a + u - c, pa = Math.abs(pp - a), pb = Math.abs(pp - u), pc = Math.abs(pp - c);
        out[d + x] = raw[s + x] + ((pa <= pb && pa <= pc) ? a : (pb <= pc ? u : c));
      } else return null;
    }
    const alpha = new Uint8Array(w * h), by = bd / 8;
    for (let i = 0; i < w * h; i++) {
      const q = i * bpp;
      alpha[i] = ct === 6 ? out[q + 3 * by] : ct === 4 ? out[q + by] : ct === 3 ? (trns && out[q] < trns.length ? trns[out[q]] : 255) : 255;
    }
    return { w, h, alpha };
  } catch { return null; }
}

/* alpha gambar (iw x ih) yang dipasang di kotak lapisan (pw x ph satuan dinding) -> peta bit per blok */
export function buildMask(alpha, iw, ih, pw, ph) {
  const { cols, rows } = gridOf({ w: pw, h: ph }), n = cols * rows, am = new Uint8Array((n + 7) >> 3), fm = new Uint8Array((n + 7) >> 3);
  let nSee = 0, nFull = 0;
  for (let j = 0; j < rows; j++) {
    const py0 = Math.min(ih - 1, Math.floor(j * B / ph * ih)), py1 = Math.min(ih, Math.max(py0 + 1, Math.ceil(Math.min(ph, (j + 1) * B) / ph * ih)));
    for (let i = 0; i < cols; i++) {
      const px0 = Math.min(iw - 1, Math.floor(i * B / pw * iw)), px1 = Math.min(iw, Math.max(px0 + 1, Math.ceil(Math.min(pw, (i + 1) * B) / pw * iw)));
      let see = false, full = true;
      for (let y = py0; y < py1 && (!see || full); y++) { const r = y * iw; for (let x = px0; x < px1; x++) { const a = alpha[r + x]; if (a >= A_SEE) see = true; if (a < A_FULL) full = false; } }
      const k = j * cols + i; if (see) { setBit(am, k); nSee++; } if (full) { setBit(fm, k); nFull++; }
    }
  }
  // gambar yang tampak kosong sama sekali dianggap "tak terbaca" (jangan sampai salah baca menghapus karya): am = null = terlihat di semua blok
  return { am: nSee === 0 || nSee === n ? null : am, fm: nFull === 0 ? null : fm };
}

/* Analisis satu unggahan. p = { w, h } ukuran kotaknya di dinding. Hasil { mk:1, am, fm } (am/fm bisa null = tak diketahui, aman). */
export async function analyzeImage(bytes, p) {
  const img = bytes && bytes[0] === 0x89 ? await decodePngAlpha(bytes) : null;
  if (!img || !(p.w > 0) || !(p.h > 0)) return { mk: 1, am: null, fm: null };
  return { mk: 1, ...buildMask(img.alpha, img.w, img.h, p.w, p.h) };
}

/* ---------- geometri lapisan ---------- */
const rad = d => d * Math.PI / 180;
export function prep(r) {                           // tambahkan kosinus/sinus + kotak luar (lingkaran luar bila diputar)
  const o = { ...r }; o.rot = r.rot || 0; o.c = Math.cos(rad(o.rot)); o.s = Math.sin(rad(o.rot));
  if (o.rot) { const d = Math.hypot(o.w, o.h), cx = o.x + o.w / 2, cy = o.y + o.h / 2; o.b = [cx - d / 2, cy - d / 2, cx + d / 2, cy + d / 2]; } else o.b = [o.x, o.y, o.x + o.w, o.y + o.h];
  o.cols = Math.max(1, Math.ceil(o.w / B)); return o;
}
export const overlaps = (a, b) => a.b[0] < b.b[2] && a.b[2] > b.b[0] && a.b[1] < b.b[3] && a.b[3] > b.b[1];
function toWall(p, lx, ly) { const dx = lx - p.w / 2, dy = ly - p.h / 2; return [p.x + p.w / 2 + dx * p.c - dy * p.s, p.y + p.h / 2 + dx * p.s + dy * p.c]; }
function toLocal(p, wx, wy) { const dx = wx - p.x - p.w / 2, dy = wy - p.y - p.h / 2; return [dx * p.c + dy * p.s + p.w / 2, -dx * p.s + dy * p.c + p.h / 2]; }
function at(q, bits, wx, wy, dflt) {                // titik dinding (wx, wy) jatuh di blok bernilai 1 pada peta bits milik lapisan q?
  const [lx, ly] = toLocal(q, wx, wy); if (lx < 0 || ly < 0 || lx >= q.w || ly >= q.h) return false;
  return bits ? getBit(bits, Math.floor(ly / B) * q.cols + Math.floor(lx / B)) === 1 : dflt;
}
const blockPoints = (P, i, j) => { const x0 = i * B, x1 = Math.min(P.w, x0 + B), y0 = j * B, y1 = Math.min(P.h, y0 + B); return SAMPLE.map(([fx, fy]) => toWall(P, x0 + (x1 - x0) * fx, y0 + (y1 - y0) * fy)); };

/* Apakah lapisan P (bukan penghapus) sudah tertutup total oleh lapisan yang lebih baru di `alive`? ml(piece) -> { am, fm } (bit atau null). */
export function isHidden(P, alive, ml) {
  const pm = ml(P), { cols, rows } = gridOf(P);
  const cand = []; for (const q of alive) if (q.seq > P.seq && overlaps(P, q)) { const m = ml(q); if (m.fm) cand.push([q, m.fm]); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (pm.am && !getBit(pm.am, j * cols + i)) continue;
    if (!cand.length) return false;
    for (const [wx, wy] of blockPoints(P, i, j)) if (!cand.some(([q, f]) => at(q, f, wx, wy, false))) return false;
  }
  return true;
}

/* Apakah penghapus E (kind 'erase') masih berguna? Berguna bila ada bagian lapisan lama yang terlihat lalu dihapus olehnya
   (titik itu tidak sudah tertutup lapisan lain yang lebih baru dari lapisan lama tersebut). */
export function eraseNeeded(E, alive, ml) {
  const em = ml(E);
  for (const P of alive) {
    if (P === E || P.kind === 'erase' || P.seq >= E.seq || !overlaps(P, E)) continue;
    const pm = ml(P), { cols, rows } = gridOf(P), cand = [];
    for (const q of alive) if (q !== E && q.seq > P.seq && overlaps(P, q)) { const m = ml(q); if (m.fm) cand.push([q, m.fm]); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (pm.am && !getBit(pm.am, j * cols + i)) continue;
      for (const [wx, wy] of blockPoints(P, i, j)) if (at(E, em.am, wx, wy, true) && !cand.some(([q, f]) => at(q, f, wx, wy, false))) return true;
    }
  }
  return false;
}
