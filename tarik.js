/* Tarik ke bawah untuk memuat ulang (HP), sama di semua tema. Warnanya mengikuti variabel tema.
   Yang dimuat ulang diatur window.segarkanToko(idHalaman) di script.js. Di halaman isian pesanan fitur ini mati
   supaya data yang sedang diketik tidak hilang.
   Ikon bawaan: tombol refresh hitam di latar putih. Kalau admin mengunggah logo (Lain-lain > Animasi Logo), logonya mencair jadi
   tombol itu saat memuat, lalu jadi logo lagi. Data: Firestore settings/tarikLogo { logo }; penggambarnya logo-cair.js. */
(function () {
    'use strict';
    var D = document, MATI = ['form', 'summary', 'cartForm', 'cartSummary'], CELAH = 76, MIN_PUTAR = 750;
    if (!('ontouchstart' in window) && !navigator.maxTouchPoints) return;

    var TENANG = !!(window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches);

    var gaya = D.createElement('style');
    gaya.textContent =
        'html,body,.page{overscroll-behavior-y:none}' +
        '#tarik{position:fixed;top:0;left:0;right:0;height:0;z-index:5;pointer-events:none;visibility:hidden;overflow:hidden}' +
        '#tarik.ada{visibility:visible}' +
        '#tarik.gelap{background:var(--ink,#171717)}' +
        '#tarik i{position:absolute;left:50%;top:0;width:39px;height:39px;margin:-19.5px 0 0 -19.5px;border-radius:50%;background:#fff;color:#111;box-shadow:0 1px 5px rgba(0,0,0,.2);will-change:transform}' +
        '#tarik svg,#tarik canvas{width:100%;height:100%;display:block}' +
        '#tarik.logo i{width:150px;height:64px;margin:-32px 0 0 -75px;border-radius:0;background:none;box-shadow:none}' +
        '#tarik.lepas,#tarik.lepas i{transition:height .38s cubic-bezier(.22,1,.36,1),transform .38s cubic-bezier(.22,1,.36,1),opacity .25s}' +
        '#tarik.putar svg{animation:tarik-putar .82s linear infinite}' +
        '@keyframes tarik-putar{to{transform:rotate(360deg)}}' +
        '@keyframes tarik-kedip{50%{opacity:.35}}' +
        '@media (prefers-reduced-motion:reduce){#tarik.putar svg{animation-duration:2.4s}#tarik.putar canvas{animation:tarik-kedip 1.6s ease-in-out infinite}}';
    D.head.appendChild(gaya);

    var el = D.createElement('div');
    el.id = 'tarik'; el.setAttribute('role', 'status');
    el.innerHTML = '<i aria-hidden="true"><svg viewBox="-19.5 -19.5 39 39"><g transform="rotate(-60)"><path d="M10.23 4.57A11.2 11.2 0 1 1 10.23-4.57" fill="none" stroke="currentColor" stroke-width="5.6"/><path d="M4-7.8H16.8L10.4.8z" fill="currentColor"/></g></svg></i>';
    D.body.appendChild(el);
    var ikon = el.firstChild, svg = ikon.firstChild;

    var t = null, sibuk = false;   // t = tarikan yang sedang berjalan
    var cair = null, ganti = null, terakhir = '';   // cair = logo yang terpasang, ganti = pemasang yang menunggu tarikan berikutnya

    /* ---- logo dari admin ---- */
    function alamat(u) { return /^https:\/\/res\.cloudinary\.com\/[\w\-.\/,%]+$/.test(u || '') ? u : ''; }
    function penggambar() {   // hanya dimuat kalau ada logonya
        return window.LogoCair ? Promise.resolve() : new Promise(function (ok, gagal) {
            var s = D.createElement('script'); s.src = '/logo-cair.js?v=1'; s.onload = ok; s.onerror = gagal; D.head.appendChild(s);
        });
    }
    function siapkan(u) {
        if (u === terakhir) return;
        terakhir = u;
        if (!u) { ganti = function () { ikon.innerHTML = ''; ikon.appendChild(svg); el.classList.remove('logo'); cair = null; }; return; }
        penggambar().then(function () {
            return new Promise(function (ok, gagal) { var g = new Image(); g.crossOrigin = 'anonymous'; g.onload = function () { ok(g); }; g.onerror = gagal; g.src = u; });
        }).then(function (g) {
            if (terakhir !== u) return;
            var k = D.createElement('canvas'), c = window.LogoCair.pasang(k, g);
            ganti = function () { ikon.innerHTML = ''; ikon.appendChild(k); el.classList.add('logo'); cair = c; };
        }).catch(function () { if (terakhir === u) terakhir = '?'; });   // gagal: tetap ikon yang sekarang
    }
    function tanya() {
        fetch('https://firestore.googleapis.com/v1/projects/fvcktherules-store/databases/(default)/documents/settings/tarikLogo?key=AIzaSyCVL_C4opQiKC6fNG_Rw4l-519rQZICH58')
            .then(function (r) { if (r.status === 404) return {}; if (!r.ok) throw 0; return r.json(); })
            .then(function (j) {
                var u = alamat(((j.fields || {}).logo || {}).stringValue);
                try { u ? localStorage.setItem('tarikLogo', u) : localStorage.removeItem('tarikLogo'); } catch (x) { }
                siapkan(u);
            }).catch(function () { });   // tidak terjawab: tetap pakai yang terakhir
    }
    setTimeout(function () {
        try { siapkan(alamat(localStorage.getItem('tarikLogo'))); } catch (x) { }
        setTimeout(tanya, 900);
    }, 600);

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
        if (!tahan && !cair) svg.style.transform = 'rotate(' + Math.round(maju * 300) + 'deg)';
    }

    function mulai(p) {
        if (ganti) { ganti(); ganti = null; }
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
            if (cair) cair.diam();
            sibuk = false;
        }, 400);
    }

    function muat(p) {
        sibuk = true;
        el.classList.add('lepas', 'putar');
        el.setAttribute('aria-label', 'Memuat ulang');
        svg.style.transform = '';
        if (cair && !TENANG) cair.mulai();
        tanya();
        p.el.style.transition = 'transform .3s cubic-bezier(.22,1,.36,1)';
        gambar(p, p.tahan, p.tahan, true);
        var kerja = window.segarkanToko ? window.segarkanToko(p.el.id) : (location.reload(), 'pindah');
        Promise.all([Promise.resolve(kerja).catch(function () { }), new Promise(function (ok) { setTimeout(ok, cair && !TENANG ? 1450 : MIN_PUTAR); })])
            .then(function (h) { if (h[0] === 'pindah') return;
                if (!cair || TENANG) return balik(p);
                return cair.selesai().then(function () { setTimeout(function () { balik(p); }, 260); });   // sebentar terlihat sebagai logo
            });   // 'pindah' = halaman sedang dimuat ulang penuh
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
