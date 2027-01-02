/* Tarik ke bawah untuk memuat ulang (HP), sama di semua tema. Warnanya mengikuti variabel tema.
   Yang dimuat ulang diatur window.segarkanToko(idHalaman) di script.js. Di halaman isian pesanan fitur ini mati
   supaya data yang sedang diketik tidak hilang. */
(function () {
    'use strict';
    var D = document, MATI = ['form', 'summary', 'cartForm', 'cartSummary'], CELAH = 76, MIN_PUTAR = 750;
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
        '@media (prefers-reduced-motion:reduce){#tarik.putar svg{animation-duration:2.4s}}';
    D.head.appendChild(gaya);

    var el = D.createElement('div');
    el.id = 'tarik'; el.setAttribute('role', 'status');
    el.innerHTML = '<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.5 2.8v4.6h-4.6"/></svg></i>';
    D.body.appendChild(el);
    var ikon = el.firstChild, svg = ikon.firstChild;

    var t = null, sibuk = false;   // t = tarikan yang sedang berjalan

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
        if (!tahan) svg.style.transform = 'rotate(' + Math.round(maju * 300) + 'deg)';
    }

    function mulai(p) {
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
            sibuk = false;
        }, 400);
    }

    function muat(p) {
        sibuk = true;
        el.classList.add('lepas', 'putar');
        el.setAttribute('aria-label', 'Memuat ulang');
        svg.style.transform = '';
        p.el.style.transition = 'transform .3s cubic-bezier(.22,1,.36,1)';
        gambar(p, p.tahan, p.tahan, true);
        var kerja = window.segarkanToko ? window.segarkanToko(p.el.id) : (location.reload(), 'pindah');
        Promise.all([Promise.resolve(kerja).catch(function () { }), new Promise(function (ok) { setTimeout(ok, MIN_PUTAR); })])
            .then(function (h) { if (h[0] !== 'pindah') balik(p); });   // 'pindah' = halaman sedang dimuat ulang penuh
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
