/* Dialog "Coba di badanmu" di halaman produk. script.js memanggil bukaCoba() saat tombolnya ditekan.
   Kamera diolah di HP pembeli (coba/mesin.js); tidak ada gambar yang dikirim. */
import { Mesin, siapkanModel, keCPU } from './coba/mesin.js?v=1';

const css = new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('coba.css?v=1', import.meta.url).href; l.onload = l.onerror = ok; document.head.append(l); });
const $ = s => dlg.querySelector(s);
let dlg = null, mesin = null, aktif = 0, arus = null, video = null, depan = true, opsi = null, fotoBlob = null, fotoUrl = '';
const gambarDesain = new Map();

function buatDialog() {
    dlg = document.createElement('dialog');
    dlg.className = 'coba'; dlg.setAttribute('aria-label', 'Coba di badanmu');
    dlg.innerHTML = `<div class="coba-isi">
        <div class="coba-layar">
            <canvas></canvas>
            <img class="coba-foto" alt="Fotomu memakai kaos ini" hidden>
            <div class="coba-atas"><button type="button" class="coba-bulat" data-tutup aria-label="Tutup"><i class="fas fa-times"></i></button><button type="button" class="coba-bulat" data-putar aria-label="Ganti kamera" hidden><i class="fas fa-sync-alt"></i></button></div>
            <div class="coba-tunggu"><img alt=""><h3></h3><div class="coba-bilah"><i></i></div><p></p><button type="button" class="coba-tombol" hidden></button></div>
            <div class="coba-pesan" role="status" hidden></div>
        </div>
        <div class="coba-bawah">
            <div class="coba-nama"><span></span><b></b></div>
            <div class="coba-pilih" data-warna role="group" aria-label="Warna"></div>
            <div class="coba-pilih" data-ukuran role="group" aria-label="Ukuran"></div>
            <div class="coba-aksi"><button type="button" class="coba-jepret" disabled></button><button type="button" class="coba-beli">Beli sekarang</button></div>
            <p class="coba-catatan">Gambaran desain dan warna saja. Untuk ukuran, lihat tabel ukuran.</p>
        </div></div>`;
    document.body.append(dlg);
    video = Object.assign(document.createElement('video'), { muted: true, playsInline: true }); video.className = 'coba-kamera'; $('.coba-layar').prepend(video);
    $('[data-tutup]').onclick = () => fotoBlob ? hapusFoto() : dlg.close();
    $('[data-putar]').onclick = () => { depan = !depan; nyalakanKamera(aktif).catch(gagal); };
    $('.coba-jepret').onclick = () => fotoBlob ? simpanFoto() : jepret();
    $('.coba-beli').onclick = () => { dlg.close(); opsi.beli(); };
    dlg.addEventListener('close', berhenti);
    dlg.addEventListener('cancel', e => { if (fotoBlob) { e.preventDefault(); hapusFoto(); } });   // Esc atau tombol kembali: dari foto ke kamera dulu
    window.addEventListener('popstate', () => dlg.open && dlg.close());
    document.addEventListener('visibilitychange', () => { if (dlg.open && !document.hidden && arus) video.play().catch(() => { }); });
}

function pesan(t) { const e = $('.coba-pesan'); e.hidden = !t; if (t && e.textContent !== t) e.textContent = t; }
function tunggu(judul, isi, persen, tombol) {
    $('.coba-tunggu').hidden = !judul; if (!judul) return;
    $('.coba-tunggu h3').textContent = judul; $('.coba-tunggu p').textContent = isi || '';
    $('.coba-bilah').hidden = persen === undefined; $('.coba-bilah i').style.width = `${Math.round((persen || 0) * 100)}%`;
    const b = $('.coba-tunggu .coba-tombol'); b.hidden = !tombol; if (tombol) { b.textContent = tombol[0]; b.onclick = tombol[1]; }
}

/* Pilihan warna dan ukuran memakai data dan pilihan yang sama dengan halaman produk. */
function gambarPilihan() {
    const s = opsi.keadaan();
    $('.coba-nama span').textContent = s.nama; $('.coba-nama b').textContent = s.harga;
    for (const [jenis, daftar] of [['warna', s.warna], ['ukuran', s.ukuran]]) {
        const k = $(`[data-${jenis}]`); k.textContent = '';
        for (const x of daftar) {
            const b = document.createElement('button'); b.type = 'button'; b.disabled = !x.ada; b.setAttribute('aria-pressed', x.aktif);
            if (x.contoh) b.insertAdjacentHTML('beforeend', x.contoh);
            b.append(x.nama); b.onclick = () => { opsi.pilih(jenis, x.nama); gambarPilihan(); if (jenis === 'warna') { hapusFoto(); pakaikan(true); } };
            k.append(b);
        }
    }
}

// Warna kain dalam cahaya linear. Hitam dan putih kaos tidak pernah 0 atau 1.
function warnaKain(hex) {
    const n = parseInt(hex.slice(1).replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16);
    return [n >> 16, n >> 8 & 255, n & 255].map(v => .028 + .8 * Math.pow(v / 255, 2.2));
}
async function pakaikan(tirai) {
    const s = opsi.keadaan(), n = aktif;
    if (!mesin) return;
    if (!gambarDesain.has(s.desain)) gambarDesain.set(s.desain, new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = s.desain; }));
    let g; try { g = await gambarDesain.get(s.desain); } catch (e) { gambarDesain.delete(s.desain); throw e; }
    if (n !== aktif) return;
    if (mesin.sumber !== s.desain) { mesin.pasangDesain(g); mesin.sumber = s.desain; }
    mesin.warna = warnaKain(s.hex);
    if (tirai && !matchMedia('(prefers-reduced-motion:reduce)').matches) mesin.mulaiTirai = performance.now();
}

async function nyalakanKamera(n) {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('tidak ada kamera'), { name: 'TidakDidukung', kamera: true });
    matikanKamera();
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: depan ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }).catch(e => { e.kamera = true; throw e; });
    if (n !== aktif) { s.getTracks().forEach(t => t.stop()); return; }
    arus = s; video.srcObject = s; await video.play();
    const arah = s.getVideoTracks()[0].getSettings().facingMode;
    if (mesin) { mesin.cermin = arah ? arah !== 'environment' : depan; mesin.bersih(); }
    s.getVideoTracks()[0].onended = () => { if (n === aktif && arus === s) gagal(Object.assign(new Error('kamera berhenti'), { name: 'NotReadableError', kamera: true })); };
    navigator.mediaDevices.enumerateDevices().then(d => { $('[data-putar]').hidden = !arah || d.filter(x => x.kind === 'videoinput').length < 2; }).catch(() => { });
}
function matikanKamera() { arus?.getTracks().forEach(t => t.stop()); arus = null; if (video) video.srcObject = null; }

function putaran(n, m) {
    let lalu = -1, sejak = performance.now(), hilang = sejak, akhir = 0;
    const satu = () => {
        if (n !== aktif) return;
        requestAnimationFrame(satu);
        const kini = performance.now();
        // ada HP yang jam videonya tidak berjalan: gambarnya tetap diambil 4 kali per detik
        if (m.rusak || fotoBlob || !arus || video.readyState < 2 || document.hidden || video.currentTime === lalu && kini - akhir < 250) return;
        lalu = video.currentTime; akhir = kini;
        mesin.tirai = mesin.mulaiTirai ? Math.min(1, (kini - mesin.mulaiTirai) / 650) : 1;
        try { mesin.proses(video, m, kini); }
        catch (e) { if (m.delegate === 'CPU') return gagal(e); console.warn('coba: pindah ke CPU', e); m.rusak = true; keCPU(m).then(() => { m.rusak = false; opsi.catat('CPU'); }, gagal); return; }
        if (mesin.kosong > 5 && m.delegate === 'GPU' && !m.pindah) { console.warn('coba: kaos tidak terbaca di GPU, pindah ke CPU'); keCPU(m).then(() => { mesin.kosong = 0; opsi.catat('CPU'); }, gagal); }
        if (!mesin.kain) return;   // hasil pertama belum ada: jangan perlihatkan orangnya masih memakai kaosnya sendiri
        if (!dlg.classList.contains('nyala')) { dlg.classList.add('nyala'); tunggu(); $('.coba-jepret').disabled = false; sejak = kini; }
        if (mesin.badan) hilang = kini;
        pesan(kini - hilang > 900 ? 'Mundur sedikit sampai bahumu terlihat' : mesin.kosong > 5 ? m.delegate === 'CPU' ? 'Kaosmu belum terbaca. Coba tempat yang lebih terang' : 'Menyesuaikan dengan HP ini' : kini - sejak < 5000 ? 'Paling pas kalau kamu memakai kaos polos' : '');
    };
    satu();
}

function gagal(e) {
    console.warn('coba:', e);
    aktif++; matikanKamera(); pesan(''); dlg.classList.remove('nyala'); $('.coba-jepret').disabled = true;
    const lagi = ['Coba lagi', mulai], pindah = opsi.dalamAplikasi && [opsi.namaLuar, () => { dlg.close(); opsi.bukaLuar(); }];
    if (pindah && e.kamera) return tunggu('Kamera tidak bisa dibuka di sini', 'Browser dalam aplikasi ini tidak memberi izin kamera. Buka halaman ini di browser HP, lalu tekan tombol coba lagi.', undefined, pindah);
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError') return tunggu('Izin kamera belum aktif', 'Ketuk ikon di sebelah alamat web, izinkan Kamera, lalu coba lagi.', undefined, lagi);
    if (e.name === 'NotReadableError' || e.name === 'AbortError') return tunggu('Kamera sedang dipakai aplikasi lain', 'Tutup aplikasi kamera atau panggilan video, lalu coba lagi.', undefined, lagi);
    if (e.kamera) return tunggu('Kamera tidak ditemukan', 'Buka halaman ini di HP atau laptop yang punya kamera.', undefined, lagi);
    if (e.message === 'webgl2') return tunggu('Belum didukung di sini', 'Buka halaman ini di Chrome versi terbaru atau di HP lain.', undefined, lagi);
    tunggu('Belum bisa dibuka', 'Periksa internetmu, lalu coba lagi.', undefined, lagi);
}

async function mulai() {
    const n = ++aktif;
    pesan(''); dlg.classList.remove('nyala'); $('.coba-jepret').disabled = true; $('[data-putar]').hidden = true;
    $('.coba-tunggu img').src = opsi.keadaan().foto;
    tunggu('Izinkan kamera', 'Videomu diolah di perangkat ini saja, tidak dikirim atau disimpan.');
    try {
        mesin ||= new Mesin($('canvas'));
        const model = siapkanModel(p => { if (n === aktif && arus && !dlg.classList.contains('nyala')) tunggu(p < 1 ? `Menyiapkan ${Math.round(p * 100)}%` : 'Sebentar lagi', 'Unduhan sekitar 18 MB, hanya untuk pertama kali.', p); });
        model.catch(() => { });
        await nyalakanKamera(n); if (n !== aktif) return;
        tunggu('Menyiapkan', 'Unduhan sekitar 18 MB, hanya untuk pertama kali.', 0);
        const [m] = await Promise.all([model, pakaikan()]); if (n !== aktif) return;
        opsi.catat(m.delegate);
        putaran(n, m);
    } catch (e) { if (n === aktif) gagal(e); }
}
function berhenti() { aktif++; matikanKamera(); hapusFoto(); dlg.classList.remove('nyala'); pesan(''); document.documentElement.style.overflow = ''; }

/* ---------- foto ---------- */
function tombolFoto() { $('.coba-jepret').textContent = fotoBlob ? 'Simpan foto' : 'Ambil foto'; $('[data-tutup]').setAttribute('aria-label', fotoBlob ? 'Kembali ke kamera' : 'Tutup'); $('.coba-foto').hidden = !fotoBlob; }
async function jepret() {
    const c = $('canvas'), k = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }), x = k.getContext('2d'), u = Math.round(Math.min(c.width, c.height) * .034);
    x.drawImage(c, 0, 0); x.font = `700 ${u}px Inter, Arial, sans-serif`; x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = u * .5; x.fillText(location.hostname, u, c.height - u);
    const b = await new Promise(ok => k.toBlob(ok, 'image/jpeg', .93)); if (!b || !dlg.open) return;
    fotoBlob = b; fotoUrl = URL.createObjectURL(b); $('.coba-foto').src = fotoUrl; pesan(''); tombolFoto(); opsi.catat('foto');
}
async function simpanFoto() {
    const f = new File([fotoBlob], 'coba-kaos.jpg', { type: 'image/jpeg' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = Object.assign(document.createElement('a'), { href: fotoUrl, download: f.name }); a.click();
}
function hapusFoto() { if (!fotoBlob) return; fotoBlob = null; URL.revokeObjectURL(fotoUrl); tombolFoto(); }

export async function bukaCoba(o) {
    opsi = o; if (!dlg) buatDialog();
    await css; gambarPilihan(); tombolFoto(); depan = true;
    if (!dlg.open) dlg.showModal();
    document.documentElement.style.overflow = 'hidden';
    return mulai();
}
