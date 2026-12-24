/* Tema salju: butiran turun di seluruh layar, menumpuk di tepi bawah, dan jatuh saat HP dimiringkan.
   Aktif 24, 25, 26 Desember 2026 (WIB), lalu mati sendiri. Setelah itu berkas ini tidak melakukan apa pun
   dan boleh dihapus bersama baris <script src="/salju.js"> di index.html dan 404.html.
   Hanya hiasan: kanvas tidak menerima sentuhan, jadi semua tombol di bawahnya tetap bisa ditekan. */
(function () {
    'use strict';
    const MULAI = Date.UTC(2026, 11, 23, 17);   // 24 Des 2026 00.00 WIB
    const SELESAI = Date.UTC(2026, 11, 26, 17); // 27 Des 2026 00.00 WIB
    const aktif = () => { const t = Date.now(); return t >= MULAI && t < SELESAI; };
    if (!aktif()) return;

    // Salju hanya di halaman ini. Alamat, ringkasan, keranjang, cek pesanan, pelunasan, dan resi dibiarkan bersih.
    const TINGGI = { home: 1, preorder: 1, katalog: 1, arsip: 1, galeri: 1, tentang: 1, berita: 1, diskusi: 1, detail: .5 };
    const KOLOM = 6;                 // lebar satu kolom tumpukan (px)
    const PENUH = 60;                // tumpukan penuh dalam kira-kira sekian detik, lajunya tetap dari awal sampai akhir
    const RUANG = 150;               // tinggi kanvas tumpukan (px)
    const SUDUT = 22 * Math.PI / 180; // miring sejauh ini, tumpukan lepas
    const tenang = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lemah = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3;

    let W = 0, H = 0, skala = 1, tinggi = 1, tampil = false, jalan = 0, terakhir = 0, lambat = 0;
    let h = new Float32Array(0), bentuk = h, butir = [], gumpal = [];
    let laju = 0, jatuh = 0, tahan = 0, kotor = true;     // jatuh: arah longsor (-1, 0, 1)
    let antre = h, berubah = 0;  // antre: salju yang sudah mendarat dan sedang menyatu dengan tumpukan
    let gx = 0, gy = 1, adaSensor = false, mintaIzin = false;

    const buat = (z) => {
        const c = document.createElement('canvas');
        c.setAttribute('aria-hidden', 'true');
        c.style.cssText = 'position:fixed;left:0;pointer-events:none;opacity:0;transition:opacity .4s;z-index:' + z;
        document.body.appendChild(c);
        return c;
    };
    const kTumpuk = buat(140), kButir = buat(141);
    const a = kTumpuk.getContext('2d'), b = kButir.getContext('2d');
    const gaya = document.createElement('style');
    gaya.textContent = '.salju-on .page.active{padding-bottom:78px}';   // isi paling bawah tetap bisa digulir ke atas tumpukan
    document.head.appendChild(gaya);

    /* ---------- tekstur salju ---------- */
    const acak = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    let pola = null;
    function buatPola() {
        const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
        const k = c.getContext('2d'); k.fillStyle = '#fbfcfe'; k.fillRect(0, 0, n, n);
        for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
            const awan = .5 + .5 * Math.sin(x / n * 6.283 + Math.sin(y / n * 6.283) * 1.3) * Math.cos(y / n * 6.283);
            if (acak(x, y) < awan * .55) { k.fillStyle = 'rgba(120,140,170,' + (.07 + .13 * acak(y, x)).toFixed(2) + ')'; k.fillRect(x, y, 2, 2); }
        }
        pola = a.createPattern(c, 'repeat');
    }

    /* ---------- ukuran layar ---------- */
    function ukur() {
        const w = innerWidth, t = innerHeight;
        if (w === W && t === H) return;
        const lebarBaru = w !== W;
        W = w; H = t;
        skala = Math.min(devicePixelRatio || 1, lemah ? 1.5 : 2);
        kButir.width = W * skala; kButir.height = H * skala;
        kButir.style.cssText += ';top:0;width:' + W + 'px;height:' + H + 'px';
        kTumpuk.width = W * skala; kTumpuk.height = RUANG * skala;
        kTumpuk.style.cssText += ';bottom:0;width:' + W + 'px;height:' + RUANG + 'px';
        b.setTransform(skala, 0, 0, skala, 0, 0);
        if (lebarBaru) {
            const n = Math.ceil(W / KOLOM) + 1, f = Math.random() * 6;
            h = new Float32Array(n); antre = new Float32Array(n); bentuk = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                const x = i * KOLOM;
                bentuk[i] = 45 + 8 * Math.sin(x / 88 + f) + 5 * Math.sin(x / 41 + f * 2) + 2 * Math.sin(x / 17 + f);
            }
            gumpal = [];
            const banyak = tenang ? 0 : Math.min(lemah ? 28 : 60, Math.round(W * H / (lemah ? 10000 : 6500)));
            butir = Array.from({ length: banyak }, () => butirBaru(true));
        }
        kotor = true;
    }

    function butirBaru(awal) {
        const r = 1.6 + Math.random() * Math.random() * 3;
        return { x: Math.random() * W, y: awal ? Math.random() * H : -8, r, v: 22 + r * 14 + Math.random() * 14,
            o: Math.random() * 6.3, p: Math.random() * 6.3, s: .6 + Math.random() * .5, lx: -99, ly: -99 };
    }

    /* ---------- tumpukan ---------- */
    const puncak = (x) => h[Math.max(0, Math.min(h.length - 1, Math.round(x / KOLOM)))] || 0;
    function gumpalBaru(x, y, r, vx, vy) {
        if (gumpal.length > (lemah ? 50 : 90)) return;
        gumpal.push({ x, y, r, vx, vy, p: Math.random() * 6.3, w: (Math.random() - .5) * 9, u: 0 });
    }
    function longsor(arah) {
        if (tenang || jatuh || tahan > 0) return;
        jatuh = arah; laju = 0; antre.fill(0);
        for (let i = 0; i < h.length; i += 3) if (h[i] > 12)
            gumpalBaru(i * KOLOM, H - h[i] + 4, 3 + Math.random() * 6, arah * (30 + Math.random() * 90), -40 - Math.random() * 130);
    }
    function terbalik() {   // HP dijungkirkan: seluruh tumpukan lepas dan jatuh ke arah atas layar
        for (let i = 0; i < h.length; i += 1) if (h[i] > 5) { gumpalBaru(i * KOLOM, H - h[i] * Math.random(), 5 + Math.random() * 9, (Math.random() - .5) * 40, -20); h[i] = 0; }
        antre.fill(0); tahan = 1.2; kotor = true;
    }
    function rontok(x) {    // ketukan di tumpukan: rontok di sekitar jari
        for (let i = 0; i < h.length; i++) {
            const d = Math.abs(i * KOLOM - x) / 46;
            if (d < 1) { h[i] *= .25 + .75 * d * d; antre[i] = 0; }
        }
        for (let i = 0; i < 14; i++) gumpalBaru(x + (Math.random() - .5) * 60, H - 24 - Math.random() * 20, 2 + Math.random() * 5, (Math.random() - .5) * 240, -90 - Math.random() * 170);
        kotor = true;
    }

    function hitungTumpukan(dt) {
        const n = h.length;
        if (jatuh) {
            laju = Math.min(800, laju + dt * (220 + laju * 1.4));
            const geser = laju * dt / KOLOM * jatuh, baru = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                const s = i - geser, k = Math.floor(s), f = s - k;
                const kiri = k >= 0 && k < n ? h[k] : 0, kanan = k + 1 >= 0 && k + 1 < n ? h[k + 1] : 0;
                baru[i] = (kiri * (1 - f) + kanan * f) * (1 - dt * .35);
            }
            h = baru;
            // ekor longsoran pecah jadi gumpalan
            const ekor = jatuh > 0 ? h.findIndex(v => v > 8) : h.length - 1 - Array.from(h).reverse().findIndex(v => v > 8);
            if (ekor >= 0 && ekor < n && h[ekor] > 8) { if (Math.random() < dt * 26) gumpalBaru(ekor * KOLOM, H - h[ekor] * .7, 3 + Math.random() * 6, jatuh * laju * .5, -30 - Math.random() * 90); }
            else { h.fill(0); jatuh = 0; tahan = 1.2; }
            kotor = true;
            return;
        }
        if (tahan > 0) { tahan -= dt; return; }
        // tumpukan hanya bertambah dari butir yang mendarat; di sini butir itu menyatu dengan halus
        const satu = Math.min(1, dt * 4), lepas = Math.min(.5, dt * 8), ratakan = Math.min(.2, dt * .5);
        let ubah = 0;
        for (let i = 0; i < n; i++) {
            const m = antre[i] * satu, lebih = h[i] - bentuk[i] * tinggi;
            antre[i] -= m;
            const d = m - (lebih > 0 ? lebih * Math.min(1, dt * .5) : 0);   // sudah penuh: memadat sepelan butir baru datang
            h[i] += d; ubah = Math.max(ubah, Math.abs(d));
        }
        // lereng yang terlalu curam turun ke sebelahnya, jumlah saljunya tetap
        for (let i = 0; i < n - 1; i++) {
            const d = h[i] - h[i + 1], curam = Math.max(0, Math.abs(d) - 2) * Math.sign(d);
            const g = curam * lepas * .5 + d * ratakan * .5;
            h[i] -= g; h[i + 1] += g; ubah = Math.max(ubah, Math.abs(g));
        }
        berubah += ubah;
        if (berubah > .08) kotor = true;
    }

    function gambarTumpukan() {
        kotor = false; berubah = 0;
        a.setTransform(skala, 0, 0, skala, 0, 0);
        a.clearRect(0, 0, W, RUANG);
        const n = h.length;
        let mulai = -1;
        for (let i = 0; i <= n; i++) {
            const isi = i < n && h[i] > .5;
            if (isi && mulai < 0) mulai = i;
            if (!isi && mulai >= 0) { if (i - mulai > 2) gundukan(mulai, i - 1); mulai = -1; }
        }
    }
    function gundukan(p, q) {
        const x0 = p === 0 ? -4 : p * KOLOM, x1 = q === h.length - 1 ? W + 4 : q * KOLOM, dasar = RUANG + 4;
        a.beginPath();
        a.moveTo(x0, dasar);
        a.lineTo(x0, RUANG - (p === 0 ? h[p] : 0));
        for (let i = p; i < q; i++) {
            const x = i * KOLOM, y = RUANG - h[i], y2 = RUANG - h[i + 1];
            a.quadraticCurveTo(x, y, x + KOLOM / 2, (y + y2) / 2);
        }
        a.lineTo(x1, RUANG - (q === h.length - 1 ? h[q] : 0));
        a.lineTo(x1, dasar);
        a.closePath();
        a.fillStyle = pola; a.fill();
        a.lineWidth = 1.6; a.lineJoin = 'round'; a.strokeStyle = 'rgba(17,17,17,.82)'; a.stroke();
    }

    function mendarat(f) {      // satu butir menambah salju sebesar luasnya (r x r), menyebar di sekitar titik sentuhnya
        if (jatuh || tahan > 0) return;
        const n = h.length, k = f.x / KOLOM, lebar = 1.5 + f.r * .6, jauh = Math.ceil(lebar * 2.5);
        // butir mendarat per detik = jumlah x laju rata-rata (62) / tinggi layar; rata-rata r x r = 6
        const takar = Math.min(16, 45 * W * H / (PENUH * butir.length * 62 * 6));
        const naik = takar * f.r * f.r / (KOLOM * lebar * 2.5066);
        for (let i = Math.round(k) - jauh; i <= Math.round(k) + jauh; i++) {
            const d = (i - k) / lebar, j = i < 0 ? -i : i >= n ? 2 * (n - 1) - i : i;      // di tepi layar memantul ke dalam
            if (j >= 0 && j < n) antre[j] += naik * Math.exp(-d * d / 2) * bentuk[j] / 45;
        }
    }

    /* ---------- satu bingkai ---------- */
    function bintik(k, x, y, r, p, cara) {     // butiran kecil tidak bulat sempurna; cara: 'garis', 'isi', atau keduanya
        k.beginPath();
        const tx = [], ty = [];
        for (let i = 0; i < 6; i++) {
            const s = p + i * 1.0472, j = r * (.95 + .17 * Math.sin(r * 9 + i * 2.4));
            tx.push(x + Math.cos(s) * j); ty.push(y + Math.sin(s) * j * .86);
        }
        k.moveTo((tx[5] + tx[0]) / 2, (ty[5] + ty[0]) / 2);
        for (let i = 0; i < 6; i++) { const n = (i + 1) % 6; k.quadraticCurveTo(tx[i], ty[i], (tx[i] + tx[n]) / 2, (ty[i] + ty[n]) / 2); }
        k.closePath(); if (cara !== 'isi') k.stroke(); if (cara !== 'garis') k.fill();
    }
    function bingkai(t) {
        jalan = 0;
        if (!tampil) return;
        if (!aktif()) return bongkar();
        const jeda = t - terakhir;
        if (jeda < 15 && !jatuh) { jalan = requestAnimationFrame(bingkai); return; }  // layar 90/120 Hz: cukup 60
        terakhir = t;
        const dt = Math.min(.05, jeda / 1000);
        // HP tersendat: kurangi butiran
        lambat = jeda > 40 && jeda < 400 ? lambat + 1 : Math.max(0, lambat - .5);
        if (lambat > 40 && butir.length > 12) { hapusJejak(); butir.length = Math.ceil(butir.length * .6); lambat = 0; }

        const sudut = Math.atan2(Math.abs(gx), gy), kuat = Math.hypot(gx, gy);
        if (adaSensor && kuat > .3 && !jatuh && tahan <= 0) {
            if (gy < -.25) terbalik();
            else if (sudut > SUDUT && puncak(W / 2) > 10) longsor(gx > 0 ? 1 : -1);
            else if (sudut > SUDUT) tahan = .3;      // masih miring: belum menumpuk lagi
        }
        hitungTumpukan(dt);
        if (kotor) gambarTumpukan();

        hapusJejak();
        const ax = kuat > .3 ? gx / kuat : 0, ay = kuat > .3 ? gy / kuat : 1;
        b.fillStyle = '#fff'; b.lineWidth = 1.4; b.strokeStyle = 'rgba(40,60,95,.42)';
        for (const f of butir) {
            f.o += dt * f.s * 2; f.p += dt * f.s;
            f.x += (f.v * ax * 1.2 + Math.sin(f.o) * 9) * dt; f.y += f.v * (Math.abs(ay) < .25 ? .25 : ay) * dt;
            if (f.x < -10) f.x = W + 8; else if (f.x > W + 10) f.x = -8;
            if (f.y < -12) { f.y = H; f.x = Math.random() * W; }
            else if (f.y > H - puncak(f.x)) { mendarat(f); Object.assign(f, butirBaru(false)); }
            bintik(b, f.x, f.y, f.r, f.p);
            f.lx = f.x; f.ly = f.y;
        }
        b.lineWidth = 2.4; b.strokeStyle = 'rgba(17,17,17,.8)';
        for (let i = gumpal.length; i--;) {
            const c = gumpal[i];
            c.u += dt; c.p += c.w * dt;
            c.vx += 1100 * (jatuh || ax) * Math.abs(jatuh ? .5 : ax) * dt; c.vy += 1100 * ay * dt;
            c.x += c.vx * dt; c.y += c.vy * dt;
            if (ay > 0 && c.y > H - c.r * .6 && (jatuh || Math.abs(ax) > .3) && c.u < 2.5) { c.y = H - c.r * .6; c.vy *= -.35; }
            if (c.u > 5 || c.x < -30 || c.x > W + 30 || c.y > H + 30 || c.y < -30) { gumpal.splice(i, 1); continue; }
            jejak.push(c.x, c.y, c.r + 4);
        }
        // semua garis dulu baru isinya, supaya gumpalan yang berdekatan menyatu
        for (const c of gumpal) bintik(b, c.x, c.y, c.r, c.p, 'garis');
        for (const c of gumpal) bintik(b, c.x, c.y, c.r, c.p, 'isi');
        jalan = requestAnimationFrame(bingkai);
    }
    let jejak = [];
    function hapusJejak() {     // hanya hapus bekas gambar tadi, bukan seluruh layar
        for (const f of butir) if (f.lx > -90) b.clearRect(f.lx - f.r - 3, f.ly - f.r - 3, f.r * 2 + 6, f.r * 2 + 6);
        for (let i = 0; i < jejak.length; i += 3) b.clearRect(jejak[i] - jejak[i + 2], jejak[i + 1] - jejak[i + 2], jejak[i + 2] * 2, jejak[i + 2] * 2);
        jejak = [];
    }

    /* ---------- kapan salju tampil ---------- */
    let mengetik = false;
    const loader = document.getElementById('loader');
    function atur() {
        if (!aktif()) return bongkar();
        const hal = document.querySelector('.page.active');
        const mau = !!hal && hal.id in TINGGI && !mengetik && !document.hidden && (!loader || loader.classList.contains('hide'));
        if (mau) { const t = TINGGI[hal.id]; if (t !== tinggi) { for (let i = 0; i < h.length; i++) { h[i] *= t / tinggi; antre[i] *= t / tinggi; } tinggi = t; kotor = true; } }
        if (mau === tampil) return;
        tampil = mau;
        document.body.classList.toggle('salju-on', mau || (document.hidden && document.body.classList.contains('salju-on')));
        kTumpuk.style.opacity = kButir.style.opacity = mau ? 1 : 0;
        if (!mau) { cancelAnimationFrame(jalan); jalan = 0; return; }
        ukur();
        if (tenang) { for (let i = 0; i < h.length; i++) h[i] = bentuk[i] * tinggi; gambarTumpukan(); return; }
        terakhir = performance.now();
        if (!jalan) jalan = requestAnimationFrame(bingkai);
    }
    const pantau = new MutationObserver(atur);
    document.querySelectorAll('.page').forEach(p => pantau.observe(p, { attributes: true, attributeFilter: ['class'] }));
    if (loader) pantau.observe(loader, { attributes: true, attributeFilter: ['class'] });

    const dengar = [];
    const pasang = (o, n, f, p) => { o.addEventListener(n, f, p); dengar.push([o, n, f, p]); };
    const isian = (e) => !!(e && e.matches && e.matches('input,textarea,select'));
    pasang(document, 'visibilitychange', atur);
    pasang(document, 'focusin', e => { if (isian(e.target)) { mengetik = true; atur(); } });
    pasang(document, 'focusout', () => setTimeout(() => { mengetik = isian(document.activeElement); atur(); }, 60));
    pasang(window, 'resize', () => { if (tampil) { ukur(); if (tenang) gambarTumpukan(); } });

    /* ---------- miring, usap, ketuk ---------- */
    function miring(e) {
        if (e.beta == null || e.gamma == null) return;
        const B = e.beta * Math.PI / 180, G = e.gamma * Math.PI / 180;
        const x = Math.cos(B) * Math.sin(G), y = Math.sin(B);       // arah jatuh pada layar tegak
        const s = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * Math.PI / 180;
        const nx = x * Math.cos(s) + y * Math.sin(s), ny = y * Math.cos(s) - x * Math.sin(s);
        if (!adaSensor) { gx = nx; gy = ny; adaSensor = true; }
        gx += (nx - gx) * .25; gy += (ny - gy) * .25;
    }
    const DOE = window.DeviceOrientationEvent;
    if (DOE && !tenang) {
        if (typeof DOE.requestPermission === 'function') mintaIzin = true;  // iPhone: izin hanya boleh diminta dari ketukan
        pasang(window, 'deviceorientation', miring);
    }
    const diTumpukan = (x, y) => tampil && !tenang && y > H - puncak(x) - 6 && puncak(x) > 8;
    const tertutup = (t) => !t || !t.closest || !t.closest('.page');     // menu, jendela, atau keranjang di atas salju
    let awalX = 0, awalY = 0, pegang = false;
    pasang(window, 'touchstart', e => { const s = e.touches[0]; awalX = s.clientX; awalY = s.clientY; pegang = !tertutup(e.target) && diTumpukan(awalX, awalY); }, { passive: true });
    pasang(window, 'touchmove', e => {
        if (!pegang) return;
        const s = e.touches[0], dx = s.clientX - awalX;
        if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(s.clientY - awalY)) { pegang = false; longsor(dx > 0 ? 1 : -1); }
    }, { passive: true });
    pasang(window, 'click', e => {
        if (tertutup(e.target) || !diTumpukan(e.clientX, e.clientY)) return;
        rontok(e.clientX);
        if (mintaIzin && !e.target.closest('a,button,input,select,textarea,label,[onclick]')) {
            mintaIzin = false;
            try { DOE.requestPermission().catch(() => {}); } catch (x) { /* tanpa sensor: usap dan ketuk tetap jalan */ }
        }
    }, true);

    /* ---------- selesai ---------- */
    const cek = setInterval(() => { if (!aktif()) bongkar(); }, 30000);
    function bongkar() {
        clearInterval(cek); cancelAnimationFrame(jalan); tampil = false; pantau.disconnect();
        dengar.forEach(([o, n, f, p]) => o.removeEventListener(n, f, p));
        document.body.classList.remove('salju-on');
        kTumpuk.remove(); kButir.remove(); gaya.remove();
    }

    buatPola();
    atur();
})();
