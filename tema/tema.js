/* Tata letak tema Warna, Angin, dan Lapang di toko. Hanya dimuat saat salah satu tema itu dipakai (lihat pemuat di <head> index.html).
   Semua isi (nama, harga, foto, banner) diambil dari halaman yang sudah digambar script.js, jadi alur belinya tetap satu.
   Produk yang belum punya foto potongan memakai foto katalognya sendiri. */
(() => {
    'use strict';
    const T = document.documentElement.dataset.tema;
    if (!T || T === 'default' || T === 'ceria' || window.__temaJalan) return;
    window.__temaJalan = 1;
    const $ = (s, a = document) => a.querySelector(s), $$ = (s, a = document) => [...a.querySelectorAll(s)];
    const amati = (el, f) => el && new MutationObserver(f).observe(el, { childList: true });
    const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }, esc = s => String(s || '').replace(/[&<>"]/g, c => ESC[c]);

    /* ---------- Foto potongan (latar bening) per produk. Kunci = nama produk huruf kecil, spasi jadi "-".
       "warna" dipakai saat pembeli memilih warna itu. "dari" = ID foto katalog asal potongannya: kalau foto itu diganti di admin,
       potongannya tidak dipakai lagi dan foto baru dari admin yang tampil. Produk baru cukup ditambah satu baris di sini. ---------- */
    const POTONG = {
        'sweet-chaos': { utama: 'hitam', warna: [[/black|hitam/i, 'hitam'], [/white|putih/i, 'putih']], terang: 'putih', dari: 'gmo5otkp4xfyip2izk9s' },
        'scraf-lflw': { utama: 'scraf', dari: 'ogaskzp9f7bqsuhzvjh6' },
        'city-series-1-sleman': { utama: 'sleman', dari: 'cxwyvsibnhu8fzatpn1b' },
    };
    const kunci = n => String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const berkas = n => `/tema/potongan/${n}.webp`;
    const potong = nama => POTONG[kunci(nama)];
    const utama = p => T === 'angin' && p.terang || p.utama;
    // "City series #1- Sleman" jadi Sleman, "Fuck The Rules #1" jadi Rules
    const kata = nama => { const w = nama.replace(/\(.*?\)/g, ' ').match(/[A-Za-z]{2,}/g) || [nama]; return w[w.length - 1]; };

    /* ---------- Kartu: foto diganti potongannya kalau ada ---------- */
    function kartu(wadah) {
        $$('.card', wadah).forEach(k => {
            const p = potong($('h3', k)?.textContent.trim()), m = $('.card-media', k), i = m && $('img', m);
            if (!p || !i || m.classList.contains('potong') || !i.src.includes(p.dari)) return;
            m.classList.add('potong'); m.dataset.p = utama(p); i.src = berkas(utama(p));
        });
    }

    /* ---------- Pembuka beranda: Warna dan Angin memakai produk, Lapang memakai banner dari admin ---------- */
    const OMBAK = '<svg class="ombak" viewBox="0 0 390 91" preserveAspectRatio="none" aria-hidden="true"><path d="M0 52C70 8 128 6 196 38S322 88 390 30V91H0Z"/></svg>';
    // Potongan produk itu, asal foto katalognya di admin belum diganti
    const potongBerlaku = nama => {
        const p = potong(nama);
        const k = p && $$('#list-home, #list-katalog, #list-preorder, #list-arsip').flatMap(w => { kartu(w); return $$('.card', w); }).find(x => $('h3', x)?.textContent.trim() === nama);
        return k && !$('.card-media.potong', k) ? null : p;
    };
    const beranda = $('#home'), bungkus = $('.banner-wrap', beranda);
    let ke = 0, sidik = '';
    function daftar() {
        const ada = [], lihat = new Set();
        $$('#list-home .card, #list-katalog .card').forEach(k => {
            const a = $('h3 a', k), nama = $('h3', k).textContent.trim();
            if (!a || lihat.has(nama)) return;
            lihat.add(nama);
            const p = potongBerlaku(nama), i = $('.card-media img', k);
            ada.push({ nama, harga: ($('.price [data-harga]', k) || $('.price', k)).textContent.trim(), url: a.getAttribute('href'), klik: a.getAttribute('onclick') || '', foto: p ? berkas(utama(p)) : i?.getAttribute('src'), potong: !!p });
        });
        // Banner pertama di admin menentukan produk pertama dan kalimatnya
        const b = $('#bannerTrack .banner-slide'), url = b && $('a', b)?.getAttribute('href');
        const n = ada.findIndex(x => x.url === url);
        if (n >= 0) { const x = ada.splice(n, 1)[0]; const t = $('p', b)?.textContent.trim(); x.kalimat = t === x.nama ? '' : t; ada.unshift(x); }
        return ada.slice(0, 4);
    }
    function wadahPembuka(kelas) {
        let h = $('.pentas', beranda);
        if (!h) { h = document.createElement('section'); h.className = kelas; $('#barAtas').after(h); }
        return h;
    }
    function pembuka() {
        if (T === 'lapang') return lapang();
        const d = daftar();
        if (!d.length) return;
        const satu = $$('#bannerTrack .banner-slide').length < 2 && !$('#bannerTrack .banner-early');   // satu banner sudah diwakili pembuka ini, kecuali early pre-order yang punya hitungan mundur
        bungkus.hidden = satu;
        const s = JSON.stringify(d);
        if (s === sidik) return;
        sidik = s; ke = Math.min(ke, d.length - 1);
        const h = wadahPembuka('pentas');
        // Satu layar per produk di dalam rel yang digeser jari (gulir bawaan peramban, jadi gulir ke bawah tetap jalan)
        const layar = (x, i) => {
            const w = kata(x.nama), awal = x.nama.slice(0, x.nama.lastIndexOf(w)).trim(), akhir = x.nama.slice(x.nama.lastIndexOf(w)).trim();
            const tombol = `<a class="btn" href="${esc(x.url)}" onclick="${esc(x.klik)}">Pilih ukuran</a>`;
            const gbr = `<img class="tokoh" src="${esc(x.foto)}" alt="${esc(x.nama)}" draggable="false" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>`;
            const isi = T === 'warna'
                ? `<b class="raksasa" aria-hidden="true" style="--n:${w.length}">${esc(w)}</b>${gbr}<div class="ket"><h2>${esc(x.nama)}, ${esc(x.harga)}</h2>${x.kalimat ? `<p>${esc(x.kalimat)}</p>` : ''}${tombol}</div>`
                : `<h2 class="besar" style="--n:${Math.max(Math.min(awal.length, 9), akhir.length, 5)}">${awal ? `${esc(awal)} ` : ''}<i>${esc(akhir)}</i></h2>${gbr}<div class="ket"><b>${esc(x.harga)}</b>${tombol}</div>`;
            return `<div class="layar${x.potong ? '' : ' foto'}">${isi}</div>`;
        };
        h.innerHTML = `<div class="rel">${d.map(layar).join('')}</div>${T === 'angin' ? OMBAK : ''}`
            + (d.length > 1 ? `<div class="jejak">${d.map((y, i) => `<button type="button" data-ke="${i}" aria-label="${esc(y.nama)}"></button>`).join('')}</div>` : '');
        const rel = $('.rel', h), titik = $$('.jejak button', h);
        const tandai = () => titik.forEach((b, i) => i === ke ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
        rel.scrollLeft = ke * rel.clientWidth; tandai();
        rel.addEventListener('scroll', () => { const n = Math.round(rel.scrollLeft / (rel.clientWidth || 1)); if (n !== ke) { ke = n; tandai(); } }, { passive: true });
        // Foto produk berikutnya disiapkan setelah halaman selesai dimuat, supaya sudah ada saat digeser
        const siapkan = () => $$('.tokoh', rel).forEach(i => { i.loading = 'eager'; });
        if (document.readyState === 'complete') siapkan(); else addEventListener('load', siapkan, { once: true });
        h.onclick = e => {
            const b = e.target.closest('button[data-ke]');
            if (b) rel.scrollTo({ left: b.dataset.ke * rel.clientWidth, behavior: 'smooth' });
            else if (e.target.matches('.tokoh')) $('.btn', e.target.parentElement).click();   // fotonya membuka produk itu juga
        };
    }
    function lapang() {
        const s = $('.banner-slider', bungkus), t = $('#bannerTrack');
        if (!s) return;
        if (!$('.merek', s)) s.insertAdjacentHTML('beforeend', '<b class="merek" aria-hidden="true">GLORIAM</b>');
        const kosong = !t.children.length && s.style.display === 'none', lama = $('.pentas', beranda);
        if (lama) lama.hidden = !kosong;
        if (!kosong) return;
        const x = daftar()[0];   // admin mematikan semua banner: pakai produk pertama
        if (!x) return;
        wadahPembuka('pentas banner-slider').innerHTML = `<img class="tokoh${x.potong ? ' potong' : ''}" src="${esc(x.foto)}" alt=""><b class="merek" aria-hidden="true">GLORIAM</b><div class="banner-content"><h3>${esc(x.nama)}</h3><p>${esc(x.harga)}</p><a href="${esc(x.url)}" onclick="${esc(x.klik)}">Lihat produk</a></div>`;
    }
    ['list-home', 'list-katalog', 'list-preorder', 'list-arsip'].forEach(id => {
        const w = document.getElementById(id);
        if (!w) return;
        kartu(w);
        amati(w, () => { kartu(w); if (id === 'list-home' || id === 'list-katalog') pembuka(); });
    });
    pembuka();
    amati($('#bannerTrack'), pembuka);

    /* ---------- Judul bagian ---------- */
    const kepala = $('#homeProduk .sec-head');
    if (T === 'warna') kepala.insertAdjacentHTML('beforeend', `<nav class="tab" aria-label="Produk">${[['katalog', 'Semua'], ['preorder', 'Pre order'], ['arsip', 'Arsip']].map(([p, l]) => `<a href="/${p}" onclick="return navLink(event,'${p}')">${l}</a>`).join('')}</nav>`);
    if (T === 'angin') $('#homeProduk').insertAdjacentHTML('beforebegin', '<p class="bisik">make stand with pride</p>');
    if (T === 'lapang') {   // kotak cek pesanan di bawah beranda, diteruskan ke halaman Cek Pesanan yang asli
        $('.feed', beranda).insertAdjacentHTML('beforeend', `<section class="cek"><h2>Make stand with pride</h2><p>Pantau pesananmu dengan ID pesanan.</p><form><input type="text" aria-label="ID pesanan, email, atau nomor HP" placeholder="${esc($('#pantauInput')?.placeholder)}" autocomplete="off"><button type="submit">Cek pesanan</button></form></section>`);
        $('.cek form', beranda).addEventListener('submit', e => {
            e.preventDefault();
            const v = $('.cek input', beranda).value.trim();
            window.showPage('pantau');
            if (v) { $('#pantauInput').value = v; window.cekPantau(); }
        });
    }

    /* ---------- Halaman produk: potongan jadi foto pertama dan ikut warna yang dipilih. Foto aslinya tetap sesudahnya ---------- */
    const foto = $('#detImgs');
    const pilihWarna = p => { const w = $('#colorArea .option-box .active')?.textContent || ''; return (p.warna || []).find(([r]) => r.test(w))?.[1] || utama(p); };
    function panggung() {
        const nama = $('#detName').textContent.trim(), p = potongBerlaku(nama);
        if (!p || !foto.children.length || $('.panggung', foto)) return;
        const w = kata(nama), d = document.createElement('div'), n = pilihWarna(p);
        d.className = 'panggung'; d.dataset.p = n;
        d.innerHTML = `${T === 'warna' ? `<b class="raksasa" aria-hidden="true" style="--n:${w.length}">${esc(w)}</b>` : ''}<img src="${berkas(n)}" alt="${esc(nama)}">${T === 'angin' ? OMBAK : ''}`;
        foto.prepend(d); foto.scrollLeft = 0; foto.dispatchEvent(new Event('scroll'));
    }
    amati(foto, panggung); panggung();
    new MutationObserver(() => {
        const g = $('.panggung', foto), p = potong($('#detName').textContent.trim());
        if (!g || !p) return;
        const n = pilihWarna(p);
        if (g.dataset.p !== n) { g.dataset.p = n; $('img', g).src = berkas(n); foto.scrollTo({ left: 0, behavior: 'smooth' }); }   // foto warnanya dibawa ke layar
    }).observe($('#colorArea'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

    /* ---------- Tanda "sedang melihat contoh" dari tombol Lihat dulu di admin ---------- */
    let contoh = null;
    try { contoh = sessionStorage.getItem('temaContoh'); } catch { }
    if (contoh) {
        const b = document.createElement('div'); b.className = 'tema-contoh';
        b.innerHTML = `<span>Contoh tema ${T[0].toUpperCase() + T.slice(1)}, belum dipakai</span><button type="button">Tutup</button>`;
        $('button', b).onclick = () => { location.href = location.pathname + '?tema=tutup'; };
        document.body.append(b);
    }
})();
