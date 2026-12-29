/* Dialog "Ukuranmu berapa?" di halaman produk. script.js memanggil bukaUkuran() saat "Cari ukuranku" ditekan.
   Di sini hanya tampilannya. Hitungannya hitungUkuran() di script.js, memakai tabel ukuran dari admin.
   Tinggi dan berat hanya disimpan di HP pembeli, tidak pernah dikirim. */
const css = new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('ukuran.css?v=1', import.meta.url).href; l.onload = l.onerror = ok; document.head.append(l); });
const PX = 10;   // lebar satu angka di meteran
const PITA = { t: { nama: 'Tinggi badan', satuan: 'cm', min: 140, maks: 200, awal: 165, tulis: 10 }, b: { nama: 'Berat badan', satuan: 'kg', min: 35, maks: 130, awal: 60, tulis: 5 } };
const ALASAN = {
    tinggi: 'Naik ukuran karena badanmu tinggi, supaya panjangnya cukup.',
    ketat: 'Ini ukuran terbesar kami dan akan pas sekali di badan.',
    mentok: 'Ini sudah ukuran terbesar kami.',
    besar: 'Potongan kaos ini memang besar, jadi jatuhnya longgar.'
};
const $ = s => dlg.querySelector(s);
const tenang = matchMedia('(prefers-reduced-motion: reduce)');
let dlg = null, opsi = null, badan = {}, pita = {}, hurufTampil = '', kenaTampil = null, tindakan = null;

function buatDialog() {
    dlg = document.createElement('dialog');
    dlg.className = 'uk'; dlg.setAttribute('aria-labelledby', 'ukJudul');
    dlg.innerHTML = `<div class="uk-isi">
        <button type="button" class="modal-x" data-tutup aria-label="Tutup"><i class="fas fa-times"></i></button>
        <h3 class="modal-title" id="ukJudul">Ukuranmu berapa?</h3>
        <div class="uk-lapangan" aria-hidden="true"><div class="uk-huruf"></div><svg class="uk-pemain" viewBox="0 0 640 370"><use href="/tekel.svg#badan"/><use class="uk-tanah" href="/tekel.svg#tanah"/></svg></div>
        ${Object.entries(PITA).map(([k, p]) => `<div class="uk-ukur" data-pita="${k}">
            <label><span>${p.nama}</span><span class="uk-angka"><input type="text" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="…" aria-label="${p.nama} dalam ${p.satuan}">${p.satuan}</span></label>
            <div class="uk-jendela"><div class="uk-pita" tabindex="-1" aria-hidden="true"><div class="uk-skala" style="width:${(p.maks - p.min) * PX + 2}px">${Array.from({ length: (p.maks - p.min) / p.tulis + 1 }, (_, i) => `<i style="left:${i * p.tulis * PX}px">${p.min + i * p.tulis}</i>`).join('')}</div></div></div>
        </div>`).join('')}
        <div class="uk-gaya" role="group" aria-label="Suka kaos yang seperti apa"><button type="button" data-longgar="0">Pas di badan</button><button type="button" data-longgar="1">Agak longgar</button></div>
        <p class="uk-hasil" role="status"></p>
        <button type="button" class="btn-main uk-pakai"></button>
        <p class="uk-catatan">Ini perkiraan. Kalau ragu, cek <button type="button" class="link-btn" data-tabel>tabel ukuran</button></p>
    </div>`;
    document.body.append(dlg);
    for (const k in PITA) pita[k] = pasangPita(k, $(`[data-pita="${k}"]`));
    $('.uk-gaya').onclick = e => { const g = e.target.closest('[data-longgar]'); if (g) { badan.longgar = g.dataset.longgar === '1'; gambar(); } };
    $('.uk-pakai').onclick = () => tindakan && tindakan();
    $('[data-tutup]').onclick = tutup;
    $('[data-tabel]').onclick = () => { tutup(); opsi.bukaTabel(); };
    dlg.addEventListener('click', e => { if (e.target === dlg) tutup(); });   // ketuk di luar kartu
    window.addEventListener('popstate', () => dlg.open && tutup());
    document.addEventListener('tabel-ukuran', () => dlg.open && gambar());    // angka dari admin berubah atau baru datang
}
function tutup() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }

/* Meteran yang digeser. Angkanya juga bisa diketik. Nilai baru ada setelah pembeli menyentuhnya,
   supaya tidak ada saran ukuran dari angka yang bukan miliknya. */
function pasangPita(k, el) {
    const { min, maks, awal } = PITA[k], jalur = el.querySelector('.uk-pita'), input = el.querySelector('input');
    const jepit = v => Math.min(maks, Math.max(min, v)), ke = v => { jalur.scrollLeft = (v - min) * PX; };
    let disentuh = false, tahan = null, digeser = false, diam = 0;
    const isi = v => { if (badan[k] === v) return; badan[k] = v; if (document.activeElement !== input) input.value = v; gambar(); };
    const mulai = () => { disentuh = true; if (document.activeElement === input) input.blur(); };

    jalur.addEventListener('touchstart', mulai, { passive: true });
    jalur.addEventListener('wheel', mulai, { passive: true });
    jalur.addEventListener('scroll', () => {
        if (!disentuh) return;
        isi(jepit(Math.round(jalur.scrollLeft / PX) + min));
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
        const r = jalur.getBoundingClientRect(), v = jepit(Math.round((jalur.scrollLeft + e.clientX - r.left - r.width / 2) / PX) + min);
        disentuh = true; isi(v); input.value = v;
        jalur.scrollTo({ left: (v - min) * PX, behavior: tenang.matches ? 'auto' : 'smooth' });
    });
    input.addEventListener('focus', () => { disentuh = false; input.select(); });
    input.addEventListener('input', () => {
        input.value = input.value.replace(/\D/g, '');
        const v = Number(input.value);
        if (v >= min && v <= maks) { ke(v); isi(v); }
    });
    input.addEventListener('blur', () => {
        const v = Number(input.value);
        if (v) { const j = jepit(v); ke(j); isi(j); }
        input.value = badan[k] ?? '';
    });
    input.addEventListener('keydown', e => {
        const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
        if (d) { e.preventDefault(); const v = jepit((badan[k] ?? awal) + d); ke(v); isi(v); input.value = v; }
        else if (e.key === 'Enter') input.blur();
    });
    return { siap() { disentuh = false; ke(badan[k] ?? awal); input.value = badan[k] ?? ''; } };
}

/* Lapangan: pemain meluncur sampai ukuran yang disarankan, hurufnya terpental, ukuran yang terlalu kecil terlewati. */
function gambarLapangan(tabel, i) {
    const wadah = $('.uk-huruf'), nama = tabel.map(x => x.u).join(), n = tabel.length;
    if (nama !== hurufTampil) {
        hurufTampil = nama;
        wadah.replaceChildren(...tabel.map((x, j) => { const s = document.createElement('span'); s.textContent = x.u; s.style.left = `${n > 1 ? 30 + j * 62 / (n - 1) : 60}%`; return s; }));
    }
    const W = wadah.clientWidth, pemain = $('.uk-pemain'), P = pemain.clientWidth;
    [...wadah.children].forEach((s, j) => {
        s.className = i === null ? '' : j < i ? 'lewat' : j === i ? 'kena' : '';
        if (j !== i) return;
        const besar = Math.min(2.1, 74 / s.offsetWidth), x = s.offsetLeft, sisa = W - 14 - (x + s.offsetWidth * besar / 2);   // huruf besar tetap di dalam kartu
        s.style.setProperty('--besar', besar); s.style.setProperty('--dx', `${Math.min(10, sisa)}px`);
    });
    const x = i === null ? W * .2 : i >= n ? W * 1.02 : wadah.children[i].offsetLeft - wadah.children[i].offsetWidth / 2 + 4;
    pemain.style.transform = `translateX(${Math.round(x - P * .94)}px)`;
    if (i !== kenaTampil && i !== null && !tenang.matches) {
        if (kenaTampil !== undefined) navigator.vibrate?.(12);
        $('.uk-tanah').animate([{ opacity: 0, transform: 'translate(-60px, 40px) scale(.9)' }, { opacity: 1, transform: 'translate(24px, -46px)', offset: .55 }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 160, fill: 'backwards', easing: 'ease-out' });
    }
    kenaTampil = i;
}

function gambar() {
    const tabel = opsi.tabel(), hasil = $('.uk-hasil'), tombol = $('.uk-pakai');
    dlg.querySelectorAll('[data-longgar]').forEach(g => g.setAttribute('aria-pressed', (g.dataset.longgar === '1') === !!badan.longgar));
    const kurang = Object.keys(PITA).filter(k => !badan[k]);
    const tulis = (teks, label, aksi) => { hasil.textContent = teks; tombol.textContent = label; tombol.disabled = !aksi; tindakan = aksi || null; };
    if (kurang.length || !tabel.length) {
        gambarLapangan(tabel, null);
        return tulis('Geser meterannya atau ketik angkanya.', kurang.length === 2 ? 'Isi tinggi dan berat dulu' : `Tinggal isi ${kurang[0] === 't' ? 'tinggi' : 'berat'}`);
    }
    const h = opsi.hitung(badan, tabel);
    gambarLapangan(tabel, h.lewat ? tabel.length : h.i);
    opsi.simpan({ ...badan });
    if (h.lewat) return tulis('Badanmu di atas ukuran terbesar kami. Tanya dulu supaya tidak salah beli.', 'Tanya via WhatsApp', opsi.tanya);
    const x = tabel[h.i], pakai = u => () => { tutup(); opsi.pakai(u); };
    if (opsi.ada(x.u)) return tulis(`Lebar ${cm(x.l)} cm, panjang ${cm(x.p)} cm. ${ALASAN[h.karena] || ''}`.trim(), `Pakai ukuran ${x.u}`, pakai(x.u));
    const lain = tabel.slice(h.i + 1).find(y => opsi.ada(y.u)), habis = `Ukuranmu ${x.u}, tapi sedang habis${opsi.warna() ? ` untuk warna ${opsi.warna()}` : ''}.`;
    if (lain) return tulis(`${habis} ${lain.u} masih ada dan jatuhnya lebih longgar.`, `Pakai ukuran ${lain.u}`, pakai(lain.u));
    tulis(habis, 'Tanya via WhatsApp', opsi.tanya);
}
const cm = n => String(n).replace('.', ',');

export async function bukaUkuran(o) {
    await css;
    opsi = o; badan = { ...(o.badan || {}) };
    if (!dlg) buatDialog();
    if (dlg.open) return;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    $('.uk-isi').scrollTop = 0; kenaTampil = undefined;
    for (const k in pita) pita[k].siap();
    const p = $('.uk-pemain');   // masuk dari luar lapangan
    p.style.transition = 'none'; p.style.transform = 'translateX(-105%)'; p.getBoundingClientRect(); p.style.transition = '';
    gambar();
}
