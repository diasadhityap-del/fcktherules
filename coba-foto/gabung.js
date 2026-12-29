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
function tutupLubang(m) {   // lubang di dalam kaos (misalnya sablon atau bagian yang kebetulan sama) ikut kaos; tepi bawah dianggap badan yang terpotong
    const luar = new Float32Array(N); for (let i = 0; i < N; i++) luar[i] = m[i] ? 0 : 1;
    const { id, luas } = bagian(luar), tepi = new Set();
    for (let x = 0; x < L; x++) tepi.add(id[x]); for (let y = 0; y < T; y++) { tepi.add(id[y * L]); tepi.add(id[y * L + L - 1]); }
    for (let i = 0; i < N; i++) if (id[i] && !tepi.has(id[i]) && luas[id[i]] < N * .06) m[i] = 1;
}

/* asli, hasil: data RGBA 384x512. Mengembalikan topeng 0..1 (1 = ambil dari hasil AI) dan geseran hasil terhadap foto asli. */
export function topeng(asli, hasil, { tertutup = false, wajah = null } = {}) {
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
    const terbuka = tertutup ? kembalikanLengan(r, A, H, beda, wajah) : 0;
    return { m: kabur(kabur(r, 2), 1), geser, terbuka, luas: r.reduce((a, b) => a + b, 0) / N };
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
