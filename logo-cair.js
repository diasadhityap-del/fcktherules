/* Logo yang mencair jadi tombol refresh berputar, lalu jadi logo lagi. Dipakai tarik.js di toko dan contoh di admin
   (Lain-lain > Animasi Logo). Berkas ini ada di dua repo dan isinya harus sama: fcktherules dan admin.
   Caranya: tiap bentuk disimpan sebagai peta jarak ke tepinya. Mencampur dua peta membuat bentuknya meleleh halus satu ke yang lain. */
(function (G) {
    'use strict';
    var LEBAR = 150, TINGGI = 64, LOGO = [118, 46], LUAR = 14, DALAM = 8.4;   // px CSS: kanvas, batas logo, jari-jari tombol

    function jepit(v, a, b) { return v < a ? a : v > b ? b : v; }
    function halus(v) { v = jepit(v, 0, 1); return v * v * (3 - 2 * v); }

    /* Peta jarak dari cakupan 0..1 (negatif = di dalam), cara Felzenszwalb dengan tepi halus */
    function jarak(c, W, H) {
        var n = W * H, luar = new Float64Array(n), dalam = new Float64Array(n), BESAR = 1e12, i, d;
        for (i = 0; i < n; i++) {
            d = .5 - c[i];
            luar[i] = c[i] >= 1 ? 0 : c[i] <= 0 ? BESAR : Math.pow(Math.max(0, d), 2);
            dalam[i] = c[i] <= 0 ? 0 : c[i] >= 1 ? BESAR : Math.pow(Math.max(0, -d), 2);
        }
        edt(luar, W, H); edt(dalam, W, H);
        var h = new Float32Array(n);
        for (i = 0; i < n; i++) h[i] = jepit(Math.sqrt(luar[i]) - Math.sqrt(dalam[i]), -999, 999);
        return h;
    }
    function edt(g, W, H) {
        var m = Math.max(W, H), f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1), x, y;
        for (x = 0; x < W; x++) satu(g, x, W, H, f, v, z);
        for (y = 0; y < H; y++) satu(g, y * W, 1, W, f, v, z);
    }
    function satu(g, awal, loncat, n, f, v, z) {
        var q, k = 0, s, r;
        for (q = 0; q < n; q++) f[q] = g[awal + q * loncat];
        v[0] = 0; z[0] = -1e20; z[1] = 1e20;
        for (q = 1; q < n; q++) {
            do { r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
            k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
        }
        for (q = 0, k = 0; q < n; q++) { while (z[k + 1] < q) k++; r = v[k]; g[awal + q * loncat] = f[r] + (q - r) * (q - r); }
    }
    function kabur(a, W, H, r) {   // rata-rata kotak, tiga kali
        var b = new Float32Array(a.length), kali, x, y, i, s, l = 2 * r + 1;
        for (kali = 0; kali < 3; kali++) {
            for (y = 0; y < H; y++) { s = 0; for (i = -r; i <= r; i++) s += a[y * W + jepit(i, 0, W - 1)]; for (x = 0; x < W; x++) { b[y * W + x] = s / l; s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)]; } }
            for (x = 0; x < W; x++) { s = 0; for (i = -r; i <= r; i++) s += b[jepit(i, 0, H - 1) * W + x]; for (y = 0; y < H; y++) { a[y * W + x] = s / l; s += b[Math.min(H - 1, y + r + 1) * W + x] - b[Math.max(0, y - r) * W + x]; } }
        }
        return a;
    }

    /* px = RGBA logo yang sudah digambar di tengah kanvas W x H, p = piksel per px CSS.
       Hasil: lukis(keluar, t, sudut). t 0 = logo, 1 = tombol refresh; sudut dalam radian */
    function siapkan(px, W, H, p) {
        var n = W * H, i, x, y, badan = new Float32Array(n), putih = new Float32Array(n), isi = 0, terang = 0, gelap = 0;
        for (i = 0; i < n; i++) {
            var a = px[i * 4 + 3] / 255, l = (.299 * px[i * 4] + .587 * px[i * 4 + 1] + .114 * px[i * 4 + 2]) / 255;
            badan[i] = a; putih[i] = a * jepit((l - .35) / .3, 0, 1);
            if (a > .5) { isi++; if (l > .6) terang++; if (l < .4) gelap++; }
        }
        var S0 = jarak(badan, W, H), W0 = jarak(putih, W, H), S1 = new Float32Array(n), dalamnya = 0;
        for (i = 0; i < n; i++) { S1[i] = jepit(S0[i], -14 * p, 14 * p); if (S0[i] < dalamnya) dalamnya = S0[i]; }
        kabur(S1, W, H, Math.max(1, Math.round(2.6 * p)));
        if (terang < isi * .02) for (i = 0; i < n; i++) W0[i] = S0[i] - dalamnya + p;   // tidak punya bagian putih
        // logo terang tanpa garis tepi diberi garis hitam, logo gelap diberi alas putih, supaya terbaca di latar mana pun
        var garis = gelap < isi * .04 ? 1.1 * p : 0, alas = terang < isi * .04 ? 1.1 * p : 0;
        var tetes = new Float32Array(W);
        for (x = 0; x < W; x++) { var u = (x - W / 2) / p; tetes[x] = (.55 + .45 * Math.sin(u * .33 + 1) * Math.sin(u * .121 + 2.1)) * 6.5 * p; }
        var cx = (W - 1) / 2, cy = (H - 1) / 2, baris0 = H * .3;

        return function lukis(o, t, sudut) {
            var m = halus(t / .5), q = halus((t - .36) / .64), g = halus((t - .74) / .26), sisa = 1 - jepit((t - .02) / .16, 0, 1), turun = Math.sin(Math.PI * jepit(t / .82, 0, 1));
            var G0 = garis * (1 - q), A = alas + (5.5 * p - alas) * q + 1.2 * p * m * (1 - q), co = Math.cos(sudut), si = Math.sin(sudut);
            var RT = (LUAR + DALAM) / 2 * p, bukaC = Math.cos(.42), bukaS = Math.sin(.42), tajam = 1 + 2.2 * Math.sin(Math.PI * q), k = 0, j = 0;
            for (y = 0; y < H; y++) {
                var tarik = y > baris0 ? Math.pow((y - baris0) / (H - baris0), 1.5) * turun : 0;
                for (x = 0; x < W; x++, k++, j += 4) {
                    var O, I, dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy);
                    if (q < 1) {
                        var sy = y - tarik * tetes[x]; if (sy < 0) sy = 0;
                        var y0 = sy | 0, f = sy - y0, b0 = y0 * W + x, b1 = y0 < H - 1 ? b0 + W : b0;
                        var s1 = (S1[b0] * (1 - f) + S1[b1] * f) - 1.5 * p, s0 = S0[b0] * (1 - f) + S0[b1] * f;
                        O = s0 + (s1 - s0) * m - G0;
                        var w0 = W0[b0] * (1 - f) + W0[b1] * f;
                        I = w0 + (s1 + 2 * p - w0) * m;
                        O += (r - LUAR * p - O) * q; I += (r - DALAM * p - I) * q;
                    } else { O = r - LUAR * p; I = r - DALAM * p; }
                    var tinta = O > -I ? O : -I, latar = O - A;
                    if (g > 0 && r < 21 * p) {
                        // tombolnya: celah di kanan atas dan kepala panah, ikut berputar
                        var ax = dx * co + dy * si, ay = -dx * si + dy * co;
                        var ux = ax * .5 - ay * .866, uy = ax * .866 + ay * .5;      // sumbu celah ke arah kanan atas
                        var celah = Math.abs(uy) * bukaC - ux * bukaS;               // negatif = di dalam celah
                        celah += (1 - g) * 9 * p;
                        if (-celah > tinta) tinta = -celah;
                        // segitiga di ujung celah, menghadap searah putaran
                        var hx = ux - RT * .93, hy = uy + 6.2 * p, T = Math.max(Math.abs(hx) * .8 + hy * .6 - 4.2 * p, -hy - 1.6 * p) + (1 - g) * 8 * p;
                        if (T < tinta) tinta = T;
                    }
                    var cl = jepit(.5 - latar * tajam, 0, 1), ct = jepit(.5 - tinta * tajam, 0, 1);
                    var R = 255 - 238 * ct, Gg = R, B = R, al = cl + ct - cl * ct;
                    if (sisa > 0) {   // awal dan akhir: gambar aslinya sendiri, lengkap dengan warnanya
                        var la = px[j + 3] / 255 * sisa;
                        R += (px[j] - R) * la; Gg += (px[j + 1] - Gg) * la; B += (px[j + 2] - B) * la; al = Math.max(al, la);
                    }
                    o[j] = R; o[j + 1] = Gg; o[j + 2] = B; o[j + 3] = al * 255;
                }
            }
        };
    }

    function ukuran(rasio) { var w = Math.min(LOGO[0], LOGO[1] * rasio); return [w, w / rasio]; }

    /* Di halaman: pasang(kanvas, gambar) -> { mulai, selesai, diam }. Melempar galat kalau pikselnya tidak boleh dibaca. */
    function pasang(kanvas, img) {
        var p = jepit(G.devicePixelRatio || 1, 1, 2.5), W = Math.round(LEBAR * p), H = Math.round(TINGGI * p), k = kanvas.getContext('2d', { willReadFrequently: true });
        kanvas.width = W; kanvas.height = H; kanvas.style.width = LEBAR + 'px'; kanvas.style.height = TINGGI + 'px';
        var u = ukuran(img.naturalWidth / img.naturalHeight), w = u[0] * p, h = u[1] * p;
        k.imageSmoothingQuality = 'high';
        k.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
        var asli = k.getImageData(0, 0, W, H), lukis = siapkan(asli.data, W, H, p), layar = k.createImageData(W, H);
        var MENCAIR = 620, KEMBALI = 560, PUTAR = 820, t = 0, arah = 0, sudut = 0, lalu = 0, minta = 0, usai = null;
        function gambar() { lukis(layar.data, t, sudut); k.putImageData(layar, 0, 0); }
        function langkah(kini) {
            var d = lalu ? Math.min(50, kini - lalu) : 16; lalu = kini;
            t = jepit(t + arah * d / (arah > 0 ? MENCAIR : KEMBALI), 0, 1);
            sudut += d / PUTAR * 2 * Math.PI * halus((t - .5) * 2);
            gambar();
            if (arah < 0 && t === 0) { minta = 0; if (usai) usai(); usai = null; return; }
            minta = G.requestAnimationFrame(langkah);
        }
        function jalan(a) { arah = a; if (!minta) { lalu = 0; minta = G.requestAnimationFrame(langkah); } }
        gambar();
        return {
            mulai: function () { sudut = 0; jalan(1); },
            selesai: function () { return new Promise(function (ok) { if (t === 0 && !minta) return ok(); usai = ok; jalan(-1); }); },
            diam: function () { if (minta) G.cancelAnimationFrame(minta); minta = 0; t = 0; sudut = 0; usai = null; gambar(); }
        };
    }

    var API = { siapkan: siapkan, pasang: pasang, ukuran: ukuran, LEBAR: LEBAR, TINGGI: TINGGI };
    if (typeof module === 'object' && module.exports) module.exports = API; else G.LogoCair = API;
})(typeof window === 'undefined' ? globalThis : window);
