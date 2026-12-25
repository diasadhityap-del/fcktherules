/* Gerak toko: saat digulir semuanya fade up yang sama, foto kartu meluncur ke halaman produk dan ke keranjang saat diklik.
   Pelan di ujung, tanpa pantulan, tanpa benda tambahan.
   Tanpa file ini, atau saat pengunjung meminta gerak dikurangi, toko tampil dan berjalan seperti biasa. */
(() => {
    'use strict';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;
    const $ = (s, a = document) => a.querySelector(s), $$ = (s, a = document) => [...a.querySelectorAll(s)];
    const HALUS = 'cubic-bezier(.22,.7,.16,1)';

    /* ---------- Fade up saat digulir ---------- */
    const SASARAN = '.sec-title, .page-title, .products > .card, .gallery-grid > img, #homeJurnalBody > *, #homeDiskusiBody > *, .foot-in, .about > p, .about .eco dt, .about .eco dd';
    const sudah = new Set();
    // Kunci isi, bukan elemen: daftar produk digambar ulang tiap data berubah dan tidak boleh beranimasi lagi
    const kunci = e => (e.parentElement && e.parentElement.id || '') + '|' + (($('h3', e) || e).textContent.trim() || e.src || '').slice(0, 80);
    const amat = new IntersectionObserver(l => {
        let i = 0;
        l.filter(x => x.isIntersecting).forEach(({ target: e }) => {
            amat.unobserve(e); e.classList.remove('gerak-tunggu');
            sudah.add(kunci(e));
            e.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay: Math.min(i++, 7) * 80, easing: HALUS, fill: 'backwards' });
        });
    }, { threshold: .1 });
    function siapkan(hal) {
        $$(SASARAN, hal).forEach(e => {
            if (e.dataset.amat) return; e.dataset.amat = '1';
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

    /* ---------- Banner: masuk pelan sekali saat toko dibuka ---------- */
    function banner() {
        const T = $('#bannerTrack'); if (!T) return; let sekali = false;
        const masuk = () => {
            if (sekali || !T.children.length) return; sekali = true; const s = T.firstElementChild, g = $('.banner-foto img', s), k = $('.banner-content', s);
            if (g) g.animate([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 1800, easing: HALUS });
            if (k) [...k.children].forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 250 + i * 90, easing: HALUS, fill: 'backwards' }));
        };
        masuk(); new MutationObserver(masuk).observe(T, { childList: true });
    }

    /* ---------- Gulir mulus (Lenis) untuk mouse dan trackpad. Layar sentuh sudah mulus sendiri, jadi tidak ikut mengunduh ---------- */
    function gulirMulus(H) {
        if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        const js = document.createElement('script'); js.src = '/lenis.min.js?v=1.3.32';
        js.onload = () => {
            let lenis = null;
            // Tiap halaman punya gulirannya sendiri. Dibuat ulang saat berpindah supaya sisa gerak halaman lama tidak terbawa
            const pasang = () => {
                if (lenis) lenis.destroy(); const h = H.find(p => p.classList.contains('active'));
                lenis = h ? new window.Lenis({ wrapper: h, content: h, naiveDimensions: true, allowNestedScroll: true, autoRaf: true, lerp: .11 }) : null;
            };
            const o = new MutationObserver(l => { if (l.some(m => !/\bactive\b/.test(m.oldValue || '') && m.target.classList.contains('active'))) pasang(); });
            H.forEach(p => o.observe(p, { attributes: true, attributeFilter: ['class'], attributeOldValue: true })); pasang();
        };
        document.head.append(js);
    }

    function mulai() {
        const H = $$('.page'); let antre = 0;
        const segarkan = () => { if (!antre) antre = requestAnimationFrame(() => { antre = 0; const h = H.find(p => p.classList.contains('active')); if (h) siapkan(h); }); };
        // Halaman lain tertumpuk di tempat yang sama, jadi hanya yang sedang aktif yang disiapkan
        H.forEach(p => { new MutationObserver(segarkan).observe(p, { attributes: true, attributeFilter: ['class'] }); $$('.products, .gallery-grid, #homeJurnalBody, #homeDiskusiBody', p).forEach(w => new MutationObserver(segarkan).observe(w, { childList: true })); });
        segarkan(); banner(); document.addEventListener('click', dariKartu, true); keKeranjang(); gulirMulus(H);
    }
    // Tunggu layar pembuka selesai supaya gerakan pertamanya kelihatan
    const tirai = $('#loader');
    if (!tirai || tirai.classList.contains('hide')) mulai();
    else { const o = new MutationObserver(() => { if (tirai.classList.contains('hide')) { o.disconnect(); mulai(); } }); o.observe(tirai, { attributes: true, attributeFilter: ['class'] }); }
})();
