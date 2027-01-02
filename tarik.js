/* Tarik ke bawah untuk memuat ulang (HP), sama di semua tema. Warnanya mengikuti variabel tema.
   Yang dimuat ulang diatur window.segarkanToko(idHalaman) di script.js. Di halaman isian pesanan fitur ini mati
   supaya data yang sedang diketik tidak hilang.
   Ikonnya logo dari admin (Lain-lain > Animasi Logo): tampil sebagai logo, berputar hitam putih saat memuat, lalu jadi logo lagi.
   Data: Firestore settings/tarikLogo { logo, rasio, siluet, garis }. Belum diisi = logo Gloriam; gambarnya gagal = panah melingkar. */
(function () {
    'use strict';
    var D = document, MATI = ['form', 'summary', 'cartForm', 'cartSummary'], CELAH = 76, MIN_PUTAR = 900;
    var LEBAR = 118, TINGGI = 42, BAWAAN = { logo: '/logo-gloriam.webp', rasio: 900 / 305, siluet: false, garis: '' };
    if (!('ontouchstart' in window) && !navigator.maxTouchPoints) return;

    var gaya = D.createElement('style');
    gaya.textContent =
        'html,body,.page{overscroll-behavior-y:none}' +
        '#tarik{position:fixed;top:0;left:0;right:0;height:0;z-index:5;pointer-events:none;visibility:hidden;overflow:hidden}' +
        '#tarik.ada{visibility:visible}' +
        '#tarik.gelap{background:var(--ink,#171717)}' +
        '#tarik i{position:absolute;left:50%;top:0;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;display:grid;place-items:center;background:var(--ink,#171717);color:#fff;will-change:transform}' +
        '#tarik.gelap i{background:#fff;color:var(--ink,#171717)}' +
        '#tarik svg{width:19px;height:19px;display:block}' +
        '#tarik.lepas,#tarik.lepas i{transition:height .38s cubic-bezier(.22,1,.36,1),transform .38s cubic-bezier(.22,1,.36,1),opacity .25s}' +
        '#tarik.putar svg{animation:tarik-putar .8s linear infinite}' +
        '@keyframes tarik-putar{to{transform:rotate(360deg)}}' +
        /* logo: dua sisi seperti koin. Tiap sisi berisi gambar asli dan versi hitam atau putihnya, bertumpuk */
        '#tarik.logo i,#tarik.logo.gelap i{width:130px;height:44px;margin:-22px 0 0 -65px;border-radius:0;background:none;perspective:420px}' +
        '#tarik b{position:relative;display:block;transform-style:preserve-3d;-webkit-transform-style:preserve-3d}' +
        '#tarik u{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden}' +
        '#tarik u+u{transform:rotateY(180deg)}' +
        '#tarik img{position:absolute;inset:0;width:100%;height:100%;max-width:none;object-fit:contain;border:0;border-radius:0;box-shadow:none;background:none;opacity:1;transition:opacity .24s}' +
        '#tarik img+img,#tarik.putar img{opacity:0}' +
        '#tarik.putar img+img{opacity:1}' +
        '#tarik.putar b{animation:tarik-koin 1.1s linear infinite}' +
        '@keyframes tarik-koin{from{transform:rotateY(0)}to{transform:rotateY(360deg)}}' +
        '@keyframes tarik-kedip{50%{opacity:.35}}' +
        '@media (prefers-reduced-motion:reduce){#tarik.putar svg{animation-duration:2.4s}#tarik.putar b{animation:tarik-kedip 1.8s ease-in-out infinite}}';
    D.head.appendChild(gaya);

    var el = D.createElement('div');
    el.id = 'tarik'; el.setAttribute('role', 'status');
    el.innerHTML = '<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.5 2.8v4.6h-4.6"/></svg></i>';
    D.body.appendChild(el);
    var ikon = el.firstChild, svg = ikon.firstChild;

    var t = null, sibuk = false;   // t = tarikan yang sedang berjalan
    var koin = null, siapPasang = null, terakhir = '';

    /* ---- logo ---- */
    function rapikan(d) {
        var r = d && +d.rasio;
        if (!d || !/^https:\/\/res\.cloudinary\.com\/[\w\-.\/,%]+$/.test(d.logo || '') || !(r >= .1 && r <= 12)) return BAWAAN;
        return { logo: d.logo, rasio: r, siluet: d.siluet === true, garis: d.garis === 'putih' || d.garis === 'hitam' ? d.garis : '' };
    }
    function garis(w) { return ['1px 0', '-1px 0', '0 1px', '0 -1px'].map(function (a) { return 'drop-shadow(' + a + ' 0 ' + (w === 'putih' ? '#fff' : '#111') + ')'; }).join(' '); }
    function siapkan(d) {   // gambarnya dimuat dulu; dipasang di tarikan berikutnya supaya tidak berganti di tengah jalan
        var kunci = JSON.stringify(d);
        if (kunci === terakhir) return;
        terakhir = kunci;
        var g = new Image();
        g.onload = function () { if (terakhir === kunci) siapPasang = d; };
        g.onerror = function () { if (terakhir === kunci) { terakhir = ''; if (d !== BAWAAN && !koin) siapkan(BAWAAN); } };
        g.src = d.logo;
    }
    function pasang(d) {
        var w = Math.min(LEBAR, TINGGI * d.rasio), h = w / d.rasio;
        var saring = d.siluet
            ? ['brightness(0) ' + garis('putih'), 'brightness(0) invert(1) ' + garis('hitam')]   // satu warna: hitam penuh dan putih penuh
            : ['grayscale(1) contrast(1.25)', 'grayscale(1) contrast(1.25) invert(1)'];
        ikon.innerHTML = '<b>' + saring.map(function () { return '<u><img alt=""><img alt=""></u>'; }).join('') + '</b>';
        koin = ikon.firstChild;
        koin.style.width = w.toFixed(1) + 'px'; koin.style.height = h.toFixed(1) + 'px';
        [].forEach.call(koin.querySelectorAll('img'), function (g, i) {
            g.src = d.logo;
            g.style.filter = i % 2 ? saring[i >> 1] : d.garis ? garis(d.garis) : '';
        });
        el.classList.add('logo'); svg = null;
    }
    function tanya() {
        fetch('https://firestore.googleapis.com/v1/projects/fvcktherules-store/databases/(default)/documents/settings/tarikLogo?key=AIzaSyCVL_C4opQiKC6fNG_Rw4l-519rQZICH58')
            .then(function (r) { if (r.status === 404) return {}; if (!r.ok) throw 0; return r.json(); })
            .then(function (j) {
                var f = j.fields || {}, n = f.rasio || {};
                var d = rapikan({ logo: (f.logo || {}).stringValue, rasio: n.doubleValue || n.integerValue, siluet: (f.siluet || {}).booleanValue, garis: (f.garis || {}).stringValue });
                try { localStorage.setItem('tarikLogo', JSON.stringify(d)); } catch (x) { }
                siapkan(d);
            }).catch(function () { });   // tidak terjawab: tetap pakai yang terakhir
    }
    /* Selesai memuat: dari sudut sekarang, lanjut sampai sisi berikutnya menghadap depan sambil warnanya kembali. Kedua sisi berisi logo asli. */
    function jadiLogo() {
        if (!koin) return Promise.resolve();
        var m = (getComputedStyle(koin).transform || '').match(/-?[\d.]+(e-?\d+)?(?=[,)])/g), sudut = 0, lama = 0;
        if (m && m.length === 16) sudut = Math.atan2(-m[2], +m[0]) * 180 / Math.PI;
        else if (m && m.length === 6 && +m[0] < 0) sudut = 180;
        if (sudut < 0) sudut += 360;
        if (m) {
            var tuju = Math.ceil((sudut + 25) / 180) * 180;
            lama = Math.round(240 + (tuju - sudut) * 1.5);
            koin.style.animation = 'none';
            koin.style.transform = 'rotateY(' + sudut.toFixed(1) + 'deg)';
            koin.getBoundingClientRect();
            koin.style.transition = 'transform ' + lama + 'ms cubic-bezier(.3,.6,.35,1)';
            koin.style.transform = 'rotateY(' + tuju + 'deg)';
        }
        el.classList.remove('putar');
        return new Promise(function (ok) { setTimeout(ok, lama + 260); });   // sebentar terlihat sebagai logo sebelum naik
    }
    try { siapkan(rapikan(JSON.parse(localStorage.getItem('tarikLogo')))); } catch (x) { siapkan(BAWAAN); }
    setTimeout(tanya, 1500);

    /* sentuhan boleh menarik hanya kalau semua wadah di bawah jari sudah di posisi paling atas */
    function bolehTarik(target) {
        var page = D.querySelector('.page.active');
        if (!page || MATI.indexOf(page.id) >= 0 || page.scrollTop > 0) return null;
        if (!target.closest || target.closest('input,textarea,select,[contenteditable],.sidebar,.modal-overlay,[role=dialog]')) return null;
        if (!page.contains(target)) return target.closest('.mast') ? page : null;
        for (var n = target; n && n !== page; n = n.parentElement) {
            if (n.scrollTop > 0 || getComputedStyle(n).position === 'fixed') return null;
        }
        return page;
    }

    function gambar(page, jarak, batas, tahan) {
        var celah = Math.max(0, page.atas + jarak - page.mast), maju = Math.min(1, jarak / batas);
        page.el.style.transform = jarak ? 'translateY(' + jarak.toFixed(1) + 'px)' : 'translateY(0)';
        el.style.height = (page.atas + jarak) + 'px';
        ikon.style.transform = 'translateY(' + (page.mast + celah / 2).toFixed(1) + 'px) scale(' + (tahan ? 1 : .5 + .5 * maju).toFixed(3) + ')';
        ikon.style.opacity = celah < 8 ? 0 : Math.min(1, maju * 1.3);
        if (!tahan && svg) svg.style.transform = 'rotate(' + Math.round(maju * 300) + 'deg)';
    }

    function mulai(p) {
        if (siapPasang) { pasang(siapPasang); siapPasang = null; }
        var m = D.querySelector('.mast'), r = m && m.getBoundingClientRect(), g = m && getComputedStyle(m);
        var tampak = r && g.display !== 'none' && g.visibility !== 'hidden' && g.opacity !== '0' && r.bottom > 0;
        p.atas = p.el.getBoundingClientRect().top;
        p.mast = Math.max(p.atas, tampak ? r.bottom : 0);
        /* header tembus pandang bertulisan putih (beranda tema Warna dan Lapang): celahnya gelap supaya header tetap terbaca */
        var gelap = !!tampak && /^(transparent|rgba\(.*, ?0\))$/.test(g.backgroundColor) && parseInt(g.color.replace(/^\D+/, ''), 10) > 150;
        el.classList.toggle('gelap', gelap);
        p.tahan = (p.mast - p.atas > 40 ? 60 : CELAH) + p.mast - p.atas;   // jarak halaman saat ikon berputar
        p.batas = p.tahan * .8;   // sejauh ini dilepas = memuat ulang (jari turun sekitar 115 sampai 160px)
        el.classList.remove('lepas', 'putar');
        el.classList.add('ada');
        p.el.style.transition = 'none';
    }

    function balik(p) {
        el.classList.add('lepas');
        p.el.style.transition = 'transform .38s cubic-bezier(.22,1,.36,1)';
        gambar(p, 0, p.tahan, true);
        ikon.style.opacity = 0;
        sibuk = true;
        setTimeout(function () {
            p.el.style.transition = p.el.style.transform = '';
            el.classList.remove('ada', 'lepas', 'putar', 'gelap');
            el.style.height = ''; el.removeAttribute('aria-label');
            if (koin) koin.style.animation = koin.style.transition = koin.style.transform = '';
            sibuk = false;
        }, 400);
    }

    function muat(p) {
        sibuk = true;
        el.classList.add('lepas', 'putar');
        el.setAttribute('aria-label', 'Memuat ulang');
        if (svg) svg.style.transform = '';
        tanya();
        p.el.style.transition = 'transform .3s cubic-bezier(.22,1,.36,1)';
        gambar(p, p.tahan, p.tahan, true);
        var kerja = window.segarkanToko ? window.segarkanToko(p.el.id) : (location.reload(), 'pindah');
        Promise.all([Promise.resolve(kerja).catch(function () { }), new Promise(function (ok) { setTimeout(ok, MIN_PUTAR); })])
            .then(function (h) { if (h[0] !== 'pindah') return jadiLogo().then(function () { balik(p); }); });   // 'pindah' = halaman sedang dimuat ulang penuh
    }

    D.addEventListener('touchstart', function (e) {
        if (sibuk) return;
        if (e.touches.length > 1) { if (t && t.jalan) balik(t); t = null; return; }
        var page = bolehTarik(e.target);
        t = page ? { el: page, x: e.touches[0].clientX, y: e.touches[0].clientY, jalan: false, siap: false } : null;
    }, { passive: true });

    D.addEventListener('touchmove', function (e) {
        if (!t) return;
        var dx = e.touches[0].clientX - t.x, dy = e.touches[0].clientY - t.y;
        if (!t.jalan) {
            var tegak = dy > 0 && dy >= Math.abs(dx);
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) { if (tegak && e.cancelable) e.preventDefault(); return; }
            if (!tegak || !e.cancelable || t.el.scrollTop > 0) { t = null; return; }   // geser samping (banner, foto) atau gulir biasa
            t.jalan = true; t.y += 4; dy -= 4;
            mulai(t);
        }
        if (!t.el.classList.contains('active')) { var p = t; t = null; balik(p); return; }
        e.preventDefault();
        var maks = t.tahan * 1.7;
        t.jarak = maks * (1 - Math.exp(-Math.max(0, dy) * .9 / maks));   // makin jauh makin berat
        gambar(t, t.jarak, t.batas);
        var siap = t.jarak >= t.batas;
        if (siap && !t.siap && navigator.vibrate) try { navigator.vibrate(12); } catch (x) { }
        t.siap = siap;
    }, { passive: false });

    D.addEventListener('touchend', function () {
        var p = t; t = null;
        if (p && p.jalan) (p.siap ? muat : balik)(p);
    });
    D.addEventListener('touchcancel', function () {
        var p = t; t = null;
        if (p && p.jalan) balik(p);
    });
})();
