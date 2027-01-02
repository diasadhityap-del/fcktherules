/* Mencocokkan warna kaos dengan foto produknya sendiri, tanpa pengaturan di admin: kaos baru langsung bisa dicoba.
   Setiap foto detail diperkecil, latarnya (transparan atau polos) dibuang, dan tiap potong baju di dalamnya dicatat: kotaknya, warna kainnya, lengan panjang atau pendek.
   Foto yang lebih dulu menang, jadi tampak depan (diunggah sebelum tampak belakang, atau di atasnya) yang terpakai. */
const HEX = { black: [17, 17, 17], hitam: [17, 17, 17], white: [246, 246, 246], putih: [246, 246, 246], red: [200, 40, 40], merah: [200, 40, 40], blue: [37, 99, 200], biru: [37, 99, 200], navy: [28, 42, 74], green: [46, 125, 80], hijau: [46, 125, 80], yellow: [250, 205, 40], kuning: [250, 205, 40], grey: [140, 140, 140], gray: [140, 140, 140], abu: [140, 140, 140], cream: [240, 230, 208], krem: [240, 230, 208], brown: [105, 68, 38], cokelat: [105, 68, 38], coklat: [105, 68, 38], maroon: [105, 28, 42], pink: [240, 155, 190], orange: [235, 120, 40], oranye: [235, 120, 40], purple: [110, 60, 150], ungu: [110, 60, 150], olive: [95, 95, 50], beige: [222, 205, 175], tan: [200, 170, 130] };
export const rgbWarna = nama => String(nama).toLowerCase().split(/[^a-z]+/).map(k => HEX[k]).find(Boolean) || null;

/* d: RGBA w x h. Mengembalikan [{ kotak: [x, y, w, h] 0..1, kain: [r, g, b], panjang }] urut dari atas lalu kiri; kosong kalau bukan foto baju di latar polos. */
export function cariBaju(d, w, h) {
    const n = w * h, tepi = [[], [], []]; let bening = 0, nt = 0;
    const cek = i => { nt++; if (d[i * 4 + 3] < 20) bening++; else for (let c = 0; c < 3; c++) tepi[c].push(d[i * 4 + c]); };
    for (let x = 0; x < w; x += 2) { cek(x); cek(n - w + x); } for (let y = 0; y < h; y += 2) { cek(y * w); cek(y * w + w - 1); }
    const tembus = bening > nt * .6, tengah = a => a.sort((p, q) => p - q)[a.length >> 1], latar = tembus ? null : tepi.map(tengah);
    for (const tol of tembus ? [0] : [3, 9, 18]) {
        const kosong = i => tembus ? d[i * 4 + 3] < 60 : d[i * 4 + 3] < 20 || (Math.abs(d[i * 4] - latar[0]) <= tol && Math.abs(d[i * 4 + 1] - latar[1]) <= tol && Math.abs(d[i * 4 + 2] - latar[2]) <= tol);
        const luar = new Uint8Array(n), a = []; const dorong = i => { if (!luar[i] && kosong(i)) { luar[i] = 1; a.push(i); } };
        for (let x = 0; x < w; x++) { dorong(x); dorong(n - w + x); } for (let y = 0; y < h; y++) { dorong(y * w); dorong(y * w + w - 1); }
        while (a.length) { const i = a.pop(), x = i % w; if (x) dorong(i - 1); if (x < w - 1) dorong(i + 1); if (i >= w) dorong(i - w); if (i < n - w) dorong(i + w); }
        const id = new Int32Array(n), hasil = []; let nomor = 0;
        for (let s = 0; s < n; s++) {
            if (luar[s] || id[s]) continue; const b = [s]; id[s] = ++nomor; let x0 = w, x1 = 0, y0 = h, y1 = 0;
            for (let k = 0; k < b.length; k++) { const i = b[k], x = i % w, y = i / w | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !luar[j] && !id[j]) { id[j] = nomor; b.push(j); } }
            const bw = x1 - x0 + 1, bh = y1 - y0 + 1, isi = b.length / (bw * bh), v = [[], [], []];
            if (b.length < n * .025 || bw / bh < .7 || bw / bh > 1.75 || isi < .42 || isi > .93 || (bw > w * .985 && bh > h * .985)) continue;
            for (let y = y0 + bh * .66 | 0; y < y0 + bh * .9; y += 2) for (let x = x0 + bw * .38 | 0; x < x0 + bw * .62; x += 2) { const i = y * w + x; if (id[i] === nomor) for (let c = 0; c < 3; c++) v[c].push(d[i * 4 + c]); }
            if (v[0].length < 12) continue;
            // lengan panjang: di dekat ujung bawah, lengannya masih ada di kiri dan kanan badan
            let potong = 0, baris = 0; for (let y = y0 + bh * .82 | 0; y < y0 + bh * .95; y++) { let r = 0, dalam = false; for (let x = x0; x <= x1; x++) { const q = id[y * w + x] === nomor; if (q && !dalam) r++; dalam = q; } baris++; if (r >= 3) potong++; }
            hasil.push({ kotak: [x0 / w, y0 / h, bw / w, bh / h], kain: v.map(tengah), panjang: potong > baris * .35 });
        }
        if (hasil.length) return hasil.sort((p, q) => Math.abs(p.kotak[1] - q.kotak[1]) > .1 ? p.kotak[1] - q.kotak[1] : p.kotak[0] - q.kotak[0]);
    }
    return [];
}

/* daftar: [{ url, baju: cariBaju() }] urut foto; warna: nama warna produk. Mengembalikan { nama: { url, kotak, panjang } | null }. */
export function cocokkan(daftar, warna) {
    const ketemu = daftar.flatMap(f => f.baju.map(b => ({ url: f.url, ...b }))), o = {}, jarak = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // yang tampil besar di fotonya didahulukan: stiker atau pin di foto bonus bisa lebih mirip nama warnanya daripada kaosnya sendiri
    const luas = b => b.kotak[2] * b.kotak[3], batas = Math.max(...ketemu.map(luas)) / 2, besar = ketemu.filter(b => luas(b) >= batas), semua = [...besar, ...ketemu.filter(b => luas(b) < batas)];
    for (const nama of warna) { o[nama] = null; const c = rgbWarna(nama); if (!c) continue; for (const calon of [besar, semua]) { const j = calon.map(b => jarak(b.kain, c)), m = Math.min(...j); if (m < 95) { o[nama] = calon[j.findIndex(v => v <= m + 14)]; break; } } }
    // nama warna yang tidak dikenal: pakai baju yang belum terpakai dan jelas berbeda warnanya, kalau tinggal satu pilihan
    const kosong = warna.filter(x => !o[x]), pakai = Object.values(o).filter(Boolean), sisa = []; for (const b of semua) if (![...pakai, ...sisa].some(p => jarak(p.kain, b.kain) < 40)) sisa.push(b);
    if (kosong.length === 1 && sisa.length >= 1) o[kosong[0]] = sisa[0];
    return o;
}

const DASAR = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/;
const muat = a => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = a; });
const angka = v => Math.max(0, v).toFixed(4);
export function alamatKaos({ url, kotak }, sisi, pas = false) {   // potongan bajunya saja, di atas putih, persegi; pas: tanpa ruang kosong di atas dan bawahnya, untuk ditampilkan
    if (!kotak) return url.replace(DASAR, `$1c_pad,w_${sisi},h_${sisi},b_white,f_jpg,q_90/`);
    const p = .03, x = Math.max(0, kotak[0] - p * kotak[2]), y = Math.max(0, kotak[1] - p * kotak[3]), w = Math.min(1 - x, kotak[2] * (1 + 2 * p)), h = Math.min(1 - y, kotak[3] * (1 + 2 * p));
    return url.replace(DASAR, `$1c_crop,g_north_west,x_${angka(x)},y_${angka(y)},w_${angka(w)},h_${angka(h)}/c_${pas ? 'limit' : 'pad'},w_${sisi},h_${sisi},b_white,f_jpg,q_90/`);
}
export const alamatDesain = u => DASAR.test(u || '') ? u.replace(DASAR, '$1c_limit,w_1000,h_1500,f_auto,q_90/') : '';
const simpan = new Map();
async function bacaBaju(url) {
    try {
        const i = await muat(url.replace(DASAR, '$1c_limit,w_360,h_480,f_png/')), w = i.naturalWidth, h = i.naturalHeight, k = document.createElement('canvas'), c = k.getContext('2d', { willReadFrequently: true });
        const cari = t => { k.width = w + 2 * t; k.height = h + 2 * t; c.drawImage(i, t, t); return cariBaju(c.getImageData(0, 0, k.width, k.height).data, k.width, k.height).map(b => ({ ...b, kotak: lepasTepi(b.kotak, w, h, t) })); };
        const baju = cari(0); return { url, baju: baju.length ? baju : cari(12) };   // PNG yang dipotong pas di tepi kaos baru terbaca setelah diberi tepi kosong
    } catch (e) { return { url, baju: [] }; }
}
export const lepasTepi = ([x, y, l, t], w, h, tepi) => [(x * (w + 2 * tepi) - tepi) / w, (y * (h + 2 * tepi) - tepi) / h, l * (w + 2 * tepi) / w, t * (h + 2 * tepi) / h];
export function kaosProduk(foto, warna, png = {}) {   // foto: alamat foto detail produk, png: { nama warna: alamat PNG kaos dari admin }; hasilnya diingat selama halaman terbuka
    const kunci = JSON.stringify([foto, warna, png]); if (simpan.has(kunci)) return simpan.get(kunci);
    const janji = Promise.all([Promise.all(foto.filter(u => DASAR.test(u)).slice(0, 8).map(bacaBaju)), Promise.all(warna.filter(w => DASAR.test(png[w] || '')).map(async w => [w, await bacaBaju(png[w])]))]).then(([daftar, dariAdmin]) => {
        const o = cocokkan(daftar, warna); if (![...daftar, ...dariAdmin.map(x => x[1])].some(f => f.baju.length)) simpan.delete(kunci);
        for (const [w, f] of dariAdmin) o[w] = cocokkan([f], [w])[w] || o[w];   // PNG dari admin selalu menang
        return o;
    });
    simpan.set(kunci, janji); return janji;
}
