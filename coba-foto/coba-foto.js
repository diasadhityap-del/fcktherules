/* Dialog "Coba di badanmu": pembeli memberi satu foto, server AI (coba-worker) memakaikan kaos dan warna pilihannya.
   Fotonya hanya ada di memori HP selama dialog ini terbuka dan dikirim sekali untuk diproses; tidak ada yang disimpan. */
import { topeng, UKURAN } from './gabung.js';

const css = new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('coba-foto.css', import.meta.url).href; l.onload = l.onerror = ok; document.head.append(l); });
const $ = s => dlg.querySelector(s), sentuh = matchMedia('(pointer:coarse)').matches;
let dlg = null, opsi = null, foto = null, batal = null, nomor = 0, hasil = new Map(), alamat = [], tampil = null;
const RASIO = 3 / 4;

const PESAN = {
    tidak_ada_orang: ['Orangnya tidak kelihatan', 'Pakai foto setengah badan, wajah dan dada menghadap kamera.'],
    kurang_terlihat: ['Bahu dan dadamu belum kelihatan', 'Mundur sedikit atau minta tolong teman memotret, lalu coba lagi.'],
    tidak_cocok: ['Foto ini tidak bisa dipakai', 'Pakai foto orang dewasa atau remaja yang berpakaian lengkap.'],
    hijab: ['Belum berhasil untuk foto ini', 'Coba foto lain yang menghadap kamera dengan cahaya terang.'],
    jilbab_panjang: ['Desainnya tertutup jilbab', 'Coba foto lain dengan ujung jilbab diselempangkan ke bahu, supaya desain kaosnya kelihatan.'],
    habis: ['Jatah coba hari ini sudah habis', 'Coba lagi besok, atau tanya lewat WhatsApp.'],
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
    $('.cf-catatan').textContent = keadaan === 'hasil' ? 'Gambar buatan AI untuk melihat desain dan warna. Untuk ukuran, lihat tabel ukuran.' : 'Fotomu dipakai sekali untuk membuat gambar ini, lalu hilang. Tidak disimpan di server toko.';
}
function gambarPilihan() {
    const s = opsi.keadaan(); $('.cf-awal img').src = s.foto;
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
    const lagi = ['jaringan', 'lama', 'ai_gagal'].includes(kode) && foto;
    tombol(kode === 'habis' ? [['Tutup', 'cf-utama', () => dlg.close()]] : lagi ? [['Coba lagi', 'cf-utama', proses], ['Foto lain', 'cf-kedua', galeri]] : tombolFoto());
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
    hasil.clear(); tampil = null; $('.cf-gambar').hidden = true; $('.cf-latar').src = foto.url; $('.cf-latar').hidden = false; $('.cf-latar').alt = 'Fotomu';
    proses();
}

async function minta(kaos, tanda) {
    const f = new FormData(); f.append('foto', foto.kirim, 'foto.jpg'); f.append('kaos', kaos);
    let r; try { r = await fetch(opsi.server, { method: 'POST', body: f, signal: tanda }); } catch (e) { throw e.name === 'AbortError' ? e : Object.assign(e, { kode: navigator.onLine === false || e.name === 'TypeError' ? 'jaringan' : 'lama' }); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.kode || r.status), { kode: j.kode || 'ai_gagal' }); }
    return { gambar: await muat(simpanAlamat(await r.blob())), tertutup: (r.headers.get('x-jalan') || '').includes('tertutup') };
}
function satukan({ gambar, tertutup }) {
    const [L, T] = UKURAN, kecil = s => { const k = kanvas(L, T), c = k.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; c.drawImage(s, 0, 0, L, T); return c.getImageData(0, 0, L, T).data; };
    const t = topeng(kecil(foto.k), kecil(gambar), { tertutup }), m = kanvas(L, T), d = new ImageData(L, T);
    for (let i = 0; i < t.m.length; i++) d.data[i * 4 + 3] = t.m[i] * 255;
    m.getContext('2d').putImageData(d, 0, 0);
    const { width: w, height: h } = foto.k, a = kanvas(w, h), c = a.getContext('2d'); c.imageSmoothingQuality = 'high';
    c.drawImage(gambar, -t.geser[0] * w / L, -t.geser[1] * h / T, w, h); c.globalCompositeOperation = 'destination-in'; c.drawImage(m, 0, 0, w, h);
    const o = kanvas(w, h), oc = o.getContext('2d'); oc.drawImage(foto.k, 0, 0); oc.drawImage(a, 0, 0);
    return { kanvas: o, luas: t.luas, terbuka: t.terbuka };
}

async function proses() {
    batal?.abort(); const tanda = batal = new AbortController(), n = ++nomor, s = opsi.keadaan(), kunci = s.kaos;
    if (hasil.has(kunci)) return tunjukkan(hasil.get(kunci));
    layar('proses', 'Memakaikan kaosnya', s.nama + (s.pilihan ? ', ' + s.pilihan : '')); tombol([['Batal', 'cf-kedua', mulaiLagi]]); $('.cf-gambar').hidden = true; tampil = null;
    const mulai = Date.now(), jam = setInterval(() => { const d = (Date.now() - mulai) / 1000; $('.cf-status').textContent = d < 9 ? 'Biasanya sekitar 10 detik' : d < 18 ? 'Sebentar lagi selesai' : 'AI-nya sedang ramai, tunggu sebentar'; }, 500), habis = setTimeout(() => tanda.abort('lama'), 60000);
    $('.cf-status').textContent = 'Biasanya sekitar 10 detik';
    try {
        let r = satukan(await minta(s.kaos, tanda.signal));
        if (r.terbuka > .006 && n === nomor) r = satukan(await minta(s.kaos, tanda.signal));
        if (r.terbuka > .006) throw Object.assign(new Error('terbuka'), { kode: 'hijab' });
        if (n !== nomor) return;
        const b = await jadiBlob(r.kanvas, .92); if (n !== nomor) return;
        const h = { url: simpanAlamat(b), blob: b }; hasil.set(kunci, h); opsi.catat('jadi'); tunjukkan(h);
    } catch (e) {
        if (n !== nomor) return; console.warn('coba:', e); gagal(e.kode || (tanda.signal.aborted ? 'lama' : 'ai_gagal'));
    } finally { clearInterval(jam); clearTimeout(habis); }
}
function tunjukkan(h) {
    tampil = h; const g = $('.cf-gambar'), s = opsi.keadaan(); g.src = h.url; g.alt = `Kamu memakai ${s.nama}${s.pilihan ? ' ' + s.pilihan : ''}`; g.hidden = false;
    layar('hasil', s.nama, s.harga); tombol([['Simpan', 'cf-kedua', simpan], ['Foto lain', 'cf-kedua', galeri], [opsi.teksBeli || 'Beli sekarang', 'cf-utama', () => { dlg.close(); opsi.beli(); }]]);
}
async function simpan() {
    const f = new File([tampil.blob], 'coba-kaos.jpg', { type: 'image/jpeg' });
    if (sentuh && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    Object.assign(document.createElement('a'), { href: tampil.url, download: f.name }).click();
}

export async function bukaCobaFoto(o) {
    opsi = o; if (!dlg) buat(); await css; bersih(); gambarPilihan(); awal();
    if (!dlg.open) dlg.showModal(); document.documentElement.style.overflow = 'hidden';
}
