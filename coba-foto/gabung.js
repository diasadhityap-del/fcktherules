/* Menempelkan hasil AI ke foto asli: hanya kaosnya (dan yang memang berubah karena kaos itu) yang diambil dari AI,
   wajah dan latar tetap piksel foto asli. Semua dihitung di HP pembeli.
   Mode 'tertutup' (berhijab): lengan yang tertutup di foto asli tidak pernah menjadi terbuka. */
const L = 384, T = 512, N = L * T;

function kabur(a, r) {   // rata-rata kotak, dua arah
    const b = new Float32Array(N), n = 2 * r + 1;
    for (let y = 0; y < T; y++) { let s = 0; const o = y * L; for (let x = -r; x <= r; x++) s += a[o + Math.min(L - 1, Math.max(0, x))]; for (let x = 0; x < L; x++) { b[o + x] = s / n; s += a[o + Math.min(L - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    const c = new Float32Array(N);
    for (let x = 0; x < L; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[Math.min(T - 1, Math.max(0, y)) * L + x]; for (let y = 0; y < T; y++) { c[y * L + x] = s / n; s += b[Math.min(T - 1, y + r + 1) * L + x] - b[Math.max(0, y - r) * L + x]; } }
    return c;
}
const lebarkan = (m, r) => { const k = kabur(m, r), o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = k[i] > 1e-4 ? 1 : 0; return o; };
const susutkan = (m, r) => { const k = kabur(m, r), o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = k[i] > .9999 ? 1 : 0; return o; };
function bagian(m) {   // nomor kelompok piksel yang tersambung, beserta luasnya
    const id = new Int32Array(N), luas = [0], antre = new Int32Array(N);
    for (let s = 0; s < N; s++) {
        if (!m[s] || id[s]) continue;
        const n = luas.length; let a = 0, b = 0; antre[b++] = s; id[s] = n;
        while (a < b) { const i = antre[a++], x = i % L; for (const j of [x ? i - 1 : -1, x < L - 1 ? i + 1 : -1, i - L, i + L]) if (j >= 0 && j < N && m[j] && !id[j]) { id[j] = n; antre[b++] = j; } }
        luas.push(b);
    }
    return { id, luas };
}
function tutupLubang(m, maks = .06) {   // lubang di dalam kaos (misalnya sablon atau bagian yang kebetulan sama) ikut kaos; tepi bawah dianggap badan yang terpotong
    const luar = new Float32Array(N); for (let i = 0; i < N; i++) luar[i] = m[i] ? 0 : 1;
    const { id, luas } = bagian(luar), tepi = new Set();
    for (let x = 0; x < L; x++) tepi.add(id[x]); for (let y = 0; y < T; y++) { tepi.add(id[y * L]); tepi.add(id[y * L + L - 1]); }
    for (let i = 0; i < N; i++) if (id[i] && !tepi.has(id[i]) && luas[id[i]] < N * maks) m[i] = 1;
}

/* asli, hasil: data RGBA 384x512. Mengembalikan topeng 0..1 (1 = ambil dari hasil AI) dan geseran hasil terhadap foto asli. */
export function topeng(asli, hasil, { tertutup = false, jaket = false, wajah = null, kain = null } = {}) {
    // hasil AI kadang bergeser 1-2 piksel dari foto asli
    const abu = d => { const g = new Float32Array(N); for (let i = 0; i < N; i++) g[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]; return g; };
    const ga = abu(asli), gh = abu(hasil); let geser = [0, 0], baik = 1e9;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        let s = 0, n = 0;
        for (let y = 6; y < T - 6; y += 3) for (let x = 6; x < L - 6; x += 3) { const v = Math.abs(ga[y * L + x] - gh[(y + dy) * L + x + dx]); s += v < 30 ? v : 30; n++; }
        s = s / n + .02 * (Math.abs(dx) + Math.abs(dy)); if (s < baik) { baik = s; geser = [dx, dy]; }
    }
    const [gx, gy] = geser, H = new Float32Array(N * 3), A = new Float32Array(N * 3), beda = new Float32Array(N);
    for (let c = 0; c < 3; c++) {
        const a = new Float32Array(N), h = new Float32Array(N);
        for (let y = 0; y < T; y++) for (let x = 0; x < L; x++) { a[y * L + x] = asli[(y * L + x) * 4 + c]; h[y * L + x] = hasil[(Math.min(T - 1, Math.max(0, y + gy)) * L + Math.min(L - 1, Math.max(0, x + gx))) * 4 + c]; }
        const ka = kabur(a, 1), kh = kabur(h, 1); A.set(ka, c * N); H.set(kh, c * N);
        for (let i = 0; i < N; i++) beda[i] = Math.max(beda[i], Math.abs(ka[i] - kh[i]));
    }
    const m = new Float32Array(N);
    const lemah = new Float32Array(N); for (let i = 0; i < N; i++) lemah[i] = beda[i] > 16 ? 1 : 0;
    const { id, luas } = bagian(lebarkan(susutkan(lemah, 1), 1)), kuat = new Float32Array(luas.length);
    for (let i = 0; i < N; i++) if (id[i] && beda[i] > 42) kuat[id[i]]++;
    for (let i = 0; i < N; i++) { const n = id[i]; m[i] = n && luas[n] > N * .004 && kuat[n] > luas[n] * .12 ? 1 : 0; }
    let r = susutkan(lebarkan(m, 5), 5); tutupLubang(r); r = lebarkan(r, 3);
    const seluruh = seluruhKaos(r, A, H, beda, wajah, kain, jaket);
    const terbuka = tertutup ? kembalikanLengan(r, A, H, beda, wajah) : 0;
    return { m: kabur(kabur(r, 2), 1), asing: seluruh && seluruh.asing, halang: seluruh && seluruh.halang, geser, terbuka, luas: r.reduce((a, b) => a + b, 0) / N };
}

/* Kaos lama yang warnanya mirip kaos baru hampir tidak berbeda, jadi sebagian kaos lama (beserta gambarnya) bisa lolos. Karena itu seluruh kaos baru dicari
   dari warna kainnya di hasil AI: mulai dari dada, menjalar sampai tepi kaos, lalu lubangnya (sablon) ditutup. r ikut diperluas.
   asing: 1 = gambar kaos lama yang masih ikut digambar AI, 3 = bercak gelap yang tidak ada di foto asli. halang: tangan, rambut, atau benda lain di depan kaos. */
function seluruhKaos(r, A, H, beda, wajah, kain, jaket) {
    let x0, x1, y0, y1, dagu, badan; const ada = wajah && wajah.length === 4 && wajah[2] > wajah[0];
    if (ada) { const l = (wajah[3] - wajah[1]) * L / 1000, t = (wajah[2] - wajah[0]) * T / 1000, cx = (wajah[1] + wajah[3]) * L / 2000; dagu = wajah[2] * T / 1000; x0 = cx - l * .9; x1 = cx + l * .9; y0 = dagu + t * .35; y1 = dagu + t * 1.9; badan = [cx - l * 1.5, cx + l * 1.5]; }
    else { let n = 0, sx = 0, sy = 0, a = T; for (let i = 0; i < N; i++) if (r[i]) { n++; sx += i % L; sy += i / L | 0; a = Math.min(a, i / L | 0); } if (!n) return null; sx /= n; sy /= n; dagu = a; x0 = sx - 60; x1 = sx + 60; y0 = sy - 60; y1 = sy + 80; badan = [x0, x1]; }
    x0 = Math.max(4, x0 | 0); x1 = Math.min(L - 4, x1 | 0); y0 = Math.max(4, y0 | 0); y1 = Math.min(T - 2, y1 | 0); if (y1 - y0 < 24 || x1 - x0 < 24) return null;
    // warna kain di dada: yang paling banyak, dan kalau warna produknya diketahui, yang terang gelapnya sejalan
    const at = (i, c) => H[c * N + i], kotak = new Map(), sah = i => !kain || Math.abs((at(i, 0) + at(i, 1) + at(i, 2)) / 3 - (kain[0] + kain[1] + kain[2]) / 3) < 110;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = y * L + x; if (!sah(i)) continue; const k = (at(i, 0) >> 5) * 64 + (at(i, 1) >> 5) * 8 + (at(i, 2) >> 5); if (!kotak.has(k)) kotak.set(k, []); kotak.get(k).push(i); }
    const isi = [...kotak.values()].sort((a, b) => b.length - a.length)[0]; if (!isi || isi.length < 60) return null;
    const k = [0, 1, 2].map(c => { const v = isi.map(i => at(i, c)).sort((a, b) => a - b); return v[v.length >> 1]; }), mirip = sepertiKain(k, i => at(i, 0), i => at(i, 1), i => at(i, 2));
    const kainnya = new Uint8Array(N), jalan = new Uint8Array(N); for (let i = 0; i < N; i++) kainnya[i] = mirip(i) ? 1 : 0;
    for (let y = Math.max(1, dagu | 0); y < T; y++) for (let x = 1; x < L - 1; x++) { const i = y * L + x, b = y < T - 1 ? i + L : i; if (!kainnya[i]) continue; let g = 0; for (let c = 0; c < 3; c++) g = Math.max(g, Math.abs(at(i + 1, c) - at(i - 1, c)), Math.abs(at(b, c) - at(i - L, c))); jalan[i] = g < 22 ? 1 : 0; }
    const f = new Float32Array(N), a = []; for (const i of isi) if (jalan[i] && !f[i]) { f[i] = 1; a.push(i); }
    for (let q = 0; q < a.length; q++) { const i = a[q], x = i % L; for (const j of [x ? i - 1 : -1, x < L - 1 ? i + 1 : -1, i - L, i + L]) if (j >= 0 && j < N && jalan[j] && !f[j]) { f[j] = 1; a.push(j); } }
    const penuh = lebarkan(f, 2); for (let i = 0; i < N; i++) if (penuh[i] && !kainnya[i]) penuh[i] = 0;   // tepi kain ikut, tetapi tidak melewati batas warnanya
    const tutup = susutkan(lebarkan(penuh, 4), 4); tutupLubang(tutup, .14);
    // tembok yang sewarna kaos ikut terjalar (terlihat di kiri kanan leher): perluasannya dibatasi di antara tepi kaos yang memang berubah
    let bocor = !ada; if (ada) { const l = (wajah[3] - wajah[1]) * L / 1000, t = (wajah[2] - wajah[0]) * T / 1000, cx = (badan[0] + badan[1]) / 2; let n = 0, s = 0; for (let y = dagu | 0; y < Math.min(T, dagu + t * .15); y++) for (let x = 0; x < L; x++) if (Math.abs(x - cx) > l) { n++; s += tutup[y * L + x]; } bocor = s > n * .1; }
    if (bocor) {
        const b = bagian(r); let u = 0; for (let j = 1; j < b.luas.length; j++) if (!u || b.luas[j] > b.luas[u]) u = j;
        for (let y = 0; y < T; y++) { let p = L, q = -1; for (let x = 0; x < L; x++) if (u && b.id[y * L + x] === u) { if (x < p) p = x; q = x; } for (let x = 0; x < L; x++) if (x < p || x > q) tutup[y * L + x] = 0; }
    }
    if (!jaket) for (let i = 0; i < N; i++) if (tutup[i]) r[i] = 1;
    // benda di dalam kaos yang bukan kain: sablon dikelilingi kain, sedangkan tangan, rambut, atau tali tas tersambung ke luar kaos
    const bukan = new Float32Array(N), kulit = new Float32Array(N), asing = new Uint8Array(N), halang = new Uint8Array(N), warnaKulit = i => { const p = at(i, 0), g = at(i, 1), b = at(i, 2); return p > 70 && p > g + 11 && g > b - 2 && p - b > 24 && p - b < 125 && p - g < 80; };
    for (let i = 0; i < N; i++) if (i / L > dagu && !kainnya[i]) { if (warnaKulit(i)) kulit[i] = 1; else bukan[i] = 1; }
    const kl = bagian(kulit), sentuh = kl.luas.map(() => 0); for (let i = 0; i < N; i++) if (kl.id[i] && !tutup[i]) sentuh[kl.id[i]] = 1; for (let i = 0; i < N; i++) if (kl.id[i]) { if (sentuh[kl.id[i]] && kl.luas[kl.id[i]] > 60) halang[i] = 1; else bukan[i] = 1; }
    // yang tidak berubah dari foto asli: kalau tersambung ke luar kaos berarti benda di depannya, kalau terkurung kain berarti gambar kaos lama
    const { id, luas } = bagian(lebarkan(bukan, 1)), data = luas.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < N; i++) { const d = data[id[i]]; if (!id[i]) continue; if ((!tutup[i] && !halang[i]) || i % L < 2 || i % L > L - 3) d[0]++; if (bukan[i]) { d[1]++; if (beda[i] < 26) d[2]++; if (Math.abs(at(i, 0) - k[0]) + Math.abs(at(i, 1) - k[1]) + Math.abs(at(i, 2) - k[2]) > 150) d[3]++; } }
    for (let i = 0; i < N; i++) { const n = id[i], d = data[n]; if (!n || halang[i] || luas[n] < 40 || d[2] < d[1] * .55) continue; if (d[0] > 3) { if (bukan[i]) halang[i] = 1; } else if (d[3] > d[1] * .25 && i % L > badan[0] && i % L < badan[1]) asing[i] = 1; }
    // bagian gambar lama yang gelap atau samar ikut: menjalar dari yang sudah pasti, selama sama dengan foto aslinya dan tidak serata kain
    const g = [0, 1, 2].map(c => kabur(H.subarray(c * N, c * N + N), 9)), tidakRata = i => { let v = 0; for (let c = 0; c < 3; c++) v += Math.abs(at(i, c) - g[c][i]); return v; }, b = [], jauh = new Uint8Array(N); for (let i = 0; i < N; i++) if (asing[i]) b.push(i);
    if (b.length) { const kasar = new Float32Array(N); for (let i = 0; i < N; i++) kasar[i] = tutup[i] && !halang[i] && beda[i] < 26 && (tidakRata(i) > 16 || !kainnya[i]) ? 1 : 0; const boleh = lebarkan(kasar, 2);
        for (let q = 0; q < b.length; q++) { const i = b[q], x = i % L; if (jauh[i] > 60) continue; for (const j of [x ? i - 1 : -1, x < L - 1 ? i + 1 : -1, i - L, i + L]) if (j >= 0 && j < N && boleh[j] && tutup[j] && !halang[j] && !asing[j] && j % L > badan[0] && j % L < badan[1]) { asing[j] = 1; jauh[j] = jauh[i] + 1; b.push(j); } } }
    // garis tipis terang dari gambar lama di dada kaos gelap: lebih terang dari kedua sisinya, dan ada juga di foto asli
    if (ada && k[0] + k[1] + k[2] < 270) {
        const l = (wajah[3] - wajah[1]) * L / 1000, t = (wajah[2] - wajah[0]) * T / 1000, cx = (badan[0] + badan[1]) / 2, terang = D => { const o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = D[i] + D[N + i] + D[2 * N + i]; return o; }, th = terang(H), ta = terang(A);
        const punggung = (D, i) => { let v = 0; for (const d of [3, 3 * L, 3 * L + 3, 3 * L - 3]) v = Math.max(v, Math.min(D[i] - D[i - d], D[i] - D[i + d])); return v; }, garis = new Float32Array(N), inti = new Uint8Array(N);
        for (let y = Math.max(4, dagu + t * .45 | 0); y < Math.min(T - 4, dagu + t * 1.7); y++) for (let x = Math.max(4, cx - l * 1.05 | 0); x < Math.min(L - 4, cx + l * 1.05); x++) { const i = y * L + x; if (!tutup[i] || halang[i] || beda[i] > 26) continue; const v = punggung(th, i); if (v < 9 || Math.max(punggung(ta, i), punggung(ta, i - 1), punggung(ta, i + 1), punggung(ta, i - L), punggung(ta, i + L)) < 7) continue; garis[i] = 1; inti[i] = v > 18 ? 1 : 0; }
        const { id, luas } = bagian(lebarkan(garis, 1)), s = luas.map(() => [L, 0, T, 0, 0, 0]), buang = new Float32Array(N); for (let i = 0; i < N; i++) if (id[i] && garis[i]) { const d = s[id[i]], x = i % L, y = i / L | 0; d[0] = Math.min(d[0], x); d[1] = Math.max(d[1], x); d[2] = Math.min(d[2], y); d[3] = Math.max(d[3], y); d[4] += inti[i]; d[5]++; }
        for (let i = 0; i < N; i++) if (id[i] && garis[i]) { const d = s[id[i]], p = Math.max(d[1] - d[0], d[3] - d[2]); if (p > 13 && d[4] > 5 && d[5] < p * 5) buang[i] = 1; } const lebar = lebarkan(buang, 2); for (let i = 0; i < N; i++) if (lebar[i] && !halang[i]) asing[i] = 1;
    }
    // bercak gelap buatan AI: gumpalan yang jauh lebih gelap dari kain sekitarnya, padahal di foto asli tidak ada bayangan di situ; lipatan kain bentuknya memanjang, jadi tidak ikut
    {
        const l = i => H[i] + H[N + i] + H[2 * N + i] + 20, la = i => A[i] + A[N + i] + A[2 * N + i] + 20, w = new Float32Array(N), wh = new Float32Array(N), wa = new Float32Array(N); for (let i = 0; i < N; i++) if (tutup[i] && kainnya[i] && !halang[i]) { w[i] = 1; wh[i] = l(i); wa[i] = la(i); }
        const kw = kabur(w, 22), kh = kabur(wh, 22), ka = kabur(wa, 22), gelap = new Float32Array(N); for (let i = 0; i < N; i++) gelap[i] = w[i] && i % L > badan[0] && i % L < badan[1] && l(i) < kh[i] / kw[i] * .66 && l(i) < kh[i] / kw[i] - 42 ? 1 : 0;
        const { id, luas } = bagian(lebarkan(susutkan(gelap, 1), 1)), s = luas.map(() => 0), b = luas.map(() => [L, 0, T, 0]); for (let i = 0; i < N; i++) if (id[i]) { const d = b[id[i]], x = i % L, y = i / L | 0; d[0] = Math.min(d[0], x); d[1] = Math.max(d[1], x); d[2] = Math.min(d[2], y); d[3] = Math.max(d[3], y); if (w[i]) s[id[i]] += la(i) / (ka[i] / kw[i]); }
        const gumpal = n => { const p = b[n][1] - b[n][0] + 1, q = b[n][3] - b[n][2] + 1; return luas[n] > p * q * .42 && Math.max(p, q) < Math.min(p, q) * 2.6; };
        const buang = new Float32Array(N); for (let i = 0; i < N; i++) { const n = id[i]; if (n && luas[n] > 90 && luas[n] < N * .02 && s[n] > luas[n] * .84 && gumpal(n)) buang[i] = 1; } const lebar = lebarkan(buang, 3); for (let i = 0; i < N; i++) if (lebar[i] && tutup[i] && !halang[i] && !asing[i]) asing[i] = 3;
    }
    return { asing, halang, kain: k };
}
/* Kain satu warna yang terkena terang dan bayangan: perbandingan merah, hijau, biru tetap, hanya terangnya yang berubah. */
export function sepertiKain(k, R, G, B) {
    const j = k[0] + k[1] + k[2] + 60, a = (k[0] + 20) / j, b = (k[1] + 20) / j, c = (k[2] + 20) / j, atas = j < 330 ? Math.min(2.7, 420 / j) : 1.4, bawah = j < 330 ? .35 : .45;
    return i => { const r = R(i), g = G(i), l = B(i), t = r + g + l + 60, q = t / j; if (j < 330 && t < j && Math.max(r, g, l) - Math.min(r, g, l) < 16) return true; return q > bawah && q < atas && Math.abs((r + 20) / t - a) + Math.abs((g + 20) / t - b) + Math.abs((l + 20) / t - c) < .085; };
}

/* Kulit yang baru terbuka di hasil AI (lengan) diganti lagi dengan foto asli, yaitu lengan bajunya sendiri.
   Warna kulitnya dipelajari dari wajah; warna jilbab dari sekitar wajah, supaya ujung jilbab tidak dikira kulit.
   wajah: [atas, kiri, bawah, kanan] dalam 0..1000, boleh kosong. */
function kembalikanLengan(r, A, H, beda, wajah) {
    const cb = (D, i) => D[2 * N + i] - (.3 * D[i] + .59 * D[N + i] + .11 * D[2 * N + i]), cr = (D, i) => D[i] - (.3 * D[i] + .59 * D[N + i] + .11 * D[2 * N + i]);
    const mirip = (D, i) => { const a = D[i], g = D[N + i], b = D[2 * N + i]; return a > 70 && a > g + 8 && g > b - 4 && a - b > 18 && a - b < 125 && a - g < 85; };
    let n = 0, sb = 0, sr = 0;
    for (let i = 0; i < N * .6; i++) if (beda[i] < 22 && mirip(A, i) && mirip(H, i)) { n++; sb += cb(H, i) / H[i]; sr += cr(H, i) / H[i]; }
    const pb = n > 200 ? sb / n : -.2, pr = n > 200 ? sr / n : .16;
    const kulit = (D, i) => mirip(D, i) && Math.abs(cb(D, i) / D[i] - pb) < .13 && Math.abs(cr(D, i) / D[i] - pr) < .085;
    let bukanJilbab = () => true;
    if (wajah && wajah.length === 4) {
        const [y0, x0, y1, x1] = [wajah[0] * T / 1000, wajah[1] * L / 1000, wajah[2] * T / 1000, wajah[3] * L / 1000], w = x1 - x0, h = y1 - y0;
        const ciri = (D, i) => [cb(D, i) / (D[i] + 20), cr(D, i) / (D[i] + 20), Math.log(D[i] + 20) * .08];
        const ambil = (kotak, syarat) => { const v = [[], [], []]; for (const [a, b, c, d] of kotak) for (let y = Math.max(0, b | 0); y < Math.min(T, d); y += 2) for (let x = Math.max(0, a | 0); x < Math.min(L, c); x += 2) { const i = y * L + x; if (syarat(i)) ciri(A, i).forEach((q, j) => v[j].push(q)); } return v[0].length > 12 ? v.map(q => q.sort((p, r) => p - r)[q.length >> 1]) : null; };
        const muka = ambil([[x0 + w * .3, y0 + h * .4, x1 - w * .3, y1 - h * .2]], i => mirip(A, i)), jarak = (v, k) => (v[0] - k[0]) ** 2 + (v[1] - k[1]) ** 2 + (v[2] - k[2]) ** 2;
        const jilbab = muka && ambil([[x0 + w * .2, y0 - h * .3, x1 - w * .2, y0 - h * .08], [x0 + w * .2, y1 + h * .08, x1 - w * .2, y1 + h * .35], [x0 - w * .22, y0 + h * .3, x0 - w * .06, y1], [x1 + w * .06, y0 + h * .3, x1 + w * .22, y1]], i => jarak(ciri(A, i), muka) > .0008);
        if (muka && jilbab) bukanJilbab = i => { const v = ciri(H, i); return jarak(v, muka) < jarak(v, jilbab); };
    }
    const baru = new Float32Array(N); for (let i = 0; i < N; i++) baru[i] = r[i] && beda[i] > 20 && kulit(H, i) && !kulit(A, i) ? 1 : 0;
    const { id, luas } = bagian(lebarkan(susutkan(baru, 1), 2)), buang = new Float32Array(N), suara = luas.map(() => 0);
    for (let i = 0; i < N; i++) if (id[i]) suara[id[i]] += bukanJilbab(i) ? 1 : 0;   // diputuskan per bagian, bukan per piksel
    for (let i = 0; i < N; i++) buang[i] = id[i] && luas[id[i]] > N * .0025 && suara[id[i]] > luas[id[i]] * .6 ? 1 : 0;
    const luar = lebarkan(buang, 5); for (let i = 0; i < N; i++) if (luar[i]) r[i] = 0;
    // sisa kecil yang terpisah dari kaos ikut dikembalikan
    const k = bagian(lebarkan(susutkan(r, 3), 3)); let besar = 0; for (let j = 1; j < k.luas.length; j++) if (k.luas[j] > k.luas[besar] || !besar) besar = j;
    let sisa = 0; for (let i = 0; i < N; i++) { if (r[i] && k.id[i] !== besar) r[i] = 0; if (r[i] && buang[i]) sisa++; }
    return sisa / N;   // bagian kulit baru yang masih ikut; 0 kalau semuanya sudah dikembalikan
}
export const UKURAN = [L, T];
