/* Dialog "Coba di badanmu": pembeli memberi satu foto, server AI (coba-worker) memakaikan kaos dan warna pilihannya.
   Fotonya hanya ada di memori HP selama dialog ini terbuka dan dikirim sekali untuk diproses; tidak ada yang disimpan.
   Yang diambil dari AI hanya kaosnya (gabung.js), lalu sablonnya diganti sablon asli (sablon.js). Foto kaos per warna dicari sendiri (pilih-kaos.js). */
import { UKURAN } from './gabung.js?v=9';
import { kaosProduk, alamatKaos, alamatDesain, rgbWarna } from './pilih-kaos.js?v=11';

const css = new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('coba-foto.css?v=11', import.meta.url).href; l.onload = l.onerror = ok; document.head.append(l); });
const $ = s => dlg.querySelector(s), sentuh = matchMedia('(pointer:coarse)').matches;
let dlg = null, opsi = null, foto = null, batal = null, nomor = 0, hasil = new Map(), alamat = [], tampil = null;
const RASIO = 3 / 4, SISI = 1200, MAKS = 10;   // MAKS: gambar per HP per hari, supaya jatah gratisnya terbagi
let peta = {}, siapPeta = null, tahapStatus = '';

const PESAN = {
    tidak_ada_orang: ['Orangnya tidak kelihatan', 'Pakai foto setengah badan, wajah dan dada menghadap kamera.'],
    kurang_terlihat: ['Bahu dan dadamu belum kelihatan', 'Mundur sedikit atau minta tolong teman memotret, lalu coba lagi.'],
    tidak_cocok: ['Foto ini tidak bisa dipakai', 'Pakai foto orang dewasa atau remaja yang berpakaian lengkap.'],
    hijab: ['Belum berhasil untuk foto ini', 'Coba foto lain yang menghadap kamera dengan cahaya terang.'],
    jilbab_panjang: ['Desainnya tertutup jilbab', 'Coba foto lain dengan ujung jilbab diselempangkan ke bahu, supaya desain kaosnya kelihatan.'],
    habis: ['Jatah coba hari ini sudah habis', 'Coba lagi besok. Kaosnya tetap bisa dibeli sekarang.'],
    batas: ['Kamu sudah mencoba ' + MAKS + ' kali hari ini', 'Coba lagi besok, supaya pembeli lain juga kebagian.'],
    terlalu_cepat: ['Sebentar ya', 'Kamu mencoba terlalu cepat. Tunggu satu menit, lalu coba lagi.'],
    baca: ['Foto ini tidak bisa dibuka', 'Pilih foto lain dari galeri atau ambil foto baru.'],
    jaringan: ['Internetnya terputus', 'Periksa koneksimu, lalu coba lagi.'],
    lama: ['Terlalu lama', 'AI-nya sedang ramai. Coba lagi sebentar lagi.'],
    ai_gagal: ['Belum berhasil', 'AI-nya gagal membuat gambar. Coba lagi atau pakai foto lain.']
};

function buat() {
    dlg = document.createElement('dialog'); dlg.className = 'cf'; dlg.setAttribute('aria-labelledby', 'cfJudul');
    dlg.innerHTML = `
        <div class="cf-layar">
            <img class="cf-latar" alt="" hidden><img class="cf-gambar" alt="" hidden>
            <div class="cf-sapu" hidden></div>
            <div class="cf-awal"><img alt=""></div>
            <button type="button" class="cf-bulat cf-tutup" aria-label="Tutup"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
            <button type="button" class="cf-banding" hidden>Tahan: foto asli</button>
            <p class="cf-status" role="status" hidden></p>
        </div>
        <div class="cf-bawah">
            <div class="cf-kepala"><h3 id="cfJudul"></h3><p class="cf-isi"></p></div>
            <div class="cf-pilih" data-warna role="group" aria-label="Warna"></div>
            <div class="cf-pilih" data-ukuran role="group" aria-label="Ukuran"></div>
            <div class="cf-aksi"></div>
            <p class="cf-catatan"></p>
        </div>
        <input type="file" accept="image/*" capture="user" data-kamera hidden><input type="file" accept="image/*" data-galeri hidden>`;
    document.body.append(dlg);
    $('.cf-tutup').onclick = () => dlg.close();
    for (const i of dlg.querySelectorAll('input')) i.onchange = () => { const f = i.files[0]; i.value = ''; if (f) pakaiFoto(f); };
    const b = $('.cf-banding'), asli = x => { if (tampil) { $('.cf-gambar').hidden = x; b.setAttribute('aria-pressed', x); } };
    b.onpointerdown = e => { b.setPointerCapture(e.pointerId); asli(true); }; b.onpointerup = b.onpointercancel = b.onblur = () => asli(false);
    b.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); asli(true); } }; b.onkeyup = () => asli(false); b.oncontextmenu = e => e.preventDefault();
    dlg.addEventListener('close', bersih);
    window.addEventListener('popstate', () => dlg.open && dlg.close());
}
function bersih() {   // tidak ada sisa foto setelah dialog ditutup
    batal?.abort(); batal = null; nomor++; foto = null; tampil = null; hasil.clear(); alamat.forEach(URL.revokeObjectURL); alamat = [];
    for (const g of [$('.cf-latar'), $('.cf-gambar')]) { g.hidden = true; g.removeAttribute('src'); }
    document.documentElement.style.overflow = '';
}
const simpanAlamat = b => { const a = URL.createObjectURL(b); alamat.push(a); return a; };

function tombol(daftar) {
    const k = $('.cf-aksi'); k.textContent = '';
    for (const [teks, kelas, aksi] of daftar) { const b = document.createElement('button'); b.type = 'button'; b.className = kelas; b.textContent = teks; b.onclick = aksi; k.append(b); }
}
const ambil = () => $('[data-kamera]').click(), galeri = () => $('[data-galeri]').click();
const tombolFoto = () => sentuh ? [['Ambil foto', 'cf-utama', ambil], ['Pilih dari galeri', 'cf-kedua', galeri]] : [['Pilih foto', 'cf-utama', galeri]];

function layar(keadaan, judul, isi) {
    dlg.dataset.keadaan = keadaan;
    $('#cfJudul').textContent = judul; $('.cf-isi').textContent = isi; $('.cf-isi').hidden = !isi;
    $('.cf-awal').hidden = !!foto; $('.cf-sapu').hidden = keadaan !== 'proses'; $('.cf-status').hidden = keadaan !== 'proses'; $('.cf-banding').hidden = keadaan !== 'hasil';
    $('.cf-catatan').textContent = keadaan === 'hasil' ? 'Gambar buatan AI untuk melihat desain dan warna. Untuk ukuran, lihat tabel ukuran.' : 'Fotomu hanya dikirim ke AI untuk membuat gambar ini, lalu hilang. Tidak disimpan di server toko.';
}
/* foto kaos untuk warna yang dipilih; kalau warna itu tidak punya foto, pakai foto warna lain dan sebutkan warnanya ke AI */
const warnaAktif = s => (s.warna.find(x => x.aktif) || s.warna[0] || {}).nama || '';
function kaosAktif(s) { const w = warnaAktif(s), k = peta[w]; if (k) return k; const lain = Object.values(peta).find(Boolean); return { ...(lain || { url: s.fotoProduk[0] || s.foto }), warna: w }; }
function gambarPilihan() {
    const s = opsi.keadaan(), kaos = kaosAktif(s); $('.cf-awal img').src = kaos.kotak ? alamatKaos(kaos, 1000, true) : s.foto;
    for (const [jenis, daftar] of [['warna', s.warna], ['ukuran', s.ukuran]]) {
        const k = $(`[data-${jenis}]`); k.textContent = ''; k.hidden = !daftar.length;
        for (const x of daftar) {
            const b = document.createElement('button'); b.type = 'button'; b.disabled = !x.ada; b.setAttribute('aria-pressed', !!x.aktif);
            if (x.contoh) b.insertAdjacentHTML('beforeend', x.contoh);
            b.append(x.nama); b.onclick = () => { if (x.aktif && jenis === 'warna') return; opsi.pilih(jenis, x.nama); gambarPilihan(); if (jenis === 'warna' && foto) proses(); }; k.append(b);
        }
    }
}
function awal() { const s = opsi.keadaan(); layar('awal', 'Lihat kaos ini di badanmu', 'Kirim satu foto setengah badan. Menghadap kamera, bahu dan dada kelihatan, cahayanya terang.'); $('.cf-awal img').alt = s.nama; tombol(tombolFoto()); }
function mulaiLagi() { bersih(); awal(); document.documentElement.style.overflow = 'hidden'; }
function gagal(kode) {
    const [j, i] = PESAN[kode] || PESAN.ai_gagal; layar('gagal', j, i);
    const lagi = ['jaringan', 'lama', 'ai_gagal', 'terlalu_cepat'].includes(kode) && foto;
    tombol(kode === 'habis' || kode === 'batas' ? [['Tutup', 'cf-utama', () => dlg.close()]] : lagi ? [['Coba lagi', 'cf-utama', proses], ['Foto lain', 'cf-kedua', galeri]] : tombolFoto());
    opsi.catat('gagal_' + kode);
}

const kanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const jadiBlob = (k, m) => new Promise((ok, no) => k.toBlob(b => b ? ok(b) : no(new Error('blob')), 'image/jpeg', m));
const muat = a => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = a; });

async function pakaiFoto(berkas) {
    batal?.abort(); const n = ++nomor;
    try {
        const i = await muat(simpanAlamat(berkas)); if (n !== nomor) return;
        // dipotong 3:4 tegak di tengah; foto yang terlalu tinggi dipotong bawahnya lebih banyak daripada kepalanya
        let w = i.naturalWidth, h = i.naturalHeight, x = 0, y = 0;
        if (w / h > RASIO) { const l = h * RASIO; x = (w - l) / 2; w = l; } else { const t = w / RASIO; y = (h - t) * .35; h = t; }
        const lebar = Math.round(Math.min(1080, Math.max(600, w))), k = kanvas(lebar, Math.round(lebar / RASIO)); k.getContext('2d').drawImage(i, x, y, w, h, 0, 0, k.width, k.height);
        const kecil = kanvas(375, 500), c = kecil.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(k, 0, 0, 375, 500);
        foto = { k, kirim: await jadiBlob(kecil, .92), url: simpanAlamat(await jadiBlob(k, .92)) };
    } catch (e) { console.warn('coba:', e); if (n === nomor) gagal('baca'); return; }
    if (n !== nomor) return;
    await siapPeta; if (n !== nomor) return;
    hasil.clear(); tampil = null; $('.cf-gambar').hidden = true; $('.cf-latar').src = foto.url; $('.cf-latar').hidden = false; $('.cf-latar').alt = 'Fotomu';
    proses();
}

// hitungan berat dikerjakan Worker; kalau tidak bisa dibuat, dikerjakan di sini
let pekerja = null, nomorTugas = 0; const janjiTugas = new Map();
function kerjakan(p, pindah) {
    if (pekerja === null) try {
        // lewat blob: browser menolak Worker dari domain lain, dan game memuat file ini dari gloriam.id
        pekerja = new Worker(URL.createObjectURL(new Blob([`import '${new URL('hitung.js?v=10', import.meta.url).href}';`], { type: 'text/javascript' })), { type: 'module' });
        pekerja.onmessage = ({ data }) => { const j = janjiTugas.get(data.id); janjiTugas.delete(data.id); if (j) data.gagal ? j[1](new Error(data.gagal)) : j[0](data.r); };
        pekerja.onerror = () => { pekerja = false; for (const j of janjiTugas.values()) j[1](new Error('pekerja')); janjiTugas.clear(); };
    } catch (e) { pekerja = false; }
    if (!pekerja) return import('./hitung.js?v=10').then(m => m.hitung(p));
    return new Promise((ok, no) => { const id = ++nomorTugas; janjiTugas.set(id, [ok, no]); pekerja.postMessage({ ...p, id }, pindah.map(a => a.buffer)); });
}
const kerja = async (buatTugas, pindah) => { const p = buatTugas(); try { return await kerjakan(p, pindah(p)); } catch (e) { if (pekerja !== false) throw e; return kerjakan(buatTugas(), []); } };

async function minta(kaos, tanda) {
    const f = new FormData(); f.append('foto', foto.kirim, 'foto.jpg'); f.append('kaos', alamatKaos(kaos, 500)); if (kaos.panjang) f.append('panjang', '1'); if (kaos.warna) f.append('warna', kaos.warna);
    let r; try { r = await fetch(opsi.server + '/coba' + (opsi.kunci || ''), { method: 'POST', body: f, signal: tanda }); } catch (e) { throw e === 'lama' || e.name === 'AbortError' ? Object.assign(new Error('batal'), { kode: 'lama' }) : Object.assign(new Error('jaringan'), { kode: 'jaringan' }); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.kode || r.status), { kode: j.kode || 'ai_gagal' }); }
    const jalan = r.headers.get('x-jalan') || '', wajah = (r.headers.get('x-wajah') || '').split(',').filter(Boolean).map(Number);
    return { gambar: await muat(simpanAlamat(await r.blob())), tertutup: jalan.includes('tertutup'), jaket: jalan.includes('jaket'), polos: jalan.includes('biasa') && !kaos.panjang, wajah };
}
const muatPiksel = a => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = a; });
const piksel = (sumber, w, h) => { const k = kanvas(w, h), c = k.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; c.drawImage(sumber, 0, 0, w, h); return c.getImageData(0, 0, w, h).data; };
const besar = new Map();   // sumber sablon aslinya: foto kaos ukuran besar dan gambar desain dari admin
function ambil1(a) { if (!a) return null; if (!besar.has(a)) besar.set(a, muatPiksel(a).catch(() => muatPiksel(a)).catch(() => { besar.delete(a); return null; })); return besar.get(a); }
const ambilSablon = kaos => Promise.all([ambil1(kaos.kotak && alamatKaos(kaos, SISI)), ambil1(alamatDesain(opsi.keadaan().desain))]);

async function satukan({ gambar, tertutup, jaket, polos, wajah }, kaos, aktif) {
    if (aktif()) tahapStatus = 'Merapikan desain kaosnya';
    const [L, T] = UKURAN, { k } = foto, { width: w, height: h } = k;
    const t = await kerja(() => ({ tugas: 'topeng', asli: piksel(k, L, T), hasil: piksel(gambar, L, T), tertutup, jaket, wajah, kain: kaos.warna ? rgbWarna(kaos.warna) : kaos.kain }), p => [p.asli, p.hasil]);
    if (!aktif()) return null;
    const m = kanvas(L, T), d = new ImageData(L, T); for (let i = 0; i < t.m.length; i++) d.data[i * 4 + 3] = t.m[i] * 255;
    m.getContext('2d').putImageData(d, 0, 0);
    const a = kanvas(w, h), c = a.getContext('2d'); c.imageSmoothingQuality = 'high';
    c.drawImage(gambar, -t.geser[0] * w / L, -t.geser[1] * h / T, w, h); c.globalCompositeOperation = 'destination-in'; c.drawImage(m, 0, 0, w, h);
    const o = kanvas(w, h), oc = o.getContext('2d', { willReadFrequently: true }); oc.drawImage(k, 0, 0); oc.drawImage(a, 0, 0);
    if (t.terbuka <= .006) try {   // tanpa ini gambarnya tetap jadi, hanya tulisan kecilnya buatan AI
        const [g, ds] = await ambilSablon(kaos); if (!aktif()) return null;
        if (g || ds) {
            const kunci = [alamatKaos(kaos, SISI), ds ? ds.src : '', kaos.warna ? kaos.warna + foto.url : ''].join('|'), dw = ds && ds.naturalWidth, dh = ds && ds.naturalHeight;
            const tugas = () => ({ tugas: 'sablon', kunci, asing: t.asing, halang: polos ? t.halang : null, sisi: SISI, kaos: g && piksel(g, SISI, SISI), desain: ds && piksel(ds, dw, dh), dw, dh, ...(kaos.warna ? { kainNama: rgbWarna(kaos.warna) || 0 } : {}), rgba: oc.getImageData(0, 0, w, h).data, w, h, m: Float32Array.from(t.m) });
            const r = await kerja(tugas, p => [p.kaos, p.desain, p.rgba, p.m].filter(Boolean)); if (r.dipasang) oc.putImageData(new ImageData(new Uint8ClampedArray(r.rgba.buffer), w, h), 0, 0);
        }
    } catch (e) { console.warn('coba, sablon:', e); }
    return { kanvas: o, luas: t.luas, terbuka: t.terbuka };
}

const hariIni = () => new Date().toISOString().slice(0, 10);
function hitungPakai(tambah) { try { const [h, n] = (localStorage.getItem('ftr_coba') || '').split(':'), v = (h === hariIni() ? +n || 0 : 0) + tambah; if (tambah) localStorage.setItem('ftr_coba', hariIni() + ':' + v); return v; } catch (e) { return 0; } }

async function proses() {
    batal?.abort(); const tanda = batal = new AbortController(), n = ++nomor, s = opsi.keadaan(), kaos = kaosAktif(s), kunci = alamatKaos(kaos, 500) + (kaos.warna || ''), aktif = () => n === nomor;
    if (hasil.has(kunci)) return tunjukkan(hasil.get(kunci));
    if (!opsi.kunci && hitungPakai(0) >= MAKS) return gagal('batas');
    layar('proses', 'Memakaikan kaosnya', [s.nama, warnaAktif(s)].filter(Boolean).join(', ')); tombol([['Batal', 'cf-kedua', mulaiLagi]]); $('.cf-gambar').hidden = true; tampil = null;
    const mulai = Date.now(), jam = setInterval(() => { const d = (Date.now() - mulai) / 1000; $('.cf-status').textContent = tahapStatus || (d < 10 ? 'Biasanya sekitar 10 detik' : d < 20 ? 'Sebentar lagi selesai' : 'AI-nya sedang ramai, tunggu sebentar'); }, 300), habis = setTimeout(() => tanda.abort('lama'), 60000);
    tahapStatus = ''; $('.cf-status').textContent = 'Biasanya sekitar 10 detik'; ambilSablon(kaos);
    try {
        let r = await satukan(await minta(kaos, tanda.signal), kaos, aktif); hitungPakai(1);
        if (r && r.terbuka > .006 && aktif()) { tahapStatus = ''; r = await satukan(await minta(kaos, tanda.signal), kaos, aktif); hitungPakai(1); }
        if (!r || !aktif()) return;
        if (r.terbuka > .006) throw Object.assign(new Error('terbuka'), { kode: 'hijab' });
        const b = await jadiBlob(r.kanvas, .92); if (!aktif()) return;
        const h = { url: simpanAlamat(b), blob: b }; hasil.set(kunci, h); opsi.catat('jadi'); tunjukkan(h);
    } catch (e) {
        if (!aktif()) return; console.warn('coba:', e); gagal(e.kode || (tanda.signal.aborted ? 'lama' : 'ai_gagal'));
    } finally { clearInterval(jam); clearTimeout(habis); }
}
function tunjukkan(h) {
    tampil = h; const g = $('.cf-gambar'), s = opsi.keadaan(); g.src = h.url; g.alt = `Kamu memakai ${s.nama}${s.warna.length > 1 ? ' ' + warnaAktif(s) : ''}`; g.hidden = false;
    layar('hasil', s.nama, s.harga); tombol([['Simpan', 'cf-kedua', simpan], ['Foto lain', 'cf-kedua', galeri], [opsi.teksBeli || 'Beli sekarang', 'cf-utama', () => { dlg.close(); opsi.beli(); }]]);
}
async function simpan() {
    const f = new File([tampil.blob], 'coba-kaos.jpg', { type: 'image/jpeg' });
    if (sentuh && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    Object.assign(document.createElement('a'), { href: tampil.url, download: f.name }).click();
}

/* o: server (alamat tanpa garis miring di akhir), keadaan() -> { nama, harga, foto, fotoProduk: [alamat], kaosCoba: { nama warna: alamat PNG kaos }, desain: alamat PNG transparan dari admin atau kosong, warna: [{ nama, aktif, ada, contoh }], ukuran }, pilih(jenis, nama), beli(), catat(kejadian) */
export async function bukaCobaFoto(o) {
    opsi = o; if (!dlg) buat(); await css; bersih(); peta = {};
    const s = o.keadaan(), siap = kaosProduk(s.fotoProduk, s.warna.map(x => x.nama), s.kaosCoba); gambarPilihan(); awal();
    if (!dlg.open) dlg.showModal(); document.documentElement.style.overflow = 'hidden';
    fetch(o.server + '/sisa').then(r => r.json()).then(j => { if (j.ada === false && dlg.open && opsi === o && dlg.dataset.keadaan === 'awal') gagal('habis'); }).catch(() => {});
    siapPeta = siap.then(p => { if (opsi === o) { peta = p; if (!foto) gambarPilihan(); } }); await siapPeta;
}
