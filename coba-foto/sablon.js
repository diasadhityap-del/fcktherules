/* AI menggambar ulang sablon dan tulisan kecilnya sering rusak. Di sini posisi sablon buatan AI dicari di gambar hasil,
   lalu diganti dengan sablon asli (gambar desain dari admin, atau foto produk), mengikuti letak, miring, lengkung, cahaya, dan bagian yang tertutup (tangan, jilbab, jaket).
   Kalau posisinya tidak cukup yakin, gambar AI dibiarkan apa adanya. Semua dihitung di HP pembeli. */

// gambar = { w, h, d: Float32Array rgb berselang }
const buat = (w, h, k = 3) => ({ w, h, k, d: new Float32Array(w * h * k) });
export function dariRGBA(a, w, h) { const g = buat(w, h); for (let i = 0, j = 0; i < a.length; i += 4) { g.d[j++] = a[i]; g.d[j++] = a[i + 1]; g.d[j++] = a[i + 2]; } return g; }
const jepit = (v, a, b) => v < a ? a : v > b ? b : v, halus = (a, b, v) => { v = jepit((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const cahaya = (d, i) => .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2];

function bobot(n, s, batas) {   // untuk tiap titik hasil: mulai, jumlah, dan bobot titik asalnya
    const mulai = new Int32Array(n), jml = new Int32Array(n), maks = Math.ceil(s) + 2, v = new Float32Array(n * maks);
    for (let i = 0; i < n; i++) {
        const a = i * s, b = a + s;
        if (s <= 1) { const c = jepit((a + b) / 2 - .5, 0, batas - 1), f = Math.min(Math.floor(c), Math.max(0, batas - 2)); mulai[i] = f; jml[i] = batas > 1 ? 2 : 1; v[i * maks] = 1 - c + f; v[i * maks + 1] = c - f; continue; }
        const p0 = Math.floor(a); mulai[i] = p0; for (let p = p0; p < b && p < batas; p++) { v[i * maks + jml[i]++] = (Math.min(b, p + 1) - Math.max(a, p)) / s; }
    }
    return { mulai, jml, v, maks };
}
function ubahUkuran(g, w, h) {   // rata-rata per kotak saat mengecil, bilinear saat membesar
    const K = g.k, o = buat(w, h, K), bx = bobot(w, g.w / w, g.w), by = bobot(h, g.h / h, g.h), t = new Float32Array(w * g.h * K), d = g.d;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < w; x++) { const n = bx.jml[x], m = bx.mulai[x]; for (let q = 0; q < n; q++) { const f = bx.v[x * bx.maks + q], i = (y * g.w + m + q) * K, j = (y * w + x) * K; for (let c = 0; c < K; c++) t[j + c] += f * d[i + c]; } }
    const L = w * K; for (let y = 0; y < h; y++) for (let q = 0; q < by.jml[y]; q++) { const f = by.v[y * by.maks + q], i = (by.mulai[y] + q) * L, j = y * L; for (let x = 0; x < L; x++) o.d[j + x] += f * t[i + x]; }
    return o;
}
const ingat = new WeakMap();   // gambar kecil yang sama dipakai berkali-kali saat mencari letak
function kecilKabur(g, w, h) { let m = ingat.get(g); if (!m) ingat.set(g, m = new Map()); const k = w + 'x' + h; if (!m.has(k)) m.set(k, kabur(ubahUkuran(g, w, h), 1.1)); return m.get(k); }
function kabur(g, s) {   // gauss dari tiga kotak
    if (s < .4) return g; const { w, h, k: K } = g, r = Math.max(1, Math.round(Math.sqrt(4 * s * s / 3 + 1) / 2 - .5) || 1); let a = g.d, b = new Float32Array(a.length); const pakai = s < .9 ? 1 : 3;
    a = a.slice();
    for (let u = 0; u < pakai; u++) {
        const n = 2 * r + 1;
        for (let y = 0; y < h; y++) for (let c = 0; c < K; c++) { const o = y * w * K + c; let t = 0; for (let x = -r; x <= r; x++) t += a[o + jepit(x, 0, w - 1) * K]; for (let x = 0; x < w; x++) { b[o + x * K] = t / n; t += a[o + Math.min(w - 1, x + r + 1) * K] - a[o + Math.max(0, x - r) * K]; } }
        for (let x = 0; x < w; x++) for (let c = 0; c < K; c++) { const o = x * K + c, L = w * K; let t = 0; for (let y = -r; y <= r; y++) t += b[o + jepit(y, 0, h - 1) * L]; for (let y = 0; y < h; y++) { a[o + y * L] = t / n; t += b[o + Math.min(h - 1, y + r + 1) * L] - b[o + Math.max(0, y - r) * L]; } }
    }
    return { w, h, k: K, d: a };
}
function contoh(g, x, y, o) {   // bilinear; di luar gambar false
    if (!(x >= 0 && y >= 0 && x <= g.w - 1 && y <= g.h - 1)) return false;
    const a = Math.min(x | 0, g.w - 2), b = Math.min(y | 0, g.h - 2), f = x - a, v = y - b, K = g.k, i = (b * g.w + a) * K, L = g.w * K, d = g.d;
    for (let c = 0; c < K; c++) o[c] = (d[i + c] * (1 - f) + d[i + K + c] * f) * (1 - v) + (d[i + L + c] * (1 - f) + d[i + L + K + c] * f) * v;
    return true;
}
const median = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; };

/* Foto produk (kaos depan di atas putih) -> sablon: kotaknya, warna kain, dan ketebalan tiap piksel. */
export function siapkanSablon(R) {
    const { w, h, d } = R, kain = [0, 1, 2].map(c => { const a = []; for (let y = h * .62 | 0; y < h * .82; y += 3) for (let x = w * .35 | 0; x < w * .65; x += 3) a.push(d[(y * w + x) * 3 + c]); return median(a); });
    const luar = new Uint8Array(w * h), antre = []; const dorong = i => { if (!luar[i] && d[i * 3] > 236 && d[i * 3 + 1] > 236 && d[i * 3 + 2] > 236) { luar[i] = 1; antre.push(i); } };
    if (cahaya(kain, 0) < 200) { for (let x = 0; x < w; x++) { dorong(x); dorong((h - 1) * w + x); } for (let y = 0; y < h; y++) { dorong(y * w); dorong(y * w + w - 1); } while (antre.length) { const i = antre.pop(), x = i % w; if (x) dorong(i - 1); if (x < w - 1) dorong(i + 1); if (i >= w) dorong(i - w); if (i < w * h - w) dorong(i + w); } }
    const beda = i => Math.max(Math.abs(d[i * 3] - kain[0]), Math.abs(d[i * 3 + 1] - kain[1]), Math.abs(d[i * 3 + 2] - kain[2]));
    const e = Math.round(w * .02), q = Math.max(4, Math.round(w / 100)), gw = Math.ceil(w / q), gh = Math.ceil(h / q), sel = new Float32Array(gw * gh);
    const isi = (x, y) => { const i = y * w + x; return beda(i) > 60 && !luar[i] && !luar[i - e] && !luar[i + e] && !luar[i - e * w] && !luar[i + e * w]; };
    for (let y = h * .15 | 0; y < h * .86; y++) for (let x = w * .18 | 0; x < w * .82; x++) if (isi(x, y)) sel[(y / q | 0) * gw + (x / q | 0)]++;
    const id = new Int32Array(gw * gh); let baik = null;
    for (let s = 0; s < id.length; s++) {   // kotak yang berdekatan (sampai 6 kotak) dianggap satu desain
        if (id[s] || sel[s] < q * q * .08) continue; const a = [s]; id[s] = s + 1; let n = 0, X0 = gw, X1 = 0, Y0 = gh, Y1 = 0;
        for (let k = 0; k < a.length; k++) { const i = a[k], x = i % gw, y = i / gw | 0; n += sel[i]; X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); for (let v = Math.max(0, y - 6); v <= Math.min(gh - 1, y + 6); v++) for (let u = Math.max(0, x - 6); u <= Math.min(gw - 1, x + 6); u++) { const j = v * gw + u; if (!id[j] && sel[j] >= q * q * .08) { id[j] = s + 1; a.push(j); } } }
        if (!baik || n > baik[0]) baik = [n, X0 * q, Math.min(w - 1, (X1 + 1) * q), Y0 * q, Math.min(h - 1, (Y1 + 1) * q)];
    }
    if (!baik || baik[0] < w * h * .002) return null;
    const [, x0, x1, y0, y1] = baik;
    const p = Math.round((x1 - x0) * .05), kx = x0 - p, ky = y0 - p, kw = x1 - x0 + 2 * p, kh = y1 - y0 + 2 * p, g = buat(kw, kh, 4);
    for (let y = 0; y < kh; y++) for (let x = 0; x < kw; x++) { const i = (ky + y) * w + kx + x, o = (y * kw + x) * 4; g.d[o] = d[i * 3]; g.d[o + 1] = d[i * 3 + 1]; g.d[o + 2] = d[i * 3 + 2]; g.d[o + 3] = halus(16, 58, beda(i)); }
    // letak di kaos aslinya, dalam satuan lebar badan kaos: jarak atas sablon dari puncak kerah, dan geser dari tengah badan
    const b = badan(d, w, h, luar, kain), ada = i => !luar[i] && (cahaya(kain, 0) < 200 || Math.min(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]) < 250); let kerah = h * .3 | 0; const xt = Math.round(b.tengah); for (let y = 0; y < h * .5; y++) if (ada(y * w + xt) && ada((y + 3) * w + xt)) { kerah = y; break; }
    return { g, kain, rasio: kw / b.lebar, letak: { atas: (y0 - kerah) / b.lebar, geser: ((x0 + x1) / 2 - b.tengah) / b.lebar } };
}

/* Gambar desain dari admin (PNG transparan) -> sablon di atas kain warna apa pun. Paling tajam, dan ada juga untuk warna yang belum difoto. */
export function sablonDesain(a, w, h, kain) {
    let x0 = w, x1 = -1, y0 = h, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 - x0 < w * .05 || y1 - y0 < w * .02 || (a[3] > 200 && a[w * 4 - 1] > 200 && a[a.length - 1] > 200)) return null;   // kosong, atau latarnya tidak transparan
    const p = Math.round((x1 - x0) * .05), kw = x1 - x0 + 1 + 2 * p, kh = y1 - y0 + 1 + 2 * p, g = buat(kw, kh, 4);
    for (let y = 0; y < kh; y++) for (let x = 0; x < kw; x++) { const X = x + x0 - p, Y = y + y0 - p, o = (y * kw + x) * 4, i = (Y * w + X) * 4, t = X >= 0 && Y >= 0 && X < w && Y < h ? a[i + 3] / 255 : 0; for (let c = 0; c < 3; c++) g.d[o + c] = kain[c] + (t ? t * (a[i + c] - kain[c]) : 0); g.d[o + 3] = t; }
    return { g, kain, rasio: kw / w * .5 };
}
/* sablon dari foto kaos warna lain, dipindah ke kain warna ini */
export function gantiKain({ g, rasio }, kain) { const o = buat(g.w, g.h, 4); for (let i = 0; i < g.d.length; i += 4) { const t = g.d[i + 3]; for (let c = 0; c < 3; c++) o.d[i + c] = kain[c] + t * (g.d[i + c] - kain[c]); o.d[i + 3] = t; } return { g: o, kain, rasio }; }
/* apakah desain dari admin memang yang tercetak di foto warna ini? (ada kaos yang warna sablonnya beda di tiap warna kain) */
export function desainSama(D, F) {
    const ra = D.g.h / D.g.w, rb = F.g.h / F.g.w; if (Math.abs(Math.log(ra / rb)) > .12) return false;
    const N = 40, M = Math.max(6, Math.round(N * ra)), a = kabur(ubahUkuran(D.g, N, M), 1.1), b = kabur(ubahUkuran(F.g, N, M), 1.1); let e = 0, n = 0;
    for (let i = 0; i < N * M; i++) { const t = Math.max(a.d[i * 4 + 3], b.d[i * 4 + 3]); n += t; e += t * (Math.abs(a.d[i * 4] - b.d[i * 4]) + Math.abs(a.d[i * 4 + 1] - b.d[i * 4 + 1]) + Math.abs(a.d[i * 4 + 2] - b.d[i * 4 + 2])) / 3; }
    return e / n < 34;
}
/* warna kain di gambar hasil, untuk warna yang belum difoto */
export function kainGambar(rgba, w, h, m, di, rgb) { const v = [[], [], []], d = rgb || rgba, K = rgb ? 3 : 4; for (let y = 0; y < 512; y += 3) for (let x = 0; x < 384; x += 3) if (m[y * 384 + x] > .95 && (!di || di(x, y))) { const i = ((y * h / 512 | 0) * w + (x * w / 384 | 0)) * K; for (let c = 0; c < 3; c++) v[c].push(d[i + c]); } return v[0].length ? v.map(median) : [128, 128, 128]; }

// lebar badan kaos (tanpa lengan) di foto produk, diukur sedikit di atas ujung bawahnya
function badan(d, w, h, luar, kain) {
    const terisi = (x, y) => { const i = (y * w + x) * 3; return !luar[y * w + x] && (cahaya(kain, 0) < 200 || Math.min(d[i], d[i + 1], d[i + 2]) < 252); };
    const l = [], t = []; for (let y = h * .6 | 0; y < h * .82; y += 6) { let a = w >> 1, b = w >> 1; while (a > 0 && terisi(a - 1, y)) a--; while (b < w - 1 && terisi(b + 1, y)) b++; l.push(b - a); t.push((a + b) / 2); } return { lebar: Math.max(w * .3, median(l)), tengah: median(t) };
}

/* Cari kasar: bandingkan sablon kecil (16 kotak) dengan semua letak, ukuran, dan miring yang mungkin di dalam kaos. */
function cariKasar(T, m, S, kira) {
    const N = 16, M = Math.max(5, Math.round(N * S.g.h / S.g.w)), t3 = ubahUkuran(S.g, N, M), pola = [], nilai = []; let r = [0, 0, 0];
    for (let y = 0; y < M; y++) for (let x = 0; x < N; x++) { pola.push([x + .5 - N / 2, y + .5 - M / 2]); for (let c = 0; c < 3; c++) { const v = t3.d[(y * N + x) * 4 + c]; nilai.push(v); r[c] += v; } }
    const P = pola.length; r = r.map(v => v / P); let nn = 0; for (let i = 0; i < nilai.length; i++) { nilai[i] -= r[i % 3]; nn += nilai[i] ** 2; }
    let calon = [];
    for (let lebar = Math.max(70, kira * .5); lebar <= Math.min(560, kira * 1.75); lebar *= 1.13) {
        const s = N / lebar, G = ubahUkuran(T, Math.round(768 * s), Math.round(T.h * 2 * s)), Mk = ubahUkuran(m, G.w, G.h), d = G.d;
        for (let sudut = -40; sudut <= 40; sudut += 8) {
            const c = Math.cos(sudut * Math.PI / 180), q = Math.sin(sudut * Math.PI / 180), geser = pola.map(([x, y]) => [Math.round(x * c - y * q), Math.round(x * q + y * c)]);
            const ry = Math.max(...geser.map(g => Math.abs(g[1]))), rx = Math.max(...geser.map(g => Math.abs(g[0]))), idx = geser.map(([x, y]) => (y * G.w + x) * 3);
            for (let y = ry; y < G.h - ry; y++) for (let x = rx; x < G.w - rx; x++) {
                const o = y * G.w + x; if (Mk.d[o] < .5) continue;
                let a = 0, b = 0, e = 0, tt = 0, tr = 0;
                for (let i = 0, j = 0; i < P; i++, j += 3) { const k = o * 3 + idx[i], u = d[k], v = d[k + 1], z = d[k + 2]; a += u; b += v; e += z; tt += u * u + v * v + z * z; tr += u * nilai[j] + v * nilai[j + 1] + z * nilai[j + 2]; }
                const vt = tt - (a * a + b * b + e * e) / P; if (vt < P * 60) continue;
                const skor = tr / Math.sqrt(vt * nn); if (skor > .45) calon.push([skor, (x + .5) / s, (y + .5) / s, lebar, sudut]);
            }
        }
        if (calon.length > 4000) calon = calon.sort((a, b) => b[0] - a[0]).slice(0, 400);
    }
    calon.sort((a, b) => b[0] - a[0]); const pilih = [];
    for (const k of calon) { if (pilih.every(p => Math.hypot(p[1] - k[1], p[2] - k[2]) > k[3] * .18 || Math.abs(Math.log(p[3] / k[3])) > .3)) pilih.push(k); if (pilih.length === 5) break; }
    return pilih;
}

/* Rapikan: letak sablon digeser halus (linear lalu melengkung) sampai paling cocok. Koordinat T dan S dalam satuan lebar sablon. */
const LUAR = .2, dasar = (x, y) => [1, x, y, x * x, x * y, y * y];
function letak(p, x, y) { const b = dasar(x, y); let u = 0, v = 0; for (let i = 0; i < 6; i++) { u += p[i] * b[i]; v += p[6 + i] * b[i]; } return [u, v]; }
function selesaikan(A, b) { const n = b.length; for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; if (Math.abs(A[i][i]) < 1e-12) return null; for (let j = i + 1; j < n; j++) { const f = A[j][i] / A[i][i]; if (f) { for (let k = i; k < n; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; } } } for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; } return b; }
function rapikan(T, T2, S, awal, tahap, m) {
    const [, cx, cy, lebar, sudut] = awal, c = Math.cos(sudut * Math.PI / 180), q = Math.sin(sudut * Math.PI / 180), ry = S.g.h / S.g.w;
    let p = [0, c, q, 0, 0, 0, 0, -q, c, 0, 0, 0], skor = 0, terang = null;   // T (x,y dari pusat, dibagi lebar) -> S (u,v dari pusat, dibagi lebar)
    for (const [halusnya, n, ulang] of tahap) {
        const s = halusnya / lebar, G = kecilKabur(s < .4 ? T2 : T, Math.round(T.w * s), Math.round(T.h * s)), kasar = halusnya * 1.0, Rk = kecilKabur(S.g, Math.round(kasar), Math.round(kasar * ry)), W = Rk.w, H = Rk.h, o = [0, 0, 0, 0], a1 = [0, 0, 0, 0], a2 = [0, 0, 0, 0];
        const rr = .5 + LUAR + .1, titik = [], hw = S.kain; for (let y = Math.max(1, (cy * s - halusnya * rr) | 0); y < Math.min(G.h - 1, cy * s + halusnya * rr); y++) for (let x = Math.max(1, (cx * s - halusnya * rr) | 0); x < Math.min(G.w - 1, cx * s + halusnya * rr); x++) if (m.d[Math.min(m.h - 1, (y + .5) / G.h * m.h | 0) * m.w + Math.min(m.w - 1, (x + .5) / G.w * m.w | 0)] > .5) titik.push([x, y]);
        for (let u = 0; u < ulang; u++) {
            const baris = []; const jum = [0, 1, 2].map(() => [0, 0, 0, 0, 0]);
            for (const [x, y] of titik) {
                const X = (x + .5 - cx * s) / halusnya, Y = (y + .5 - cy * s) / halusnya, [U, V] = letak(p, X, Y), sx = (U + .5) * W - .5, sy = (V + ry / 2) / ry * H - .5;
                if (Math.abs(U) > .5 + LUAR || Math.abs(V) > ry / 2 + LUAR) continue;
                if (!contoh(Rk, sx, sy, o) || !contoh(Rk, sx + 1, sy, a1) || !contoh(Rk, sx, sy + 1, a2)) for (let e = 0; e < 3; e++) o[e] = a1[e] = a2[e] = hw[e];   // di luar sablon: kain polos
                const t = (y * G.w + x) * 3; baris.push([X, Y, o[0], o[1], o[2], (a1[0] - o[0]) * W, (a1[1] - o[1]) * W, (a1[2] - o[2]) * W, (a2[0] - o[0]) * H / ry, (a2[1] - o[1]) * H / ry, (a2[2] - o[2]) * H / ry, G.d[t], G.d[t + 1], G.d[t + 2], 1]);
            }
            if (baris.length < 40) return { skor: 0 };
            let gg, oo;
            for (let k = 0; k < 3; k++) {   // terang per warna + bobot: bagian yang tertutup benda lain diabaikan
                gg = []; oo = []; const sisa = [];
                for (let e = 0; e < 3; e++) { let w = 0, a = 0, b = 0, aa = 0, ab = 0; for (const z of baris) { const v = z[14]; w += v; a += v * z[2 + e]; b += v * z[11 + e]; aa += v * z[2 + e] ** 2; ab += v * z[2 + e] * z[11 + e]; } const g = jepit((ab - a * b / w) / (aa - a * a / w + 1), .3, 1.3); gg.push(g); oo.push((b - g * a) / w); }
                for (const z of baris) { let e2 = 0; for (let e = 0; e < 3; e++) e2 += (gg[e] * z[2 + e] + oo[e] - z[11 + e]) ** 2; z[15] = e2; sisa.push(e2); }
                const md = Math.max(200, median(sisa.filter((_, i) => i % 5 === 0)) * 2.5); for (const z of baris) z[14] = 1 / (1 + z[15] / md) ** 2;
            }
            terang = [gg, oo];
            const A = Array.from({ length: n * 2 }, () => new Float64Array(n * 2)), b = new Float64Array(n * 2); let w = 0;
            for (const z of baris) {
                const B = dasar(z[0], z[1]); w += z[14];
                for (let e = 0; e < 3; e++) { const gu = gg[e] * z[5 + e], gv = gg[e] * z[8 + e], sis = z[11 + e] - gg[e] * z[2 + e] - oo[e], J = []; for (let i = 0; i < n; i++) { J[i] = gu * B[i]; J[n + i] = gv * B[i]; } for (let i = 0; i < 2 * n; i++) { const v = z[14] * J[i]; b[i] += v * sis; for (let j = i; j < 2 * n; j++) A[i][j] += v * J[j]; } }
            }
            const jejak = A.reduce((t, r, i) => t + r[i], 0) / (2 * n); for (let i = 0; i < 2 * n; i++) { for (let j = 0; j < i; j++) A[i][j] = A[j][i]; const l = i % n > 2 ? .02 : .002; A[i][i] += jejak * l; if (i % n > 2) b[i] -= jejak * .02 * p[i < n ? i : 6 + i - n]; }
            const dl = selesaikan(A, b); if (!dl) return { skor: 0 }; let gerak = 0; for (let i = 0; i < n; i++) { p[i] += dl[i]; p[6 + i] += dl[n + i]; gerak += Math.abs(dl[i]) + Math.abs(dl[n + i]); }
            // kecocokan: korelasi berbobot (mengabaikan yang tertutup) dan korelasi biasa (menghukum tulisan AI yang tidak terjelaskan)
            const kor = bobot => { let sa = 0, sb = 0, sc = 0, w = 0; for (let e = 0; e < 3; e++) { let a = 0, b = 0; w = 0; for (const z of baris) { const v = bobot(z); w += v; a += v * z[2 + e]; b += v * z[11 + e]; } a /= w; b /= w; for (const z of baris) { const v = bobot(z); sa += v * (z[2 + e] - a) ** 2; sb += v * (z[11 + e] - b) ** 2; sc += v * (z[2 + e] - a) * (z[11 + e] - b); } } return [sc / Math.sqrt(sa * sb + 1), w / baris.length]; };
            if (u === ulang - 1 || gerak < 2e-4) { const [r1, w1] = kor(z => z[14]), [r2] = kor(() => 1); skor = .5 * r1 * Math.min(1, w1 * 1.6) + .5 * r2; }
            if (gerak < 2e-4) break;
        }
        const det = p[1] * p[8] - p[2] * p[7]; if (!(det > .35 && det < 2.8) || Math.hypot(p[0], p[6]) > .5) return { skor: 0 };
        if (n > 3 && [-.45, 0, .45].some(x => [-.45, 0, .45].some(y => Math.hypot(p[3] * x * x + p[4] * x * y + p[5] * y * y * ry * ry, p[9] * x * x + p[10] * x * y + p[11] * y * y * ry * ry) > .07))) return { skor: 0 };   // lengkungan berlebihan berarti salah cocok
    }
    return { skor, p: p.slice(), cx, cy, lebar, terang };
}

/* Kaos terang sering setengah terang setengah teduh. Terang kainnya diratakan dulu supaya letak sablon tidak salah cocok:
   terang kain = nilai kanal paling terang setelah bagian gelap yang kecil (garis dan huruf sablon) ditutup oleh sekitarnya. */
function ratakan(T, kain, kira) {
    const w = 192, h = Math.round(T.h / 4), k = ubahUkuran(T, w, h), r = Math.round(jepit(kira / 4 * .2, 4, 16)); let a = new Float32Array(w * h); for (let i = 0; i < w * h; i++) a[i] = Math.max(k.d[i * 3], k.d[i * 3 + 1], k.d[i * 3 + 2]);
    for (const f of [Math.max, Math.min]) for (const [dx, dy] of [[1, 0], [0, 1]]) { const b = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = a[y * w + x]; for (let q = -r; q <= r; q++) v = f(v, a[jepit(y + q * dy, 0, h - 1) * w + jepit(x + q * dx, 0, w - 1)]); b[y * w + x] = v; } a = b; }
    const t = ubahUkuran(kabur({ w, h, k: 1, d: a }, 1.5), T.w, T.h), o = buat(T.w, T.h), m = Math.max(...kain); for (let i = 0; i < T.w * T.h; i++) { const f = jepit(m / Math.max(20, t.d[i]), .8, 3); for (let c = 0; c < 3; c++) o.d[i * 3 + c] = Math.min(255, T.d[i * 3 + c] * f); }
    return o;
}

/* Badan kaos di gambar AI, diukur dari satu peta (1 = kaos) di sekitar tengah sablon (px, py): tepi kerah di atasnya, lalu lebar dan tengah badan di bawah lengan. */
function badanGambar(ada, W, H, px, py, ry) {
    px = jepit(Math.round(px), 6, W - 7); let kerah = jepit(Math.round(py - ry * .8), 0, H - 1); const l = []; while (kerah > 3 && (ada(px, kerah - 1) || ada(px, kerah - 3))) kerah--;
    for (let y = Math.round(py); y < H; y += 2) { if (!ada(px, y)) continue; let a = px, b = px; const terus = (x, s) => { for (let q = 0; q < 5; q++) { const v = x + q * s; if (v >= 0 && v < W && ada(v, y)) return true; } return false; }; while (terus(a - 1, -1)) a--; while (terus(b + 1, 1)) b++; l.push([b - a + 1, (a + b) / 2]); }
    if (l.length < 25) return null; l.sort((a, b) => a[0] - b[0]); const q = l[l.length * .3 | 0], dekat = l.filter(v => Math.abs(v[0] / q[0] - 1) < .1);
    return { kerah, lebar: median(dekat.map(v => v[0])), tengah: median(dekat.map(v => v[1])) };
}
/* Tata letak seperti di kaos aslinya: kalau AI menaruh sablon terlalu besar, kecil, tinggi, rendah, atau ke samping, ukuran dan tempatnya dibetulkan.
   Badan kaosnya diukur dua kali, dari topeng (cenderung kelebaran) dan dari warna kain (cenderung kesempitan); yang dibetulkan hanya selisih yang pasti menurut keduanya. */
function tataLetak(G, m, S, r, polos) {
    const p = r.p, dt = p[1] * p[8] - p[2] * p[7], L = r.lebar, x = r.cx + (p[6] * p[2] - p[0] * p[8]) / dt * L, y = r.cy + (p[0] * p[7] - p[6] * p[1]) / dt * L, lebar = L / Math.sqrt(Math.abs(dt)), o = { x, y, skala: 1, dx: 0, dy: 0 };
    if (!S.letak || !polos) return o;
    const W = G.w, H = G.h, d = G.d, px = x / 2, py = y / 2, l = lebar / 2, rasio = S.g.h / S.g.w, ry = l * rasio / 2, k = kainGambar(null, W, H, m, (x, y) => Math.abs(x - px) < l && y > py - l && Math.hypot(x - px, (y - py) / rasio) > l * .6, d), terang = k[0] + k[1] + k[2] > 330;
    const didalam = (x, y) => Math.abs(x - px) < l * .55 && Math.abs(y - py) < ry * 1.1, dariTopeng = (x, y) => m[y * W + x] > .5;
    const dariKain = (x, y) => { if (!dariTopeng(x, y)) return false; if (didalam(x, y)) return true; const i = (y * W + x) * 3, r = d[i], g = d[i + 1], b = d[i + 2], q = terang ? (r + g + b) / (k[0] + k[1] + k[2]) : 1; return q > .4 && q < 1.5 && Math.abs(r - q * k[0]) + Math.abs(g - q * k[1]) + Math.abs(b - q * k[2]) < (terang ? 48 : 90); };
    const b = [dariTopeng, dariKain].map(f => badanGambar(f, W, H, px, py, ry)); if (b.some(v => !v)) return o;
    const batas = (a, bawah, atas) => Math.min(...a) > atas ? atas - Math.min(...a) : Math.max(...a) < bawah ? bawah - Math.max(...a) : 0;   // geseran terkecil supaya masuk rentang wajar
    const besar = b.map(v => l / v.lebar / S.rasio), tambah = batas(besar, .93, 1.14); if (tambah) o.skala = jepit(1 + tambah / (tambah < 0 ? Math.min(...besar) : Math.max(...besar)), .7, 1.4);
    const B = (b[0].lebar + b[1].lebar) / 2, puncak = b.map(v => (py - ry * .91 * o.skala - v.kerah) / B), mau = S.letak.atas - .09, samping = b.map(v => (px - v.tengah) / B - S.letak.geser);
    o.dy = jepit(batas(puncak, mau - .045, mau + .06), -.25, .25) * B * 2; o.dx = jepit(batas(samping, -.04, .04), -.25, .25) * B * 2;
    return o;
}

/* gambar: RGBA hasil gabungan (w x h), m: topeng kaos 384x512 (1 = kain kaos dari AI), S: siapkanSablon(). Mengubah gambar langsung; mengembalikan { skor, dipasang }.
   polos: tanpa jilbab, jaket, atau lengan panjang, jadi kerah dan badan kaosnya bisa diukur untuk membetulkan tata letak. */
export function pasangSablon(rgba, w, h, m, S, polos, lihat) {
    if (!S) return { skor: 0, dipasang: false };
    const penuh = dariRGBA(rgba, w, h), topeng = { w: 384, h: 512, k: 1, d: m };
    // lebar kaos di gambar: kolom topeng yang terisi, dipakai untuk mengira ukuran sablon
    const kol = new Float32Array(384); let luasM = 0; for (let i = 0; i < m.length; i++) if (m[i] > .5) { kol[i % 384]++; luasM++; }
    let c0 = 0, c1 = 383, t = 0; while (t < luasM * .06 && c0 < 383) t += kol[c0++]; t = 0; while (t < luasM * .06 && c1 > 0) t += kol[c1--];
    const kira = Math.max(60, (c1 - c0) * 2) * S.rasio;
    let T = ubahUkuran(penuh, 768, Math.round(768 * h / w)); if (cahaya(S.kain, 0) > 110) T = ratakan(T, S.kain, kira); const Tk = ubahUkuran(T, 384, T.h >> 1);
    let baik = { skor: 0 };
    const calon = []; for (const k of cariKasar(Tk, topeng, S, kira)) calon.push({ ...rapikan(T, Tk, S, k, [[28, 3, 10]], topeng), awal: k });
    calon.sort((a, b) => b.skor - a.skor);
    const lanjut = []; for (const { awal: [n, x, y, l, q] } of calon.slice(0, 2)) for (const [dy, dl] of [[0, 1], [0, .82], [0, 1.22], [-.08, 1.08], [.08, 1.08]]) {   // baris tulisan mirip satu sama lain: mulai dari beberapa letak
        const k = [n, x, y + dy * l, l * dl, q]; lanjut.push({ ...rapikan(T, Tk, S, k, [[28, 3, 8]], topeng), awal: k });
    }
    for (const { awal } of lanjut.sort((a, b) => b.skor - a.skor).slice(0, 3)) { const r = rapikan(T, Tk, S, awal, [[28, 3, 8], [56, 3, 8]], topeng); if (r.skor > baik.skor) baik = { ...r, awal }; }
    if (baik.skor < .45) return { skor: baik.skor, dipasang: false };
    const r = rapikan(T, Tk, S, baik.awal, [[28, 3, 8], [56, 3, 8], [56, 6, 8], [110, 6, 8]], topeng); if (r.skor > baik.skor - .12) baik = r;
    if (baik.skor < .7) return { skor: baik.skor, dipasang: false };

    const tl = tataLetak(Tk, m, S, baik, polos), pindah = tl.skala !== 1 || tl.dx || tl.dy;

    // semua hitungan berikut hanya di kotak sekitar sablon, pada ukuran gambar akhir
    const f = w / 768, L = baik.lebar * f, cx = baik.cx * f, cy = baik.cy * f, ry = S.g.h / S.g.w, sisi = L * .8 + Math.max(Math.abs(tl.dx), Math.abs(tl.dy)) * f;
    const x0 = Math.max(0, Math.floor(cx - sisi)), y0 = Math.max(0, Math.floor(cy - sisi)), x1 = Math.min(w, Math.ceil(cx + sisi)), y1 = Math.min(h, Math.ceil(cy + sisi)), W = x1 - x0, H = y1 - y0, n = W * H;
    const skalaS = Math.max(1, S.g.w / L), Sk = kabur(skalaS > 1.05 ? ubahUkuran(S.g, Math.round(S.g.w / skalaS), Math.round(S.g.h / skalaS)) : S.g, .45), o = [0, 0, 0, 0];
    const P = buat(W, H), A = buat(W, H, 1), K = buat(W, H, 1), I = buat(W, H), P1 = pindah ? buat(W, H) : P, A1 = pindah ? buat(W, H, 1) : A, K1 = pindah ? buat(W, H, 1) : K, J = buat(W, H, 1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, j = ((y + y0) * w + x + x0) * 3; for (let c = 0; c < 3; c++) { I.d[i * 3 + c] = penuh.d[j + c]; P.d[i * 3 + c] = S.kain[c]; }
        const taruh = (P, A, K, X, Y) => {
            const q = baik.p, [U, V] = letak(q, X, Y), jauhnya = (a, b) => Math.max(Math.abs(a) - .5, Math.abs(b) - ry / 2);
            if (contoh(Sk, (U + .5) * Sk.w - .5, (V + ry / 2) / ry * Sk.h - .5, o)) { P.d[i * 3] = o[0]; P.d[i * 3 + 1] = o[1]; P.d[i * 3 + 2] = o[2]; A.d[i] = o[3]; }
            K.d[i] = 1 - halus(.1, .15, Math.max(jauhnya(U, V), jauhnya(q[0] + q[1] * X + q[2] * Y, q[6] + q[7] * X + q[8] * Y) - .04));   // bagian lurusnya juga harus dekat, supaya lengkungan tidak terlipat balik di latar
        };
        const X = (x + x0 + .5 - cx) / L, Y = (y + y0 + .5 - cy) / L; taruh(P, A, K, X, Y); { const [U, V] = letak(baik.p, X, Y); J.d[i] = Math.max(Math.abs(U) - .5, Math.abs(V) - ry / 2) > -.03 ? 1 : 0; }
        if (pindah) { for (let c = 0; c < 3; c++) P1.d[i * 3 + c] = S.kain[c]; const ax = (tl.x - baik.cx) / baik.lebar, ay = (tl.y - baik.cy) / baik.lebar; taruh(P1, A1, K1, ax + (X - ax - tl.dx / baik.lebar) / tl.skala, ay + (Y - ay - tl.dy / baik.lebar) / tl.skala); }
    }
    const M = buat(W, H, 1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { contoh(topeng, (x + x0 + .5) * 384 / w - .5, (y + y0 + .5) * 512 / h - .5, o); M.d[y * W + x] = o[0]; }

    // kain tanpa sablon: bagian yang tertutup sablon diisi dari kain di sekitarnya
    const u = Math.max(2, L / 230), dekat = kabur(A, u * 1.6), terangKain = cahaya(S.kain, 0) > 110, kn = []; for (let c = 0; c < 3; c++) { const a = []; for (let i = 0; i < n; i += 5) if (dekat.d[i] < .02 && M.d[i] > .98 && K.d[i] > 0) a.push(I.d[i * 3 + c]); kn.push(a.length > 30 ? median(a) : S.kain[c]); }
    const mirip = (r, g, b) => { if (terangKain) { const k = (r + g + b) / (kn[0] + kn[1] + kn[2]); return k > .45 && k < 1.35 && Math.abs(r - k * kn[0]) + Math.abs(g - k * kn[1]) + Math.abs(b - k * kn[2]) < 34; } return Math.abs(r - kn[0]) + Math.abs(g - kn[1]) + Math.abs(b - kn[2]) < 80; };
    const boleh = new Uint8Array(n); for (let i = 0; i < n; i++) boleh[i] = dekat.d[i] < .03 && M.d[i] > .9 && mirip(I.d[i * 3], I.d[i * 3 + 1], I.d[i * 3 + 2]) ? 1 : 0;
    const jauh = (k, i) => Math.abs(I.d[i * 3] - k.d[i * 3]) + Math.abs(I.d[i * 3 + 1] - k.d[i * 3 + 1]) + Math.abs(I.d[i * 3 + 2] - k.d[i * 3 + 2]);
    let kain = isiKain(I, i => boleh[i], kn); const huruf = buat(W, H, 1); for (let i = 0; i < n; i++) huruf.d[i] = jauh(kain, i) > (terangKain ? 42 : 60) ? 1 : 0;   // sisa huruf AI beserta tepinya jangan ikut dianggap kain
    const tepiHuruf = kabur(huruf, u * 1.3); kain = isiKain(I, i => boleh[i] && tepiHuruf.d[i] < .06, kn);

    // warna sablon mengikuti kain di gambar: kain terang dikali bayangannya, kain gelap ditambah selisih warnanya
    const [gg] = baik.terang, kuat = gg.map(v => jepit(v, .5, 1.08)), T1 = buat(W, H, 1), T2 = buat(W, H, 1);
    for (let i = 0; i < n; i++) { const b = K.d[i] * M.d[i]; T1.d[i] = b * Math.max(0, cahaya(I.d, i * 3) - cahaya(kain.d, i * 3)); T2.d[i] = b * Math.max(0, cahaya(P.d, i * 3) - cahaya(S.kain, 0)) * cahaya(kuat, 0); }
    const g1 = kabur(T1, L * .08), g2 = kabur(T2, L * .08);
    const warna = (i, c, dasarnya) => { const a = A1.d[i]; if (terangKain) return dasarnya * (1 - a) + a * P1.d[i * 3 + c] * Math.pow(kain.d[i * 3 + c] / Math.max(40, S.kain[c]), .7); return dasarnya + a * kuat[c] * (pindah ? 1 : jepit((g1.d[i] + 3) / (g2.d[i] + 3), .8, 1.15)) * (P1.d[i * 3 + c] - S.kain[c]); };

    const teduh = P => { const o = buat(W, H); for (let i = 0; i < n * 3; i++) o.d[i] = P.d[i] * Math.pow(kain.d[i] / Math.max(40, S.kain[i % 3]), .7); return o; };   // sablon ikut teduh di bagian kaos yang teduh

    // mana yang tertutup tangan, jilbab, atau jaket: warnanya tidak mirip kain maupun sablon di sekitarnya
    const kc = Math.max(1, L / 150), kw = Math.round(W / kc), kh = Math.round(H / kc), Ik = ubahUkuran(I, kw, kh), Pk = ubahUkuran(terangKain ? teduh(P) : P, kw, kh), Kk = ubahUkuran(K, kw, kh), V = buat(kw, kh, 1), R = 4;
    // warna kulit yang tidak ada di sablon sekitarnya pasti tangan atau leher di depan kaos
    const kulit = new Uint8Array(kw * kh); for (let y = 0; y < kh; y++) for (let x = 0; x < kw; x++) {
        if (!sepertiKulit(Ik.d, (y * kw + x) * 3)) continue; let ada = false;
        for (let v = Math.max(0, y - R); v <= Math.min(kh - 1, y + R) && !ada; v++) for (let q = Math.max(0, x - R); q <= Math.min(kw - 1, x + R); q++) if (sepertiKulit(Pk.d, (v * kw + q) * 3)) { ada = true; break; }
        if (!ada) { kulit[y * kw + x] = 1; Kk.d[y * kw + x] = 0; }
    }
    const Jk = samakanWarna(Pk, Ik, Kk);
    for (let y = 0; y < kh; y++) for (let x = 0; x < kw; x++) {
        const i = (y * kw + x) * 3, a = Ik.d[i], b = Ik.d[i + 1], c = Ik.d[i + 2]; let t = 1e9;
        for (let v = Math.max(0, y - R); v <= Math.min(kh - 1, y + R) && t > 300; v++) for (let q = Math.max(0, x - R); q <= Math.min(kw - 1, x + R); q++) { const j = (v * kw + q) * 3, e = (a - Jk.d[j]) ** 2 + (b - Jk.d[j + 1]) ** 2 + (c - Jk.d[j + 2]) ** 2; if (e < t) t = e; }
        V.d[y * kw + x] = kulit[y * kw + x] ? 0 : 1 - halus(38, 85, Math.sqrt(t));
    }
    // sablon seharusnya ada tetapi di gambar AI kosong/gelap (misalnya tertutup jaket sewarna kain)
    const Ib = kabur(Ik, 5), Jb = kabur(Jk, 5), V2 = kabur(V, 1.6), Vs = buat(kw, kh, 1);
    for (let i = 0; i < kw * kh; i++) { const e = Math.hypot(Ib.d[i * 3] - Jb.d[i * 3], Ib.d[i * 3 + 1] - Jb.d[i * 3 + 1], Ib.d[i * 3 + 2] - Jb.d[i * 3 + 2]); Vs.d[i] = halus(.5, .8, V2.d[i]) * (1 - halus(55, 90, e)); }
    buangBercak(Vs, kw * kh * .012, kulit, ubahUkuran(J, kw, kh));
    const Vh = kabur(Vs, .8), o1 = [0]; let tampak = 0, luas = 0;
    for (let y = 0; y < kh; y++) for (let x = 0; x < kw; x++) { const i = Math.min(H - 1, (y + .5) * kc | 0) * W + Math.min(W - 1, (x + .5) * kc | 0); luas += A.d[i]; tampak += A.d[i] * Vs.d[y * kw + x]; }
    if (tampak < luas * .45) return { skor: baik.skor, dipasang: false, tampak: tampak / luas };
    if (pindah && tampak < luas * .95) return pasangSablon(rgba, w, h, m, S, false, lihat);   // sebagian tertutup: badan kaosnya tidak bisa diukur dengan benar, jadi letaknya jangan diubah
    tampak = luas = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, kk = Math.max(K.d[i], K1.d[i]); if (!kk) continue; contoh(Vh, jepit((x + .5) / kc - .5, 0, kw - 1), jepit((y + .5) / kc - .5, 0, kh - 1), o1);
        const b = kk * o1[0] * halus(.3, .9, M.d[i]), j = ((y + y0) * w + x + x0) * 4; luas += A.d[i]; tampak += A.d[i] * b; if (lihat) lihat[(y + y0) * w + x + x0] = b;
        // di luar sablon dan di luar sisa sablon AI, kain buatan AI dipertahankan supaya lipatannya tetap ada
        const sisaAI = halus(.02, .08, Math.max(dekat.d[i], tepiHuruf.d[i])) * halus(12, 32, jauh(kain, i));
        for (let c = 0; c < 3; c++) { const dasarnya = I.d[i * 3 + c] * (1 - sisaAI) + kain.d[i * 3 + c] * sisaAI; rgba[j + c] = jepit(I.d[i * 3 + c] * (1 - b) + b * warna(i, c, dasarnya), 0, 255); }
    }
    return { skor: baik.skor, dipasang: true, tampak: tampak / luas, lebar: baik.lebar, letak: tl };
}
const sepertiKulit = (d, i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; return r > 60 && r > g + 11 && g > b + 3 && r - b > 26 && r - b < 125 && r - g < 78; };
function buangBercak(V, batas, kulit, luar) {   // yang menutupi sablon itu benda besar yang masuk dari luar sablon; bercak kecil atau yang seluruhnya di dalam sablon hanya beda gambar
    const { w, h, d } = V, id = new Uint8Array(w * h);
    for (let s = 0; s < w * h; s++) {
        if (id[s] || d[s] > .5) continue; const a = [s]; id[s] = 1; let k = 0, t = 0;
        for (let q = 0; q < a.length; q++) { const i = a[q], x = i % w; k += kulit[i]; if (luar.d[i] > .5) t++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !id[j] && d[j] <= .5) { id[j] = 1; a.push(j); } }
        const tangan = k >= a.length * .3; if (a.length < batas * .08 || (!tangan && (a.length < batas || t < 4))) for (const i of a) d[i] = 1;
    }
    for (let i = 0; i < w * h; i++) if (d[i] > .5) d[i] = 1;
}
function samakanWarna(P, I, K) {   // warna AI biasanya sedikit lebih pudar atau gelap: cari perubahan warnanya, abaikan yang jauh meleset
    const n = P.w * P.h, bobot = new Float32Array(n); let X = null, Pb = kabur(P, 1.5), Ib = kabur(I, 1.5);
    for (let i = 0; i < n; i++) bobot[i] = K.d[i] > .9 ? 1 : 0;
    for (let u = 0; u < 6; u++) {
        const A = Array.from({ length: 4 }, () => new Float64Array(4)), B = [0, 1, 2].map(() => new Float64Array(4));
        for (let i = 0; i < n; i++) if (bobot[i]) { const v = [Pb.d[i * 3], Pb.d[i * 3 + 1], Pb.d[i * 3 + 2], 60]; for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a][b] += bobot[i] * v[a] * v[b]; for (let c = 0; c < 3; c++) B[c][a] += bobot[i] * v[a] * Ib.d[i * 3 + c]; } }
        const l = n * 120; X = B.map((b, c) => { const M = A.map(r => r.slice()), q = b.slice(); for (let a = 0; a < 3; a++) { M[a][a] += l; if (a === c) q[a] += l * .9; } return selesaikan(M, q) || [c === 0, c === 1, c === 2, 0].map(Number); });
        for (let i = 0; i < n; i++) if (K.d[i] > .9) { let e = 0; for (let c = 0; c < 3; c++) e += (X[c][0] * Pb.d[i * 3] + X[c][1] * Pb.d[i * 3 + 1] + X[c][2] * Pb.d[i * 3 + 2] + X[c][3] * 60 - Ib.d[i * 3 + c]) ** 2; bobot[i] = 1 / (1 + e / 900) ** 2; }
    }
    const o = buat(P.w, P.h); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o.d[i * 3 + c] = jepit(X[c][0] * P.d[i * 3] + X[c][1] * P.d[i * 3 + 1] + X[c][2] * P.d[i * 3 + 2] + X[c][3] * 60, 0, 255); return o;
}
function isiKain(I, boleh, kn) {   // isi lubang dari kasar ke halus
    const { w, h } = I; let g = buat(w, h, 4); for (let i = 0; i < w * h; i++) if (boleh(i)) { g.d[i * 4] = I.d[i * 3]; g.d[i * 4 + 1] = I.d[i * 3 + 1]; g.d[i * 4 + 2] = I.d[i * 3 + 2]; g.d[i * 4 + 3] = 1; }
    const tingkat = [g]; while (Math.min(g.w, g.h) > 3) { g = ubahUkuran(g, Math.ceil(g.w / 2), Math.ceil(g.h / 2)); tingkat.push(g); }
    let atas = buat(g.w, g.h); for (let i = 0; i < g.w * g.h; i++) for (let c = 0; c < 3; c++) atas.d[i * 3 + c] = g.d[i * 4 + 3] > .001 ? g.d[i * 4 + c] / g.d[i * 4 + 3] : kn[c];
    for (let t = tingkat.length - 2; t >= 0; t--) { const q = tingkat[t], b = kabur(ubahUkuran(atas, q.w, q.h), .8); for (let i = 0; i < q.w * q.h; i++) { const v = q.d[i * 4 + 3], s = Math.min(1, v * 1.5); if (v > .001) for (let c = 0; c < 3; c++) b.d[i * 3 + c] = b.d[i * 3 + c] * (1 - s) + q.d[i * 4 + c] / v * s; } atas = b; }
    return atas;
}
