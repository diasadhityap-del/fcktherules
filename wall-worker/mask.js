/* mask.js - baca transparansi (alpha) PNG dan uji "tertutup 100%" PER PIKSEL. Murni (tanpa API Cloudflare), bisa diuji di Node.
   - Tiap piksel lapisan lama dicek: sisa yang masih terlihat = alpha-nya x (1 - alpha) semua lapisan di atasnya (termasuk penghapus).
     Sisa >= A_SEE di SATU piksel saja = masih terlihat = TIDAK dihapus.
   - Format tak terbaca (WEBP, PNG aneh): tidak menutup apa pun, dan dianggap pekat di seluruh kotaknya (condong ke aman). */
export const A_SEE = 8;      // sisa < 8/255 (+-3%) tidak terlihat mata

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

/* ---------- geometri lapisan ---------- */
const rad = d => d * Math.PI / 180;
export function prep(r) {                           // tambahkan kosinus/sinus + kotak luar (lingkaran luar bila diputar)
  const o = { ...r }; o.rot = r.rot || 0; o.c = Math.cos(rad(o.rot)); o.s = Math.sin(rad(o.rot));
  if (o.rot) { const d = Math.hypot(o.w, o.h), cx = o.x + o.w / 2, cy = o.y + o.h / 2; o.b = [cx - d / 2, cy - d / 2, cx + d / 2, cy + d / 2]; } else o.b = [o.x, o.y, o.x + o.w, o.y + o.h];
  return o;
}
export const overlaps = (a, b) => a.b[0] < b.b[2] && a.b[2] > b.b[0] && a.b[1] < b.b[3] && a.b[3] > b.b[1];

/* alpha lapisan q di titik dinding (wx, wy), 0..255. img null = tak terbaca -> nilai `unknown` di dalam kotaknya */
function alphaAt(q, img, wx, wy, unknown) {
  const dx = wx - q.x - q.w / 2, dy = wy - q.y - q.h / 2, lx = dx * q.c + dy * q.s + q.w / 2, ly = -dx * q.s + dy * q.c + q.h / 2;
  if (lx < 0 || ly < 0 || lx >= q.w || ly >= q.h) return 0;
  return img ? img.alpha[Math.floor(ly / q.h * img.h) * img.w + Math.floor(lx / q.w * img.w)] : unknown;
}
/* Adakah titik di P yang sisa terlihatnya (setelah ditutup `above`) lolos uji `hit(sisa, wx, wy)`? get(lapisan) -> Promise<img|null> */
async function anyPoint(P, above, get, hit) {
  const pi = await get(P), covers = [];
  for (const q of above) if (overlaps(P, q)) { const img = await get(q); if (img) covers.push([q, img]); }
  const iw = pi ? pi.w : Math.ceil(P.w), ih = pi ? pi.h : Math.ceil(P.h);
  // bila penutup beresolusi lebih rapat dari P, tiap piksel P diuji di beberapa titik agar celah halus tidak terlewat
  const dens = Math.max(iw / P.w, ...covers.map(([q, m]) => m.w / q.w)), n = Math.min(3, Math.max(1, Math.ceil(dens / (iw / P.w) - 0.01)));
  for (let y = 0; y < ih * n; y++) for (let x = 0; x < iw * n; x++) {
    let left = pi ? pi.alpha[Math.floor(y / n) * iw + Math.floor(x / n)] : 255;
    if (left < A_SEE) continue;
    const dx = (x + .5) / (iw * n) * P.w - P.w / 2, dy = (y + .5) / (ih * n) * P.h - P.h / 2;
    const wx = P.x + P.w / 2 + dx * P.c - dy * P.s, wy = P.y + P.h / 2 + dx * P.s + dy * P.c;
    for (const [q, m] of covers) { left *= 1 - alphaAt(q, m, wx, wy, 0) / 255; if (left < A_SEE) break; }
    if (left >= A_SEE && hit(left, wx, wy)) return true;
  }
  return false;
}
/* Apakah lapisan P sudah tertutup 100% oleh lapisan yang lebih baru di `alive`? */
export async function isHidden(P, alive, get) {
  const above = alive.filter(q => q.seq > P.seq && overlaps(P, q));
  return above.length > 0 && !(await anyPoint(P, above, get, () => true));
}
/* Apakah penghapus E masih berguna (masih menghapus sesuatu yang kalau tidak, akan terlihat)? */
export async function eraseNeeded(E, alive, get) {
  const em = await get(E);
  for (const P of alive) {
    if (P === E || P.kind === 'erase' || P.seq >= E.seq || !overlaps(P, E)) continue;
    const above = alive.filter(q => q !== E && q.seq > P.seq);
    if (await anyPoint(P, above, get, (left, wx, wy) => left * alphaAt(E, em, wx, wy, 255) / 255 >= A_SEE)) return true;
  }
  return false;
}
