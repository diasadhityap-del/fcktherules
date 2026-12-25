/* Gerak toko: judul naik kata demi kata, foto terbuka pelan, foto kartu meluncur ke halaman produk dan ke keranjang, banner bergeser
   halus saat digulir. Bahasa geraknya mengikuti templat Wfactory: pelan di ujung, tanpa pantulan, tanpa benda tambahan.
   Tanpa file ini, atau saat pengunjung meminta gerak dikurangi, toko tampil dan berjalan seperti biasa. */
(() => {
    'use strict';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;
    const $ = (s, a = document) => a.querySelector(s), $$ = (s, a = document) => [...a.querySelectorAll(s)];
    const HALUS = 'cubic-bezier(.22,.7,.16,1)', jepit = (v, a, b) => v < a ? a : v > b ? b : v;

    /* Kata naik dari balik garis. Teks aslinya tetap satu untuk pembaca layar */
    function naik(el, tunda = 0) {
        if (el.dataset.gerak) return; el.dataset.gerak = '1'; let k = 0;
        [...el.childNodes].forEach(n => {
            if (n.nodeType !== 3 && n.nodeName !== 'SMALL') return;
            const teks = n.textContent.trim(); if (!teks) return;
            const w = document.createElement('span'), a = document.createElement('span'), b = document.createElement('span');
            a.className = 'sr-only'; a.textContent = teks; b.setAttribute('aria-hidden', 'true');
            teks.split(/\s+/).forEach((kata, i) => {
                if (i) b.append(' ');
                const luar = document.createElement('span'), dalam = document.createElement('span'); luar.className = 'kata-gerak'; dalam.textContent = kata; luar.append(dalam); b.append(luar);
                dalam.animate([{ transform: 'translateY(115%)' }, { transform: 'none' }], { duration: 1000, delay: tunda + k++ * 80, easing: HALUS, fill: 'backwards' });
            });
            w.append(a, b); if (n.nodeType === 3) n.replaceWith(w); else n.replaceChildren(w);
        });
    }

    /* ---------- Muncul saat digulir ---------- */
    const JUDUL = '.sec-title, .page-title', FOTO = '.card-media img, .gallery-grid > img';
    const SASARAN = '.products > .card, .gallery-grid > img, #homeJurnalBody > *, #homeDiskusiBody > *, .foot-in, .about .eco dt, .about .eco dd, ' + JUDUL;
    const sudah = new Set();
    // Kunci isi, bukan elemen: daftar produk digambar ulang tiap data berubah dan tidak boleh beranimasi lagi
    const kunci = e => (e.parentElement && e.parentElement.id || '') + '|' + (($('h3', e) || e).textContent.trim() || e.src || '').slice(0, 80);
    const amat = new IntersectionObserver(l => {
        let i = 0;
        l.filter(x => x.isIntersecting).forEach(({ target: e }) => {
            amat.unobserve(e); e.classList.remove('gerak-tunggu');
            if (e.matches(JUDUL)) return naik(e);
            sudah.add(kunci(e)); const tunda = Math.min(i++, 7) * 90, foto = e.matches(FOTO) ? e : $('.card-media img', e);
            e.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: tunda, easing: HALUS, fill: 'backwards' });
            if (foto && foto !== e) foto.animate([{ clipPath: 'inset(100% 0 0 0)', transform: 'scale(1.16)' }, { clipPath: 'inset(0)', transform: 'none' }], { duration: 1200, delay: tunda + 80, easing: HALUS, fill: 'backwards' });
        });
    }, { threshold: .1 });
    function siapkan(hal) {
        $$(SASARAN, hal).forEach(e => {
            if (e.dataset.amat) return; e.dataset.amat = '1';
            if (e.matches(JUDUL)) { if (!e.dataset.gerak) amat.observe(e); return; }
            if (sudah.has(kunci(e))) return; e.classList.add('gerak-tunggu'); amat.observe(e);
        });
    }

    /* ---------- Foto meluncur dari satu tempat ke tempat lain ---------- */
    function luncur(asal, tujuan, src, { lama, pudar, usai }) {
        if (!asal.width || !tujuan.width) return usai();
        const g = document.createElement('img'); g.src = src; g.alt = ''; g.className = 'foto-luncur';
        g.style.cssText = `left:${asal.left}px;top:${asal.top}px;width:${asal.width}px;height:${asal.height}px`; document.body.append(g);
        const dx = tujuan.left + tujuan.width / 2 - asal.left - asal.width / 2, dy = tujuan.top + tujuan.height / 2 - asal.top - asal.height / 2;
        const a = g.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .55 }, { transform: `translate(${dx}px,${dy}px) scale(${tujuan.width / asal.width})`, opacity: pudar }], { duration: lama, easing: 'cubic-bezier(.5,0,.1,1)', fill: 'forwards' });
        a.onfinish = a.oncancel = () => { g.remove(); usai(); };
    }
    function dariKartu(e) {
        const kartu = e.target.closest('.card'); if (!kartu || !e.target.closest('a, button:not(:disabled)') || e.metaKey || e.ctrlKey || e.shiftKey) return;
        const f = $('.card-media img', kartu); if (!f || !f.complete) return; const r = f.getBoundingClientRect(), src = f.currentSrc || f.src;
        requestAnimationFrame(() => {
            const d = $('#detail'), w = d && d.classList.contains('active') && $('.img-slider', d); if (!w) return;
            const p = $('img', w) || w, t = p.getBoundingClientRect(), lebar = t.width || Math.min(innerWidth - 40, 480);
            w.style.opacity = '0';
            luncur(r, { left: t.left, top: Math.max(60, t.top), width: lebar, height: lebar * 1.25 }, src, { lama: 700, pudar: 0, usai() { } });
            setTimeout(() => { w.style.opacity = ''; w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }); }, 400);
            $$('.detail-container > :not(.steps):not(.img-slider)', d).forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(20px)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay: 220 + i * 60, easing: HALUS, fill: 'backwards' }));
        });
    }
    function keKeranjang() {
        const b = $('#cartBadge'), t = $('#floatingCartBtn'); if (!b || !t) return; let n = Number(b.textContent) || 0;
        new MutationObserver(() => {
            const m = Number(b.textContent) || 0, tambah = m > n; n = m; if (!tambah || !$('#detail.active')) return;
            const f = $('#detail .img-slider img'); if (!f) return; const r = f.getBoundingClientRect(), s = Math.min(150, r.width);
            luncur({ left: r.left + (r.width - s) / 2, top: Math.max(70, r.top + (r.height - s) / 2), width: s, height: s }, t.getBoundingClientRect(), f.currentSrc || f.src, { lama: 800, pudar: 0, usai() { t.animate([{ transform: 'none' }, { transform: 'scale(1.1)' }, { transform: 'none' }], { duration: 500, easing: 'ease-in-out' }); } });
        }).observe(b, { childList: true, characterData: true, subtree: true });
    }

    /* ---------- Banner: masuk pelan, lalu bergeser lebih lambat dari halamannya ---------- */
    function banner() {
        const T = $('#bannerTrack'), hal = $('#home'); if (!T || !hal) return; let sekali = false, antre = 0;
        const masuk = () => {
            if (sekali || !T.children.length) return; sekali = true; const s = T.firstElementChild, g = $('.banner-foto img', s), k = $('.banner-content', s);
            if (g) g.animate([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 1800, easing: HALUS });
            if (k) [...k.children].forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 250 + i * 90, easing: HALUS, fill: 'backwards' }));
        };
        masuk(); new MutationObserver(masuk).observe(T, { childList: true });
        hal.addEventListener('scroll', () => { if (!antre) antre = requestAnimationFrame(() => { antre = 0; if (hal.scrollTop < innerHeight) T.style.setProperty('--geser', (hal.scrollTop * .18).toFixed(1) + 'px'); }); }, { passive: true });
    }

    /* Kalimat pembuka Tentang menjadi jelas kata demi kata mengikuti guliran */
    function terbaca() {
        const hal = $('#tentang'), P = $$('.about > p:not(.eyebrow):not(.sign):not(.stack)', hal || document.createElement('i')).filter(p => !p.children.length).slice(0, 4); if (!P.length) return;
        const K = P.map(p => { const t = p.textContent.trim(); p.innerHTML = '<span class="sr-only"></span><span aria-hidden="true"></span>'; p.firstChild.textContent = t; return t.split(/\s+/).map(x => { const s = document.createElement('span'); s.className = 'kata-baca'; s.textContent = x; p.lastChild.append(s, ' '); return s; }); });
        let antre = 0; const hitung = () => { antre = 0; const H = innerHeight; P.forEach((p, i) => { const r = p.getBoundingClientRect(), m = jepit((H * .94 - r.top) / (H * .3 + r.height), 0, 1) * (K[i].length + 6); K[i].forEach((s, j) => { s.style.opacity = (.22 + .78 * jepit((m - j) / 6, 0, 1)).toFixed(2); }); }); };
        const minta = () => { if (!antre) antre = requestAnimationFrame(hitung); };
        hal.addEventListener('scroll', minta, { passive: true }); addEventListener('resize', minta); new MutationObserver(minta).observe(hal, { attributes: true, attributeFilter: ['class'] }); hitung();
    }

    function mulai() {
        const H = $$('.page'); let antre = 0;
        const segarkan = () => { if (!antre) antre = requestAnimationFrame(() => { antre = 0; const h = H.find(p => p.classList.contains('active')); if (h) siapkan(h); }); };
        // Halaman lain tertumpuk di tempat yang sama, jadi hanya yang sedang aktif yang disiapkan
        H.forEach(p => { new MutationObserver(segarkan).observe(p, { attributes: true, attributeFilter: ['class'] }); $$('.products, .gallery-grid, #homeJurnalBody, #homeDiskusiBody', p).forEach(w => new MutationObserver(segarkan).observe(w, { childList: true })); });
        segarkan(); banner(); terbaca(); document.addEventListener('click', dariKartu, true); keKeranjang();
    }
    // Tunggu layar pembuka selesai supaya gerakan pertamanya kelihatan
    const tirai = $('#loader');
    if (!tirai || tirai.classList.contains('hide')) mulai();
    else { const o = new MutationObserver(() => { if (tirai.classList.contains('hide')) { o.disconnect(); mulai(); } }); o.observe(tirai, { attributes: true, attributeFilter: ['class'] }); }
})();
