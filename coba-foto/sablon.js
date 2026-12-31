/* AI menggambar ulang sablon dan tulisan kecilnya sering rusak. Di sini posisi sablon buatan AI dicari di gambar hasil,
   lalu diganti dengan sablon asli (gambar desain dari admin, atau foto produk), mengikuti letak, miring, lengkung, cahaya, dan bagian yang tertutup (tangan, jilbab, jaket).
   Kalau posisinya tidak cukup yakin, gambar AI dibiarkan apa adanya. Semua dihitung di HP pembeli. */

import { sepertiKain } from './gabung.js?v=9';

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
const sumbu = d => [d[0] - (d[1] + d[2]) / 2, (d[1] - d[2]) * .866];   // jenis dan pekatnya warna, tanpa terangnya
/* Kain berwarna yang kena sorot cahaya menjadi lebih pucat, tetapi jenis warnanya tetap. 0 = warna lain, 1 = bisa jadi kain (juga abu-abu), 2 = pasti kain. */
function kainPudar(k, ambang) {
    const [a, b] = sumbu(k), pj = Math.hypot(a, b), t0 = Math.max(8, cahaya(k, 0));
    return (d, i) => { const [u, v] = sumbu([d[i], d[i + 1], d[i + 2]]), searah = (u * a + v * b) / pj, miring = Math.abs(u * b - v * a) / pj, t = cahaya(d, i) / t0; if (miring > Math.max(ambang, searah * .3) || searah < -ambang || searah > pj * 1.3 * t + ambang) return 0; return searah > pj * .5 && t > .4 && t < 2.8 ? 2 : 1; };
}
const berwarna = k => Math.max(...k) - Math.min(...k) > cahaya(k, 0) * .3;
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
    // letak di foto produknya, dalam satuan lebar badan kaos: tengah sablon dari puncak kerah, geser dari tengah badan, dan panjang kaosnya
    const b = badan(d, w, h, luar, kain); return { g, kain, rasio: kw / b.lebar, letak: { turun: ((y0 + y1) / 2 - b.atas) / b.lebar, geser: ((x0 + x1) / 2 - b.tengah) / b.lebar, panjang: (b.bawah - b.atas) / b.lebar } };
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
export function gantiKain({ g, rasio, letak }, kain) { const o = buat(g.w, g.h, 4); for (let i = 0; i < g.d.length; i += 4) { const t = g.d[i + 3]; for (let c = 0; c < 3; c++) o.d[i + c] = kain[c] + t * (g.d[i + c] - kain[c]); o.d[i + 3] = t; } return { g: o, kain, rasio, letak }; }
/* apakah desain dari admin memang yang tercetak di foto warna ini? (ada kaos yang warna sablonnya beda di tiap warna kain) */
export function desainSama(D, F) {
    const ra = D.g.h / D.g.w, rb = F.g.h / F.g.w; if (Math.abs(Math.log(ra / rb)) > .12) return false;
    const N = 40, M = Math.max(6, Math.round(N * ra)), a = kabur(ubahUkuran(D.g, N, M), 1.1), b = kabur(ubahUkuran(F.g, N, M), 1.1); let e = 0, n = 0;
    for (let i = 0; i < N * M; i++) { const t = Math.max(a.d[i * 4 + 3], b.d[i * 4 + 3]); n += t; e += t * (Math.abs(a.d[i * 4] - b.d[i * 4]) + Math.abs(a.d[i * 4 + 1] - b.d[i * 4 + 1]) + Math.abs(a.d[i * 4 + 2] - b.d[i * 4 + 2])) / 3; }
    return e / n < 34;
}
/* warna kain di gambar hasil, untuk warna yang belum difoto */
export function kainGambar(rgba, w, h, m) { const v = [[], [], []]; for (let y = 0; y < 512; y += 3) for (let x = 0; x < 384; x += 3) if (m[y * 384 + x] > .95) { const i = ((y * h / 512 | 0) * w + (x * w / 384 | 0)) * 4; for (let c = 0; c < 3; c++) v[c].push(rgba[i + c]); } return v[0].length ? v.map(median) : [128, 128, 128]; }

/* Ukur kaos di gambar hasil dari topengnya, sejajar dengan miringnya sablon. x, y: titik di dada; ux, uy: arah ke kerah (semua dalam piksel topeng 384x512).
   Mengembalikan lebar badan, tengahnya, dan jarak ke ujung bawah kaos kalau kelihatan. */
export function ukurKaos(m, x, y, ux, uy) {
    const G = 384, V = 512, luar = (a, b) => a < 1 || b < 1 || a > G - 2 || b > V - 2, ada = (a, b) => !luar(a, b) && m[Math.round(b) * G + Math.round(a)] > .5, rx = -uy, ry = ux;
    const jalan = (a, b, dx, dy) => { let n = 0, akhir = 0; while (n - akhir < 6) { n++; const p = a + dx * n, q = b + dy * n; if (luar(p, q)) return [akhir, n - akhir < 6]; if (ada(p, q)) akhir = n; } return [akhir, false]; };   // sejauh mana kainnya, dan apakah terpotong tepi foto
    const [bawah, putus] = jalan(x, y, -ux, -uy), l = [];
    for (let t = 0; t < bawah; t += 2) { const a = x - ux * t, b = y - uy * t; if (!ada(a, b)) continue; const [p, u] = jalan(a, b, -rx, -ry), [q, v] = jalan(a, b, rx, ry); l.push([p + q + 1, (q - p) / 2, u || v]); }
    const utuh = l.filter(v => !v[2]).sort((p, q) => p[0] - q[0]); if (utuh.length < 15) return null;
    const q = utuh[utuh.length * .3 | 0][0], dekat = utuh.filter(v => Math.abs(v[0] / q - 1) < .12), lebar = median(dekat.map(v => v[0])); if (dekat.length < utuh.length * .35) return null; const tengah = median(dekat.map(v => v[1]));
    return { lebar, tengah, bawah: putus ? 0 : bawah };
}

// lebar badan kaos (tanpa lengan) di foto produk, diukur sedikit di atas ujung bawahnya
function badan(d, w, h, luar, kain) {
    const terisi = (x, y) => { const i = (y * w + x) * 3; return !luar[y * w + x] && (cahaya(kain, 0) < 200 || Math.min(d[i], d[i + 1], d[i + 2]) < 252); };
    const l = []; for (let y = h * .6 | 0; y < h * .82; y += 6) { let a = w >> 1, b = w >> 1; while (a > 0 && terisi(a - 1, y)) a--; while (b < w - 1 && terisi(b + 1, y)) b++; l.push([b - a, (a + b) / 2]); }
    const lebar = Math.max(w * .3, median(l.map(v => v[0]))), tengah = median(l.map(v => v[1])), x = Math.round(tengah); let atas = 0, bawah = h - 1; while (atas < h * .5 && !(terisi(x, atas) && terisi(x, atas + 3))) atas++; while (bawah > h * .6 && !(terisi(x, bawah) && terisi(x, bawah - 3))) bawah--;
    return { lebar, tengah, atas, bawah };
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

/* Kerah di gambar hasil, dicari dari batas warna kain dan kulit leher (topeng terlalu longgar di situ). x, y: tengah sablon, ux, uy: arah ke atas menurut sablon, tb: setengah tinggi sablon, B: lebar badan.
   Mengembalikan s (tengah kerah, ke samping) dan t (jarak ke tepi dalam kerah depan), atau null kalau lekuk lehernya tidak jelas. */
export function ukurKerah(g, m, x, y, ux, uy, tb, B) {
    const G = 384, V = 512, d = g.d, rx = -uy, ry = ux, v = [[], [], []], di = (a, b) => Math.round(b) * G + Math.round(a), luar = (a, b) => a < 1 || b < 1 || a > G - 2 || b > V - 2;
    for (let q = -B * .4; q <= B * .4; q += 3) for (const t of [tb * 1.12, tb * 1.2, tb * 1.3, tb * 1.45, -tb * 1.15, -tb * 1.3, -tb * 1.5]) { const a = x + rx * q + ux * t, b = y + ry * q + uy * t; if (!luar(a, b) && m[di(a, b)] > .95) for (let c = 0; c < 3; c++) v[c].push(d[di(a, b) * 3 + c]); }
    if (v[0].length < 30) return null; const k = v.map(median), sama = sepertiKain(k, i => d[i * 3], i => d[i * 3 + 1], i => d[i * 3 + 2]), pudar = berwarna(k) && kainPudar(k, 11), hangat = k[0] - k[2], terang = cahaya(k, 0) > 110;
    const kain = i => m[i] > .5 && (terang ? d[i * 3] - d[i * 3 + 2] < hangat + 26 && cahaya(d, i * 3) > cahaya(k, 0) * .5 : sama(i) || (pudar && pudar(d, i * 3) > 1));
    const leher = (a, b) => { let n = 0; for (let t = 4; t <= 9; t++) { if (luar(a + ux * t, b + uy * t)) return false; const j = di(a + ux * t, b + uy * t) * 3; if (d[j] > 40 && d[j] - d[j + 2] > Math.max(14, hangat + 10) && d[j] > d[j + 1] + 4 && d[j + 1] > d[j + 2] - 6) n++; } return n >= 4; };   // di atas tepi kerah depan harus kulit
    const T = [], kulit = [], mulai = tb * 1.08; for (let s = Math.ceil(-B * .5); s <= B * .5; s++) {
        const a = x + rx * s, b = y + ry * s; let n = mulai, akhir = mulai, putus = false; while (n - akhir < 3.5) { n++; const p = a + ux * n, q = b + uy * n; if (luar(p, q)) { putus = true; break; } if (kain(di(p, q))) akhir = n; }
        T.push(putus ? 1e4 : akhir); kulit.push(!putus && leher(a + ux * akhir, b + uy * akhir));
    }
    const n = T.length, H = T.map((_, i) => median(T.slice(Math.max(0, i - 2), i + 3))), R = Math.round(B * .28), puncak = (i, a, b) => { let v = 0; for (let j = Math.max(0, i + a); j <= Math.min(n - 1, i + b); j++) if (H[j] < 9e3) v = Math.max(v, H[j]); return v; };
    let p = -1, dalam = B * .05; for (let i = 0; i < n; i++) { if (H[i] > 9e3 || !kulit[i] || Math.abs(i - n / 2) > B * .3) continue; const v = Math.min(puncak(i, -R, -1), puncak(i, 1, R)) - H[i]; if (v > dalam) { dalam = v; p = i; } }
    if (p < 0) return null;
    // tengah kerah: titik tengah antara sisi kiri dan kanan lekuknya, di beberapa ketinggian
    const tengah = []; for (let h = .15; h <= .8; h += .05) { const batas = H[p] + dalam * h; let a = p, b = p; while (a > 0 && H[a] < batas) a--; while (b < n - 1 && H[b] < batas) b++; tengah.push((a + b) / 2); }
    return { s: Math.ceil(-B * .5) + median(tengah), t: H[p], H };
}

/* Ukuran dan letak sablon mengikuti foto produk: AI kadang menggambarnya terlalu besar atau terlalu turun, terutama kalau badannya miring.
   Yang dibandingkan lebar sablon terhadap lebar kaos yang kelihatan. Selisih kecil dibiarkan, dan kalau kaosnya tidak bisa diukur (terlalu dekat, tertutup), letak dari AI dipakai. */
function tataLetak(r, m, S, tinggi, kecil) {
    const p = r.p, dt = p[1] * p[8] - p[2] * p[7], L = r.lebar / 2, x = r.cx / 2 + (p[6] * p[2] - p[0] * p[8]) / dt * L, y = r.cy / 2 + (p[0] * p[7] - p[6] * p[1]) / dt * L, l = L / Math.sqrt(dt);
    const sudut = (Math.atan2(-p[7], p[8]) + Math.atan2(p[2], p[1])) / 2, lx = Math.hypot(p[7], p[8]) / dt * L, ly = Math.hypot(p[1], p[2]) / dt * L, ux = Math.sin(sudut), uy = -Math.cos(sudut);   // miring dan ukuran sablon AI, tanpa mencongnya
    const o = { x, y, l, sudut, lx, ly, skala: 1, dx: 0, dy: 0 }, k = S.letak && ukurKaos(m, x, y, ux, uy); if (!k) return o;
    const LEKUK = .12, kr = ukurKerah(kecil, m, x, y, ux, uy, l * tinggi / 2, k.lebar), menurutLebar = S.rasio * k.lebar / l;   // LEKUK: dari puncak kerah belakang ke tepi dalam kerah depan
    // badan yang menyerong kelihatan lebih sempit daripada kaosnya; panjang kaosnya (kalau kelihatan utuh) ikut dihitung
    const menurutPanjang = kr && k.bawah ? S.rasio * (kr.t + k.bawah) / (S.letak.panjang - LEKUK) / l : 0, skala = menurutPanjang ? menurutLebar * jepit(menurutPanjang / menurutLebar, .8, 1.6) ** .33 : menurutLebar;
    const salahUkuran = skala < .88 || skala > 1.15, pakai = salahUkuran ? jepit(skala, .5, 1.35) : 1, satuan = pakai * l / S.rasio, geser = Math.abs(S.letak.geser) < .15 ? S.letak.geser : 0;
    // letaknya mengikuti kerah: tepat di bawah tengah kerah, sejauh di foto produk
    const naik = kr ? kr.t - (S.letak.turun - LEKUK) * satuan : l * tinggi / 2 * (1 - pakai), samping = kr ? kr.s + geser * satuan : 0; o.ukur = { menurutLebar, menurutPanjang, skala, naik: naik / k.lebar, samping: samping / k.lebar, B: k.lebar, kr };
    if (!salahUkuran && !(kr && (Math.abs(naik) > k.lebar * .1 || Math.abs(samping) > k.lebar * .06))) return o;
    o.skala = pakai; o.dx = ux * naik - uy * samping; o.dy = uy * naik + ux * samping; return o;
}

/* Sablon yang dipasang harus menutup seluruh sablon buatan AI. Kadang letaknya cocok miring atau menyempit ke sebagian gambar saja, dan sisanya tertinggal di sebelahnya.
   Kalau begitu, r dipindah ke kotak seluruh sablon AI: lurus, tanpa mencong. false: bentuk sablon AI-nya terlalu beda, jangan dipasang.
   shortcut: yang dilihat hanya warna yang jelas beda dari kain; sablon hitam putih tidak diperiksa, tambah cek terang gelap kalau itu juga pernah tertinggal. */
const beda = (d, i, k) => { const a = d[i] - k[0], b = d[i + 1] - k[1], c = d[i + 2] - k[2]; return Math.max(a, b, c) - Math.min(a, b, c) > 45; };
const rentang = a => { a.sort((x, y) => x - y); return [a[a.length * .01 | 0], a[a.length * .99 | 0]]; };
const sumbuPanjang = (x, y) => {
    const n = x.length, p = x.reduce((a, b) => a + b, 0) / n, q = y.reduce((a, b) => a + b, 0) / n; let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { a += (x[i] - p) ** 2; b += (y[i] - q) ** 2; c += (x[i] - p) * (y[i] - q); }
    const d = Math.hypot(a - b, 2 * c); return a + b + d > 1.8 * (a + b - d) ? [Math.atan2(2 * c, a - b) / 2] : null;
};
export function tutupSemua(r, Tk, m, S) {
    const G = Tk.w, V = Tk.h, L = r.lebar / 2, cx = r.cx / 2, cy = r.cy / 2, ry = S.g.h / S.g.w, k = [[], [], []];
    const jauhnya = (x, y) => { const [u, v] = letak(r.p, (x + .5 - cx) / L, (y + .5 - cy) / L); return Math.max(Math.abs(u) - .5, Math.abs(v) - ry / 2); };
    for (let i = 0; i < G * V; i += 3) if (m[i] > .95) for (let c = 0; c < 3; c++) k[c].push(Tk.d[i * 3 + c]);
    if (!k[0].length) return true; const kn = k.map(median), cat = new Uint8Array(G * V); for (let i = 0; i < G * V; i++) cat[i] = m[i] > .9 && beda(Tk.d, i * 3, kn) ? 1 : 0;
    // sablon AI: yang berwarna di tempat terpasang, lalu menjalar ke yang berdekatan
    const a = [], lihat = new Uint8Array(G * V), J = Math.max(3, Math.round(L * .08)); let sisa = 0;
    for (let y = 0; y < V; y++) for (let x = 0; x < G; x++) if (cat[y * G + x] && jauhnya(x, y) < 0) { lihat[y * G + x] = 1; a.push(y * G + x); }
    for (let n = 0; n < a.length; n++) { const x = a[n] % G, y = a[n] / G | 0; for (let v = Math.max(0, y - J); v <= Math.min(V - 1, y + J); v++) for (let u = Math.max(0, x - J); u <= Math.min(G - 1, x + J); u++) { const j = v * G + u; if (cat[j] && !lihat[j]) { lihat[j] = 1; a.push(j); } } }
    for (const i of a) if (jauhnya(i % G, i / G | 0) > .04) sisa++;
    if (sisa < a.length * .02) return true;
    const sx = [], sy = []; for (let y = 0; y < S.g.h; y += 2) for (let x = 0; x < S.g.w; x += 2) { const i = (y * S.g.w + x) * 4; if (S.g.d[i + 3] > .5 && beda(S.g.d, i, S.kain)) { sx.push(x / S.g.w - .5); sy.push(y / S.g.w - ry / 2); } }
    if (sx.length < 50) return true;
    // miringnya dari arah memanjang sablon; sablon yang hampir persegi tidak punya arah, jadi ikut letak yang ditemukan
    const s1 = sumbuPanjang(a.map(i => i % G), a.map(i => i / G | 0)), s2 = sumbuPanjang(sx, sy), p = r.p;
    const awal = Math.atan2(-p[7], p[8]) / 2 + Math.atan2(p[2], p[1]) / 2, sudut = s1 && s2 ? Math.atan(Math.tan(s1[0] - s2[0])) : awal;
    if (Math.abs(sudut - awal) > .3) return false;
    const c = Math.cos(sudut), q = Math.sin(sudut);
    const [x0, x1] = rentang(a.map(i => (i % G) * c + (i / G | 0) * q)), [y0, y1] = rentang(a.map(i => (i / G | 0) * c - (i % G) * q)), [u0, u1] = rentang(sx), [v0, v1] = rentang(sy);
    const l = (x1 - x0) / (u1 - u0), t = (y1 - y0) / (v1 - v0); if (Math.abs(Math.log(l / t)) > .25) return false;
    const X = (x0 + x1) / 2 - (u0 + u1) / 2 * l, Y = (y0 + y1) / 2 - (v0 + v1) / 2 * l;
    r.lebar = l * 2; r.cx = (X * c - Y * q + .5) * 2; r.cy = (X * q + Y * c + .5) * 2; r.p = [0, c, q, 0, 0, 0, 0, -q, c, 0, 0, 0]; return true;
}

/* gambar: RGBA hasil gabungan (w x h), m: topeng kaos 384x512 (1 = kain kaos dari AI), S: siapkanSablon(). Mengubah gambar langsung; mengembalikan { skor, dipasang }.
   Letak dan miringnya dari sablon yang digambar AI, lalu ukuran dan tempatnya dicocokkan dengan foto produk (tataLetak).
   halang: peta 384x512 dari topeng() (1 = tangan atau benda di depan kaos). Kosong untuk jilbab dan jaket: penghalangnya dikira-kira dari warnanya.
   asing: peta 384x512, gambar kaos lama yang masih ikut digambar AI; di luar sablon barunya diganti kain. */
export function pasangSablon(rgba, w, h, m, S, halang, asing, lihat) {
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
    if (!tutupSemua(baik, Tk, m, S)) return { skor: baik.skor, dipasang: false };

    // semua hitungan berikut hanya di kotak sekitar sablon, pada ukuran gambar akhir
    const f = w / 768, L = baik.lebar * f, cx = baik.cx * f, cy = baik.cy * f, ry = S.g.h / S.g.w, tl = tataLetak(baik, m, S, ry, ubahUkuran(penuh, 384, 512)), fm = w / 384, ax = tl.x * fm, ay = tl.y * fm, bx = ax + tl.dx * fm, by = ay + tl.dy * fm; let pindah = !!halang && (tl.skala !== 1 || tl.dx !== 0 || tl.dy !== 0);
    const sisi = Math.hypot(.5, ry / 2) * tl.l * fm + L * .22, sisiB = pindah ? sisi * tl.skala : 0, X0 = pindah ? Math.min(ax - sisi, bx - sisiB) : ax - sisi, X1 = pindah ? Math.max(ax + sisi, bx + sisiB) : ax + sisi, Y0 = pindah ? Math.min(ay - sisi, by - sisiB) : ay - sisi, Y1 = pindah ? Math.max(ay + sisi, by + sisiB) : ay + sisi;
    const x0 = Math.max(0, Math.floor(X0)), y0 = Math.max(0, Math.floor(Y0)), x1 = Math.min(w, Math.ceil(X1)), y1 = Math.min(h, Math.ceil(Y1)), W = x1 - x0, H = y1 - y0, n = W * H;
    const kecilkan = L => { const s = Math.max(1, S.g.w / L); return kabur(s > 1.05 ? ubahUkuran(S.g, Math.round(S.g.w / s), Math.round(S.g.h / s)) : S.g, .45); }, Sk = kecilkan(L), o = [0, 0, 0, 0];
    const P = buat(W, H), A = buat(W, H, 1), K = buat(W, H, 1), I = buat(W, H), J = buat(W, H, 1);
    const taruh = (x, y, i, Sk, P, A, K) => {   // x, y: titik di gambar; hasilnya warna, tebal, dan daerah sablon di titik itu
        const X = (x - cx) / L, Y = (y - cy) / L, q = baik.p, [U, V] = letak(q, X, Y), jauhnya = (a, b) => Math.max(Math.abs(a) - .5, Math.abs(b) - ry / 2);
        if (contoh(Sk, (U + .5) * Sk.w - .5, (V + ry / 2) / ry * Sk.h - .5, o)) { P.d[i * 3] = o[0]; P.d[i * 3 + 1] = o[1]; P.d[i * 3 + 2] = o[2]; A.d[i] = o[3]; }
        K.d[i] = 1 - halus(.1, .15, Math.max(jauhnya(U, V), jauhnya(q[0] + q[1] * X + q[2] * Y, q[6] + q[7] * X + q[8] * Y) - .04));   // bagian lurusnya juga harus dekat, supaya lengkungan tidak terlipat balik di latar
        return jauhnya(U, V);
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, j = ((y + y0) * w + x + x0) * 3; for (let c = 0; c < 3; c++) { I.d[i * 3 + c] = penuh.d[j + c]; P.d[i * 3 + c] = S.kain[c]; }
        J.d[i] = taruh(x + x0 + .5, y + y0 + .5, i, Sk, P, A, K) > -.03 ? 1 : 0;
    }
    const M = buat(W, H, 1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { contoh(topeng, (x + x0 + .5) * 384 / w - .5, (y + y0 + .5) * 512 / h - .5, o); M.d[y * W + x] = o[0]; }
    // sablon di tempat dan ukuran yang benar; hanya kalau tempat lama dan barunya sama-sama tidak tertutup apa pun
    let Pb = P, Ab = A, Kb = K; if (pindah) {
        const Sb = kecilkan(L * tl.skala), P2 = buat(W, H), A2 = buat(W, H, 1), K2 = buat(W, H, 1); for (let i = 0; i < n * 3; i++) P2.d[i] = S.kain[i % 3];
        const c = Math.cos(tl.sudut), q = Math.sin(tl.sudut), lx = tl.lx * fm * tl.skala, ly = tl.ly * fm * tl.skala;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const X = x + x0 + .5 - bx, Y = y + y0 + .5 - by, U = (X * c + Y * q) / lx, V = (Y * c - X * q) / ly, i = y * W + x; K2.d[i] = 1 - halus(.1, .15, Math.max(Math.abs(U) - .5, Math.abs(V) - ry / 2));
            if (contoh(Sb, (U + .5) * Sb.w - .5, (V + ry / 2) / ry * Sb.h - .5, o)) { P2.d[i * 3] = o[0]; P2.d[i * 3 + 1] = o[1]; P2.d[i * 3 + 2] = o[2]; A2.d[i] = o[3]; }
        }
        const bebas = A => { let a = 0, b = 0; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const i = y * W + x; if (!A.d[i]) continue; b += A.d[i]; if (M.d[i] > .9 && !halang[Math.min(511, (y + y0) * 512 / h | 0) * 384 + Math.min(383, (x + x0) * 384 / w | 0)]) a += A.d[i]; } return a / b; };
        if (bebas(A) > .93 && bebas(A2) > .97) { Pb = P2; Ab = A2; Kb = K2; } else pindah = false;
    }

    // kain tanpa sablon: bagian yang tertutup sablon diisi dari kain di sekitarnya
    const u = Math.max(2, L / 230), dekat = kabur(A, u * 1.6), terangKain = cahaya(S.kain, 0) > 110, kn = []; for (let c = 0; c < 3; c++) { const a = []; for (let i = 0; i < n; i += 5) if (dekat.d[i] < .02 && M.d[i] > .98 && K.d[i] > 0) a.push(I.d[i * 3 + c]); kn.push(a.length > 30 ? median(a) : S.kain[c]); }
    const ambang = terangKain ? 20 : 11, sewarna = sepertiKain(kn, i => I.d[i * 3], i => I.d[i * 3 + 1], i => I.d[i * 3 + 2]), pudar = berwarna(kn) && kainPudar(kn, ambang), kainkah = i => sewarna(i) || (pudar && pudar(I.d, i * 3) > 1);
    const boleh = new Uint8Array(n); for (let i = 0; i < n; i++) boleh[i] = dekat.d[i] < .03 && M.d[i] > .9 && kainkah(i) ? 1 : 0;
    const jauh = (k, i) => Math.abs(I.d[i * 3] - k.d[i * 3]) + Math.abs(I.d[i * 3 + 1] - k.d[i * 3 + 1]) + Math.abs(I.d[i * 3 + 2] - k.d[i * 3 + 2]);
    let kain = isiKain(I, i => boleh[i], kn); const huruf = buat(W, H, 1); for (let i = 0; i < n; i++) huruf.d[i] = jauh(kain, i) > (terangKain ? 42 : 60) && !kainkah(i) ? 1 : 0;   // sisa huruf AI beserta tepinya jangan ikut dianggap kain
    const tepiHuruf = kabur(huruf, u * 1.8); kain = isiKain(I, i => boleh[i] && tepiHuruf.d[i] < .02, kn); const bintik = bintikKain(rgba, w, h, i => m[i] > .95), warnaLain = buat(W, H, 1);   // bekas berwarna di sekitar sablon AI, walau samar
    if (halang) {
        const Ih = kabur(I, 1), Kh = kabur(kain, L * .03);
        for (let i = 0; i < n; i++) { if (pudar) { warnaLain.d[i] = pudar(Ih.d, i * 3) ? 0 : 1; continue; } const a = Ih.d[i * 3] - Kh.d[i * 3], b = Ih.d[i * 3 + 1] - Kh.d[i * 3 + 1], c = Ih.d[i * 3 + 2] - Kh.d[i * 3 + 2]; warnaLain.d[i] = Math.max(a, b, c) - Math.min(a, b, c) > ambang ? 1 : 0; }
    }
    const bekas = kabur(warnaLain, u);
    let tutup = null; if (pindah) { tutup = kabur(A, u * 3); kain = sambungKain(I, i => tutup.d[i] < .01 && boleh[i] && tepiHuruf.d[i] < .02 && bekas.d[i] < .05, kain); }   // seluruh sablon AI hilang, jadi lipatan di sekitarnya harus menyambung

    // warna sablon mengikuti kain di gambar: kain terang dikali bayangannya, kain gelap ditambah selisih warnanya
    const [gg] = baik.terang, kuat = gg.map(v => jepit(v, .5, 1.08)), T1 = buat(W, H, 1), T2 = buat(W, H, 1);
    for (let i = 0; i < n; i++) { const b = K.d[i] * M.d[i]; T1.d[i] = b * Math.max(0, cahaya(I.d, i * 3) - cahaya(kain.d, i * 3)); T2.d[i] = b * Math.max(0, cahaya(P.d, i * 3) - cahaya(S.kain, 0)) * cahaya(kuat, 0); }
    const g1 = kabur(T1, L * .08), g2 = kabur(T2, L * .08); if (pindah) { let a = 0, b = 0; for (let i = 0; i < n; i++) { a += T1.d[i]; b += T2.d[i]; } g1.d.fill(a / n); g2.d.fill(b / n); }
    const warna = (i, c, dasarnya) => { const a = Ab.d[i]; if (terangKain) return dasarnya * (1 - a) + a * Pb.d[i * 3 + c] * Math.pow(kain.d[i * 3 + c] / Math.max(40, S.kain[c]), .7); return dasarnya + a * kuat[c] * jepit((g1.d[i] + 3) / (g2.d[i] + 3), .8, 1.15) * (Pb.d[i * 3 + c] - S.kain[c]); };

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
    let tampak = 0, luas = 0; const hitungTampak = V => { tampak = luas = 0; for (let y = 0; y < kh; y++) for (let x = 0; x < kw; x++) { const a = A.d[Math.min(H - 1, (y + .5) * kc | 0) * W + Math.min(W - 1, (x + .5) * kc | 0)]; luas += a; tampak += a * V.d[y * kw + x]; } return tampak / luas; };
    const Vt = buat(kw, kh, 1); if (halang) for (let y = 0; y < kh; y++) for (let x = 0; x < kw; x++) Vt.d[y * kw + x] = halang[Math.min(511, ((y + .5) * kc + y0) * 512 / h | 0) * 384 + Math.min(383, ((x + .5) * kc + x0) * 384 / w | 0)] ? 0 : 1;
    if (halang && hitungTampak(Vt) > .6) Vs.d.set(Vt.d); else buangBercak(Vs, kw * kh * .012, kulit, ubahUkuran(J, kw, kh));   // peta yang menutupi hampir seluruh sablon berarti salah
    const Vh = kabur(Vs, .8), o1 = [0]; hitungTampak(Vs);
    if (tampak < luas * .45) return { skor: baik.skor, dipasang: false, tampak: tampak / luas };
    if (pindah) {   // sablon AI ditutup kain dulu, baru sablon aslinya dipasang di tempat yang benar
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const i = y * W + x, b = Kb.d[i] * halus(.3, .9, M.d[i]), e = K.d[i] * halus(.3, .9, M.d[i]) * Math.max(halus(.012, .05, tutup.d[i]), halus(.02, .08, tepiHuruf.d[i]) * halus(8, 22, jauh(kain, i)), halus(.05, .3, bekas.d[i])), j = ((y + y0) * w + x + x0) * 4; if (!b && !e) continue; const g = bintik(x, y) * e;
            for (let c = 0; c < 3; c++) { const dasarnya = I.d[i * 3 + c] * (1 - e) + kain.d[i * 3 + c] * e + g; rgba[j + c] = jepit(dasarnya * (1 - b) + b * warna(i, c, dasarnya), 0, 255); }
        }
        tampak = luas = 1;
    } else { tampak = luas = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x; if (!K.d[i]) continue; contoh(Vh, jepit((x + .5) / kc - .5, 0, kw - 1), jepit((y + .5) / kc - .5, 0, kh - 1), o1);
        const b = K.d[i] * o1[0] * halus(.3, .9, M.d[i]), j = ((y + y0) * w + x + x0) * 4; luas += A.d[i]; tampak += A.d[i] * b; if (lihat) lihat[(y + y0) * w + x + x0] = b;
        // di luar sablon dan di luar sisa sablon AI, kain buatan AI dipertahankan supaya lipatannya tetap ada
        const sisaAI = Math.max(halus(.02, .08, Math.max(dekat.d[i], tepiHuruf.d[i])) * halus(8, 22, jauh(kain, i)), halus(.05, .3, bekas.d[i])), g = sisaAI ? bintik(x, y) * sisaAI : 0;
        for (let c = 0; c < 3; c++) { const dasarnya = I.d[i * 3 + c] * (1 - sisaAI) + kain.d[i * 3 + c] * sisaAI + g; rgba[j + c] = jepit(I.d[i * 3 + c] * (1 - b) + b * warna(i, c, dasarnya), 0, 255); }
    } }
    const dekatB = pindah ? kabur(Ab, u * 1.6) : dekat;
    if (halang || (asing && asing.includes(1))) rapikanKain(rgba, w, h, m, asing, halang, kn, S.kainAsli, (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1 ? jepit(dekatB.d[(y - y0) * W + x - x0] * 12, 0, 1) : 0);
    return { skor: baik.skor, dipasang: true, tampak: tampak / luas, lebar: baik.lebar, ukuran: pindah ? tl.skala : 1, tl };
}
/* Kain di luar sablon: gambar kaos lama (asing) diisi kain di sekitarnya, lalu bekas berwarna dihilangkan. Kaosnya satu warna, jadi yang boleh berubah hanya terangnya. */
function rapikanKain(rgba, w, h, m, asing, halang, kn, asli, sablon) {
    const G = 384, V = 512, n = G * V, k = ubahUkuran(dariRGBA(rgba, w, h), G, V), A = buat(G, V, 1), D = buat(G, V, 1), kainkah = sepertiKain(kn, i => k.d[i * 3], i => k.d[i * 3 + 1], i => k.d[i * 3 + 2]), dekat = new Float32Array(n), kx = w / G, ky = h / V;
    for (let i = 0; i < n; i++) { A.d[i] = asing && asing[i] === 1 ? 1 : 0; dekat[i] = sablon((i % G + .5) * kx | 0, ((i / G | 0) + .5) * ky | 0); D.d[i] = m[i] > .9 && kainkah(i) && !(halang && halang[i]) && !dekat[i] ? 1 : 0; }
    const L1 = kabur(A, 2.5), kain = isiKain(k, i => L1.d[i] < .02 && D.d[i], kn), rata = kabur(kain, 9), polos = kabur(D, 1.2), o = [0, 0, 0], r = [0, 0, 0], q = [0], p = [0], bintik = bintikKain(rgba, w, h, i => D.d[i]);
    // kain berwarna: AI kadang menggeser warnanya (marun jadi merah muda); diputar ke warna kain di foto produk, satu sudut untuk seluruh kaos supaya tidak belang
    const warnaWarni = berwarna(kn), [a1, a2] = asli ? sumbu(asli) : [0, 0], [b1, b2] = sumbu(kn), kuat = asli && Math.hypot(a1, a2) > cahaya(asli, 0) * .25 && Math.hypot(b1, b2) > cahaya(kn, 0) * .2;
    let sudut = kuat ? Math.atan2(a1 * b2 - a2 * b1, a1 * b1 + a2 * b2) : 0; sudut = Math.abs(sudut) > 1 ? 0 : jepit(sudut * .85, -.45, .45); const co = Math.cos(sudut), si = Math.sin(sudut);
    const putar = r => { const [u, v] = sumbu(r), p = u * co + v * si, q = v * co - u * si, t = cahaya(r, 0), g = q / 1.732 - p / 3, b = -q / 1.732 - p / 3, k = [p * 2 / 3, g, b], s = t - cahaya(k, 0); for (let e = 0; e < 3; e++) r[e] = Math.max(0, k[e] + s); };
    const mk = { w: G, h: V, k: 1, d: m }, r2 = [0, 0, 0]; let y0 = V, y1 = 0; for (let i = 0; i < n; i++) if (D.d[i] || A.d[i] || (sudut && m[i] > .5)) { y0 = Math.min(y0, i / G | 0); y1 = i / G | 0; }
    for (let y = Math.max(0, (y0 - 2) * ky | 0); y < Math.min(h, (y1 + 3) * ky); y++) for (let x = 0; x < w; x++) {
        const X = jepit((x + .5) / kx - .5, 0, G - 1), Y = jepit((y + .5) / ky - .5, 0, V - 1), s = 1 - sablon(x, y); if (!s) continue; contoh(L1, X, Y, q); contoh(polos, X, Y, p);
        const j = (y * w + x) * 4, b = halus(.05, .3, q[0]) * s, c = halang ? halus(.5, .95, p[0]) * s : 0;
        if (sudut && (contoh(mk, X, Y, r), r[0] > .02)) {   // semua kain sewarna, juga yang sangat terang; kulit dan benda lain yang warnanya jauh tidak ikut
            for (let e = 0; e < 3; e++) r2[e] = rgba[j + e]; const [u, v] = sumbu(r2), l = Math.hypot(u, v) * Math.hypot(b1, b2), t = l > 40 ? r[0] * s * halus(.87, .95, (u * b1 + v * b2) / l) : 0; if (t) { putar(r2); for (let e = 0; e < 3; e++) rgba[j + e] = jepit(rgba[j + e] * (1 - t) + t * r2[e], 0, 255); }
        }
        if (!b && !c) continue;
        if (c) { contoh(rata, X, Y, r); if (sudut) putar(r); const t = cahaya(rgba, j), f = cahaya(r, 0), z = f > 110 || warnaWarni ? t / Math.max(8, f) : 0; for (let e = 0; e < 3; e++) rgba[j + e] = jepit(rgba[j + e] * (1 - c) + c * (z ? r[e] * z : r[e] + t - f), 0, 255); }
        if (b) { contoh(kain, X, Y, o); if (sudut) putar(o); const g = bintik(x, y); for (let e = 0; e < 3; e++) rgba[j + e] = jepit(rgba[j + e] * (1 - b) + b * (o[e] + g), 0, 255); }
    }
}
/* Bintik halus seperti kain di fotonya, supaya bagian yang diisi tidak tampak rata. */
function bintikKain(rgba, w, h, boleh) {
    let s = 0, n = 0; for (let y = 2; y < h - 2; y += 5) for (let x = 2; x < w - 2; x += 5) { if (!boleh((y * 512 / h | 0) * 384 + (x * 384 / w | 0))) continue; const j = (y * w + x) * 4, v = Math.abs(cahaya(rgba, j) - (cahaya(rgba, j - 8) + cahaya(rgba, j + 8) + cahaya(rgba, j - 8 * w) + cahaya(rgba, j + 8 * w)) / 4); if (v < 12) { s += v; n++; } }
    const kuat = Math.min(5, n ? s / n * 2.2 : 1), acak = (x, y) => { let t = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; t = Math.imul(t ^ t >>> 13, 1274126177); return ((t ^ t >>> 16) >>> 0) / 4294967296 - .5; };
    return (x, y) => (acak(x, y) + (acak(x >> 1, y >> 1) + acak(x + 1 >> 1, y + 1 >> 1)) * .7) * kuat;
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
/* Lubang besar diisi dengan peralihan halus dari semua tepinya (persamaan Laplace di gambar kecil), supaya terang dan lipatannya menyambung. */
function sambungKain(I, boleh, awal) {
    const s = Math.max(1, Math.max(I.w, I.h) / 170), w = Math.round(I.w / s), h = Math.round(I.h / s), B = buat(I.w, I.h, 4); for (let i = 0; i < I.w * I.h; i++) if (boleh(i)) { for (let c = 0; c < 3; c++) B.d[i * 4 + c] = I.d[i * 3 + c]; B.d[i * 4 + 3] = 1; }
    const b = ubahUkuran(B, w, h), o = ubahUkuran(awal, w, h), tetap = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) { const v = b.d[i * 4 + 3]; if (v > .4) { tetap[i] = 1; for (let c = 0; c < 3; c++) o.d[i * 3 + c] = b.d[i * 4 + c] / v; } }
    for (let u = 0; u < 260; u++) for (let y = 0; y < h; y++) for (let x = (y + u) & 1; x < w; x += 2) { const i = y * w + x; if (tetap[i]) continue; const a = (x ? i - 1 : i + 1) * 3, e = (x < w - 1 ? i + 1 : i - 1) * 3, f = (y ? i - w : i + w) * 3, g = (y < h - 1 ? i + w : i - w) * 3; for (let c = 0; c < 3; c++) o.d[i * 3 + c] += 1.85 * ((o.d[a + c] + o.d[e + c] + o.d[f + c] + o.d[g + c]) / 4 - o.d[i * 3 + c]); }
    return ubahUkuran(o, I.w, I.h);
}
function isiKain(I, boleh, kn) {   // isi lubang dari kasar ke halus
    const { w, h } = I; let g = buat(w, h, 4); for (let i = 0; i < w * h; i++) if (boleh(i)) { g.d[i * 4] = I.d[i * 3]; g.d[i * 4 + 1] = I.d[i * 3 + 1]; g.d[i * 4 + 2] = I.d[i * 3 + 2]; g.d[i * 4 + 3] = 1; }
    const tingkat = [g]; while (Math.min(g.w, g.h) > 3) { g = ubahUkuran(g, Math.ceil(g.w / 2), Math.ceil(g.h / 2)); tingkat.push(g); }
    let atas = buat(g.w, g.h); for (let i = 0; i < g.w * g.h; i++) for (let c = 0; c < 3; c++) atas.d[i * 3 + c] = g.d[i * 4 + 3] > .001 ? g.d[i * 4 + c] / g.d[i * 4 + 3] : kn[c];
    for (let t = tingkat.length - 2; t >= 0; t--) { const q = tingkat[t], b = kabur(ubahUkuran(atas, q.w, q.h), .8); for (let i = 0; i < q.w * q.h; i++) { const v = q.d[i * 4 + 3], s = Math.min(1, v * 1.5); if (v > .001) for (let c = 0; c < 3; c++) b.d[i * 3 + c] = b.d[i * 3 + c] * (1 - s) + q.d[i * 4 + c] / v * s; } atas = b; }
    return atas;
}
