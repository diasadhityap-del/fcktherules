/* Dialog "Ukuranmu berapa?" di halaman produk. script.js memanggil bukaUkuran() saat "Cari ukuranku" ditekan.
   Di sini hanya tampilannya. Hitungannya hitungUkuran() di script.js, memakai tabel ukuran dari admin.
   Tinggi dan berat hanya disimpan di HP pembeli, tidak pernah dikirim. */
const css = new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('ukuran.css?v=1', import.meta.url).href; l.onload = l.onerror = ok; document.head.append(l); });
const KOLOM = { t: { nama: 'Tinggi', satuan: 'cm', min: 130, maks: 210, kosong: '000' }, b: { nama: 'Berat', satuan: 'kg', min: 30, maks: 200, kosong: '00' } };
const ALASAN = {
    tinggi: 'Naik ukuran karena badanmu tinggi, supaya panjangnya cukup.',
    ketat: 'Ini ukuran terbesar kami dan akan pas sekali di badan.',
    mentok: 'Ini sudah ukuran terbesar kami.',
    besar: 'Potongan kaos ini memang besar, jadi jatuhnya longgar.'
};
const $ = s => dlg.querySelector(s), kolom = k => $(`[data-kolom="${k}"]`);
const tenang = matchMedia('(prefers-reduced-motion: reduce)');
let dlg = null, opsi = null, badan = {}, hurufTampil = '', kenaTampil = null, tindakan = null;

function buatDialog() {
    dlg = document.createElement('dialog');
    dlg.className = 'uk'; dlg.setAttribute('aria-labelledby', 'ukJudul');
    dlg.innerHTML = `<div class="uk-isi">
        <button type="button" class="modal-x" data-tutup aria-label="Tutup"><i class="fas fa-times"></i></button>
        <div class="uk-atas">
            <h3 class="modal-title" id="ukJudul">Ukuranmu berapa?</h3>
            <div class="uk-lapangan" aria-hidden="true"><div class="uk-huruf"></div><svg class="uk-pemain" viewBox="0 0 640 370"><use href="/tekel.svg#badan"/><use class="uk-tanah" href="/tekel.svg#tanah"/></svg></div>
        </div>
        <div class="uk-papan">${Object.entries(KOLOM).map(([k, p]) => `<label><span>${p.nama}</span><span class="uk-angka"><input type="text" inputmode="numeric" maxlength="3" autocomplete="off" enterkeyhint="${k === 't' ? 'next' : 'done'}" placeholder="${p.kosong}" data-kolom="${k}" aria-label="${p.nama} badan dalam ${p.satuan}">${p.satuan}</span></label>`).join('')}</div>
        <div class="uk-bawah">
            <div class="uk-gaya" role="group" aria-label="Suka kaos yang seperti apa"><button type="button" data-longgar="0">Pas di badan</button><button type="button" data-longgar="1">Agak longgar</button></div>
            <p class="uk-hasil" role="status"></p>
            <button type="button" class="btn-main uk-pakai"></button>
            <p class="uk-catatan">Ini perkiraan. Kalau ragu, cek <button type="button" class="link-btn" data-tabel>tabel ukuran</button></p>
        </div>
    </div>`;
    document.body.append(dlg);
    for (const k in KOLOM) pasangKolom(k);
    $('.uk-gaya').onclick = e => { const g = e.target.closest('[data-longgar]'); if (g) { badan.longgar = g.dataset.longgar === '1'; gambar(); } };
    $('.uk-pakai').onclick = () => tindakan && tindakan();
    $('[data-tutup]').onclick = tutup;
    $('[data-tabel]').onclick = () => { tutup(); opsi.bukaTabel(); };
    dlg.addEventListener('click', e => { if (e.target === dlg) tutup(); });   // ketuk di luar kartu
    window.addEventListener('popstate', () => dlg.open && tutup());
    document.addEventListener('tabel-ukuran', () => dlg.open && gambar());    // angka dari admin berubah atau baru datang
    // Keyboard HP menutupi bagian bawah layar: kartu dinaikkan supaya kolom dan hasilnya tetap terlihat.
    const v = window.visualViewport;
    const naik = () => { const k = Math.max(0, innerHeight - v.height - v.offsetTop); dlg.style.setProperty('--papan-ketik', `${k > 80 ? Math.round(k) : 0}px`); dlg.classList.toggle('mengetik', k > 80); };
    if (v) { v.addEventListener('resize', naik); v.addEventListener('scroll', naik); naik(); }
}
function tutup() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }

const lebar = k => { const el = kolom(k); el.style.width = `${(el.value || el.placeholder).length + .08}ch`; };   // satuan menempel di angkanya
const sah = (k, v) => v >= KOLOM[k].min && v <= KOLOM[k].maks;
function pasangKolom(k) {
    const el = kolom(k);
    el.addEventListener('focus', () => el.select());
    el.addEventListener('input', () => {
        el.value = el.value.replace(/[.,].*$/, '').replace(/\D/g, '');   // 65,5 dibaca 65
        lebar(k);
        const v = Number(el.value);
        if (!sah(k, v)) return;   // belum selesai diketik
        badan[k] = v; gambar();
        if (k === 't' && !badan.b) kolom('b').focus();
    });
    el.addEventListener('blur', () => { const v = Number(el.value); badan[k] = sah(k, v) ? v : null; gambar(); });
    el.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (k === 't') kolom('b').focus(); else el.blur();
    });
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
        const besar = Math.min(3.1, 96 / s.offsetWidth), x = s.offsetLeft, sisa = W - 14 - (x + s.offsetWidth * besar / 2);   // huruf besar tetap di dalam kartu
        s.style.setProperty('--besar', besar); s.style.setProperty('--dx', `${Math.min(12, sisa)}px`);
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
    const kurang = Object.keys(KOLOM).filter(k => !badan[k]);
    const salah = kurang.find(k => kolom(k).value && kolom(k) !== document.activeElement);
    for (const k in KOLOM) kolom(k).toggleAttribute('aria-invalid', k === salah);
    const tulis = (teks, label, aksi) => { hasil.textContent = teks; tombol.textContent = label; tombol.disabled = !aksi; tindakan = aksi || null; };
    if (kurang.length || !tabel.length) {
        gambarLapangan(tabel, null);
        const c = KOLOM[salah];
        return tulis(c ? `Cek lagi ${c.nama.toLowerCase()} badanmu. Isi angka ${c.min} sampai ${c.maks} ${c.satuan}.` : 'Ketik tinggi dan berat badanmu, ukurannya langsung keluar.',
            kurang.length === 1 ? `Tinggal isi ${KOLOM[kurang[0]].nama.toLowerCase()}` : 'Isi tinggi dan berat dulu');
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
    for (const k in KOLOM) { if (!sah(k, badan[k])) badan[k] = null; kolom(k).value = badan[k] ?? ''; lebar(k); }
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    $('.uk-isi').scrollTop = 0; kenaTampil = undefined;
    const p = $('.uk-pemain');   // masuk dari luar lapangan
    p.style.transition = 'none'; p.style.transform = 'translateX(-105%)'; p.getBoundingClientRect(); p.style.transition = '';
    gambar();
    if (!badan.t) kolom('t').focus();
}
