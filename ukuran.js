/* Tab "Cari ukuran" di Panduan Ukuran. script.js dan shop.js di game memanggil cariUkuran() saat tabnya dibuka.
   Sarannya dihitung dari tabel ukuran di admin.
   Tinggi dan berat hanya disimpan di HP pembeli, tidak pernah dikirim. */
const css = new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('ukuran.css?v=2', import.meta.url).href; l.onload = l.onerror = ok; document.head.append(l); });
const PX = 9;   // jarak antar garis penggaris
const KOLOM = { t: { nama: 'Tinggi', satuan: 'cm', min: 130, maks: 210, awal: 165, kosong: '000' }, b: { nama: 'Berat', satuan: 'kg', min: 30, maks: 200, awal: 60, kosong: '00' } };
const ALASAN = {
    tinggi: 'Naik ukuran supaya panjangnya cukup.',
    ketat: 'Ini ukuran terbesar kami, jatuhnya ketat.',
    mentok: 'Ini sudah ukuran terbesar kami.',
    longgar: 'Ini sudah longgar di badanmu.',
    kecil: 'Ini ukuran terkecil kami, jatuhnya agak longgar.',
    besar: 'Ukuran terkecil kami masih kebesaran.'
};
const tenang = matchMedia('(prefers-reduced-motion: reduce)');
let wadah = null, opsi = null, badan = {}, kolom = {}, hurufTampil = '', kenaTampil = null, tindakan = null;
const $ = s => wadah.querySelector(s);

function buatIsi(el) {
    wadah = el; wadah.classList.add('uk');
    wadah.innerHTML = `
        <div class="uk-lapangan" aria-hidden="true"><div class="uk-huruf"></div><svg class="uk-pemain" viewBox="0 0 640 370"><use href="/tekel.svg#badan"/><use class="uk-tanah" href="/tekel.svg#tanah"/></svg></div>
        <div class="uk-angka">${Object.entries(KOLOM).map(([k, p]) => `<div data-kolom="${k}">
            <label><span>${p.nama}</span><span class="uk-nilai"><input type="text" inputmode="numeric" maxlength="3" autocomplete="off" enterkeyhint="${k === 't' ? 'next' : 'done'}" placeholder="${p.kosong}" aria-label="${p.nama} badan dalam ${p.satuan}">${p.satuan}</span></label>
            <div class="uk-jendela"><div class="uk-garis" tabindex="-1" aria-hidden="true"><i style="width:${(p.maks - p.min) * PX + 1}px"></i></div></div>
        </div>`).join('')}</div>
        <label class="uk-longgar"><span>Suka agak longgar</span><input type="checkbox" role="switch"></label>
        <p class="uk-hasil" role="status"></p>
        <button type="button" class="btn-main uk-pakai"></button>`;
    for (const k in KOLOM) kolom[k] = pasangKolom(k, $(`[data-kolom="${k}"]`));
    $('.uk-longgar input').onchange = e => { badan.longgar = e.target.checked; gambar(); };
    $('.uk-pakai').onclick = () => tindakan && tindakan();
    document.addEventListener('tabel-ukuran', () => wadah.classList.contains('buka') && gambar());    // angka dari admin berubah atau baru datang
    // Keyboard HP menutupi bagian bawah layar: kartunya dinaikkan dan dirapatkan supaya hasilnya tetap terlihat.
    const v = window.visualViewport;
    if (!v) return;
    const naik = () => {
        const m = wadah.closest('.modal-overlay');   // di game kartunya dibuat baru tiap dibuka
        if (!m) return;
        const k = Math.max(0, innerHeight - v.height - v.offsetTop), diKolom = document.activeElement?.matches('.uk-nilai input');
        const ada = k > 80 || (diKolom && innerHeight < 480 && matchMedia('(pointer: coarse)').matches);   // browser dalam aplikasi mengecilkan halamannya, bukan menutupinya
        m.style.setProperty('--papan-ketik', `${k > 80 ? Math.round(k) : 0}px`);
        if (m.classList.toggle('mengetik', ada) || !wadah.classList.contains('buka')) return;
        for (const x in kolom) kolom[x].luruskan();   // penggaris yang tadi disembunyikan kembali ke angkanya
    };
    v.addEventListener('resize', naik); v.addEventListener('scroll', naik); naik();
}

const jepit = (k, v) => Math.min(KOLOM[k].maks, Math.max(KOLOM[k].min, v)), sah = (k, v) => v === jepit(k, v);
/* Satu kolom: angkanya bisa diketik, atau penggaris di bawahnya digeser. Nilai baru ada setelah pembeli menyentuhnya,
   supaya tidak ada saran ukuran dari angka yang bukan miliknya. */
function pasangKolom(k, el) {
    const { min, awal } = KOLOM[k], jalur = el.querySelector('.uk-garis'), input = el.querySelector('input');
    const ke = v => { jalur.scrollLeft = (v - min) * PX; }, tulis = v => { input.value = v ?? ''; input.style.width = `${(input.value || input.placeholder).length + .06}ch`; };
    let disentuh = false, tahan = null, digeser = false, diam = 0;
    const geser = v => { if (badan[k] === v) return; badan[k] = v; tulis(v); gambar(); };
    const mulai = () => { disentuh = true; if (document.activeElement === input) input.blur(); };

    jalur.addEventListener('touchstart', mulai, { passive: true });
    jalur.addEventListener('wheel', e => { if (e.deltaX) mulai(); }, { passive: true });
    jalur.addEventListener('scroll', () => {
        if (!disentuh) return;
        geser(jepit(k, Math.round(jalur.scrollLeft / PX) + min));
        clearTimeout(diam); diam = setTimeout(() => { if (!tahan && disentuh) ke(badan[k]); }, 160);   // berhenti tepat di garis
    }, { passive: true });
    jalur.addEventListener('pointerdown', e => {   // di HP geserannya bawaan browser, mouse dibantu di sini
        digeser = false;
        if (e.pointerType !== 'mouse' || e.button) return;
        mulai(); tahan = { x: e.clientX, s: jalur.scrollLeft }; jalur.setPointerCapture(e.pointerId);
    });
    jalur.addEventListener('pointermove', e => { if (!tahan) return; const d = e.clientX - tahan.x; if (Math.abs(d) > 4) digeser = true; if (digeser) jalur.scrollLeft = tahan.s - d; });
    const lepas = () => { if (!tahan) return; tahan = null; if (digeser) ke(badan[k] ?? awal); };
    jalur.addEventListener('pointerup', lepas); jalur.addEventListener('pointercancel', lepas);
    jalur.addEventListener('click', e => {   // ketuk satu garis = pilih angka itu
        if (digeser) return;
        const r = jalur.getBoundingClientRect(), v = jepit(k, Math.round((jalur.scrollLeft + e.clientX - r.left - r.width / 2) / PX) + min);
        disentuh = true; geser(v);
        jalur.scrollTo({ left: (v - min) * PX, behavior: tenang.matches ? 'auto' : 'smooth' });
    });

    input.addEventListener('focus', () => { disentuh = false; input.select(); });
    input.addEventListener('input', () => {
        tulis(input.value.replace(/[.,].*$/, '').replace(/\D/g, ''));   // 65,5 dibaca 65
        const v = Number(input.value);
        if (!sah(k, v)) return;   // belum selesai diketik
        ke(v); badan[k] = v; gambar();
        if (k === 't' && !badan.b) kolom.b.input.focus();
    });
    input.addEventListener('blur', () => { const v = Number(input.value); badan[k] = sah(k, v) ? v : null; gambar(); });
    input.addEventListener('keydown', e => {
        const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
        if (d) { e.preventDefault(); const v = jepit(k, (badan[k] ?? awal) + d); ke(v); geser(v); }
        else if (e.key === 'Enter') { e.preventDefault(); if (k === 't') kolom.b.input.focus(); else input.blur(); }
    });
    const luruskan = () => { if (disentuh) return; ke(badan[k] ?? awal); };
    return { input, luruskan, siap() { disentuh = false; if (!sah(k, badan[k])) badan[k] = null; luruskan(); tulis(badan[k]); } };
}

/* Lapangan: pemain meluncur sampai ukuran yang disarankan, hurufnya terpental, ukuran yang terlalu kecil terlewati. */
function gambarLapangan(tabel, i) {
    const baris = $('.uk-huruf'), nama = tabel.map(x => x.u).join(), n = tabel.length;
    if (nama !== hurufTampil) {
        hurufTampil = nama;
        baris.replaceChildren(...tabel.map((x, j) => { const s = document.createElement('span'); s.textContent = x.u; s.style.left = `${n > 1 ? 30 + j * 62 / (n - 1) : 60}%`; return s; }));
    }
    const W = baris.clientWidth, pemain = $('.uk-pemain'), P = pemain.clientWidth;
    const kaki = i === null ? W * .2 : i >= n ? W * 1.02 : baris.children[i].offsetLeft - baris.children[i].offsetWidth / 2 + 4;
    const x = i === null ? kaki : Math.max(kaki, P * .94 + 4), maju = x - kaki;   // di huruf pertama pemainnya tetap utuh, hurufnya ikut maju
    [...baris.children].forEach((s, j) => {
        s.className = i === null ? '' : j < i ? 'lewat' : j === i ? 'kena' : '';
        if (j !== i) return;
        const besar = Math.min(3, 88 / s.offsetWidth), x = s.offsetLeft, sisa = W - 14 - (x + s.offsetWidth * besar / 2);   // huruf besar tetap di dalam kartu
        s.style.setProperty('--besar', besar); s.style.setProperty('--dx', `${Math.min(12 + maju, sisa)}px`);
    });
    pemain.style.transform = `translateX(${Math.round(x - P * .94)}px)`;
    if (i !== kenaTampil && i !== null && !tenang.matches) {
        if (kenaTampil !== undefined) navigator.vibrate?.(12);
        $('.uk-tanah').animate([{ opacity: 0, transform: 'translate(-60px, 40px) scale(.9)' }, { opacity: 1, transform: 'translate(24px, -46px)', offset: .55 }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 160, fill: 'backwards', easing: 'ease-out' });
    }
    kenaTampil = i;
}

function gambar() {
    const tabel = opsi.tabel(), hasil = $('.uk-hasil'), tombol = $('.uk-pakai');
    const kurang = Object.keys(KOLOM).filter(k => !badan[k]);
    const salah = kurang.find(k => kolom[k].input.value && kolom[k].input !== document.activeElement);
    for (const k in KOLOM) kolom[k].input.toggleAttribute('aria-invalid', k === salah);
    const tulis = (teks, label, aksi) => { hasil.textContent = teks; tombol.textContent = label; tombol.disabled = !aksi; tindakan = aksi || null; };
    if (kurang.length || !tabel.length) {
        gambarLapangan(tabel, null);
        const c = KOLOM[salah];
        return tulis(c ? `Cek lagi ${c.nama.toLowerCase()} badanmu. Isi angka ${c.min} sampai ${c.maks} ${c.satuan}.` : 'Geser penggarisnya atau ketik angkanya.',
            kurang.length === 1 ? `Tinggal isi ${KOLOM[kurang[0]].nama.toLowerCase()}` : 'Isi tinggi dan berat dulu');
    }
    const h = hitungUkuran(badan, tabel);
    gambarLapangan(tabel, h.lewat ? tabel.length : h.i);
    opsi.simpan({ ...badan });
    if (h.lewat) return tulis('Badanmu di atas ukuran terbesar kami. Tanya dulu supaya tidak salah beli.', 'Tanya via WhatsApp', opsi.tanya);
    const x = tabel[h.i], pakai = u => () => opsi.pakai(u);
    if (opsi.ada(x.u)) return tulis(`Perkiraan ukuranmu ${x.u} (${cm(x.l)}\u00a0×\u00a0${cm(x.p)}\u00a0cm). ${ALASAN[h.karena] || ''}`.trim(), `Pakai ukuran ${x.u}`, pakai(x.u));
    const lain = tabel.slice(h.i + 1).find(y => opsi.ada(y.u)), habis = `Ukuranmu ${x.u}, sedang habis${opsi.warna() ? ` untuk warna ${opsi.warna()}` : ''}.`;
    if (lain) return tulis(`${habis} ${lain.u} masih ada, jatuhnya lebih longgar.`, `Pakai ukuran ${lain.u}`, pakai(lain.u));
    tulis(habis, 'Tanya via WhatsApp', opsi.tanya);
}
// Berat menentukan lebar: lingkar dada orang dewasa diperkirakan dari berat, lalu dipilih ukuran terkecil yang masih lega 4 cm.
// Tinggi menentukan panjang: ukurannya dinaikkan kalau kaosnya kependekan. Jadi makin tinggi atau makin berat tidak pernah turun ukuran.
// Diuji ke 507 orang yang diukur langsung (data bdims, Heinz 2003): meleset rata-rata 5 cm di dada, 93% paling jauh beda satu ukuran.
function hitungUkuran({ t, b, longgar }, tabel) {
    const dada = 54.3 + .62 * b, akhir = tabel.length - 1;
    let i = tabel.findIndex(x => 2 * x.l >= dada + 4), karena = '';
    if (i < 0) {
        if (2 * tabel[akhir].l < dada) return { lewat: true };
        i = akhir; karena = 'ketat';
    }
    const cukup = tabel.findIndex(x => x.p >= .4 * t - 2), panjang = Math.min(cukup < 0 ? akhir : cukup, i + 2);
    if (panjang > i) { i = panjang; karena = 'tinggi'; }
    const sisa = 2 * tabel[i].l - dada;   // kelonggaran di dada
    if (i === 0 && sisa > 18) karena = 'besar';
    else if (longgar && sisa >= 10) karena = 'longgar';   // yang sudah longgar tidak dinaikkan lagi
    else if (longgar) { if (i < akhir) i++; else karena = karena || 'mentok'; }
    else if (i === 0 && sisa > 14) karena = 'kecil';
    return { i, karena };
}
const cm = n => String(n).replace('.', ',');

export async function cariUkuran(el, o) {
    await css;
    opsi = o; badan = { ...(o.badan || {}) };
    if (!wadah) buatIsi(el);
    kenaTampil = undefined;
    for (const k in kolom) kolom[k].siap();
    $('.uk-longgar input').checked = !!badan.longgar;
    const p = $('.uk-pemain');   // masuk dari luar lapangan
    p.style.transition = 'none'; p.style.transform = 'translateX(-105%)'; p.getBoundingClientRect(); p.style.transition = '';
    gambar();
}
