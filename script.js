import {
    listenProduk, listenStok, stokId, listenGaleri, listenBanners, listenBannerText,
    auth, customerSignUp, customerSignIn, customerSignOut, customerSignInGoogle, onAuthStateChanged,
    getCustomerProfile, updateCustomerProfile, getCustomerOrders
} from './firebase.js?v=20261231';
import { earlyDari, earlyJalan, earlyPrivat, pidStokEarly, idStokEarly } from './payment-worker/early.js?v=3';
import * as FBX from './firebase.js?v=20261231';   // namespace: listenAksesoris dicek manual supaya firebase.js lama (cache) tidak mematikan seluruh situs

let cartItems = [];
const URL_GAS_BITESHIP = "https://script.google.com/macros/s/AKfycbyDTEPvP5yndja35U02nkC4lsYRy3vQqVe2s4NTx-MxBE8MCSB9co2ztG5ZDMtJzuAO/exec";
let ongkirSaatIni = 0;

// Pelacak aktivitas (ftr-track.js): aman dipanggil walau pelacak belum termuat.
function ftrEv(k, d, o) { try { if (window.ftrEvent) window.ftrEvent(k, d, o); } catch (e) { } }

// ===== CUSTOMER AUTH STATE =====
let currentCustomer = null;
let authMode = 'signin'; // 'signin' | 'signup'
let mastProfileName = ''; // nama profil untuk tombol akun di masthead

const PAGE_SLUGS = {
    home: '/',
    preorder: '/preorder',
    katalog: '/katalog',
    arsip: '/arsip',
    galeri: '/galeri',
    tentang: '/tentang',
    berita: '/berita',
    diskusi: '/diskusi',
    pantau: '/pantau'
};

const SLUG_TO_PAGE = {
    '': 'home',
    'preorder': 'preorder',
    'katalog': 'katalog',
    'arsip': 'arsip',
    'galeri': 'galeri',
    'tentang': 'tentang',
    'berita': 'berita',
    'diskusi': 'diskusi',
    'pantau': 'pantau',
    'pelunasan': 'pantau',   // alamat lama, sekarang satu halaman
    'resi': 'pantau'
};

const PRODUCT_PAGES = ['detail', 'form', 'summary'];
const CART_PAGES = ['cartPage', 'cartForm', 'cartSummary'];
const ORDER_PAGES = [...PRODUCT_PAGES, ...CART_PAGES];
const butuhIsiKeranjang = id => id === 'cartForm' || id === 'cartSummary';   // cartPage sendiri boleh kosong

const CART_SLUGS = {
    cartPage: '/keranjang',
    cartForm: '/keranjang/form',
    cartSummary: '/keranjang/summary'
};

function updateMeta(title, description) {
    document.title = title;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.content = description;

    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.content = title;

    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.content = description;
}

const META = {
    home: { title: 'Gloriam | Kaos Sepak Bola & Streetwear. Make a Stand with Pride', desc: 'Gloriam (gloriam.id), brand kaos dan streetwear sepak bola Indonesia sejak 2024. Lihat katalog, pre order, dan arsip desain. Make a stand with pride.' },
    katalog: { title: 'Katalog | Gloriam', desc: 'Katalog kaos, longsleeve, dan scarf Gloriam: streetwear sepak bola Indonesia.' },
    preorder: { title: 'Pre Order | Gloriam', desc: 'Pre order kaos dan scarf sepak bola terbaru dari Gloriam.' },
    arsip: { title: 'Arsip | Gloriam', desc: 'Arsip kaos dan desain lama Gloriam.' },
    galeri: { title: 'Galeri | Gloriam', desc: 'Foto kaos dan streetwear sepak bola Gloriam.' },
    tentang: { title: 'Tentang Gloriam, Streetwear Sepak Bola', desc: 'Gloriam: soccer culture, street attitude. Clothing label, media platform, publishing space, and community built around football culture.' },
    berita: { title: 'Berita | Gloriam Journal', desc: 'Berita football, Indonesia, dan budaya jalanan dari Gloriam.' },
    pantau: { title: 'Cek Pesanan | Gloriam', desc: 'Lihat status pesanan, lacak paket, dan lunasi sisa pembayaran dengan ID Order, email, atau nomor HP.' },
    diskusi: { title: 'Diskusi | Gloriam Journal', desc: 'Diskusi komunitas Gloriam: post tim, reaksi, dan balasan.' }
};

function slugify(text) {
    return text.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').trim();
}

function formatRupiah(value) {
    return 'Rp' + Number(String(value).replace(/\D/g, '')).toLocaleString('id-ID');
}

function hargaAngka(value) {
    return Number(String(value).replace(/\D/g, ''));
}

function totalKeranjang() {
    return cartItems.reduce((sum, i) => sum + hargaItem(i.prod, i.addons), 0);
}

// Gambar Cloudinary diminta seukuran tempat tampilnya (WebP/AVIF, transparansi tetap). URL lain dan yang sudah diatur dibiarkan.
const gambar = (url, lebar) => String(url || '').replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/, `$1f_auto,q_auto,c_limit,w_${lebar}/`);

let galleryImages = [];
let products = [];
// Yang boleh tampil di daftar mana pun. Early pre-order privat hanya dibuka lewat link-nya: /early-{kode}
const produkUmum = () => products.filter(p => !earlyPrivat(p.early));
const slugProduk = p => earlyPrivat(p.early) ? 'early-' + p.early.kode : slugify(p.name);
// Link privat tetap membuka produknya sesudah pre-order dibuka. Sebelum itu, alamat bernama produk tidak membukanya.
const cariSlug = slug => products.find(p => slugProduk(p) === slug) || products.find(p => p.kodeEarly && 'early-' + p.kodeEarly === slug);
let cart = { prod: null, size: '', color: '' };
let lastPage = 'home';
let routed = false;

// ── STOK VARIAN (per warna + ukuran) ────────────────────────
// Produk yang punya dokumen stok = stoknya dibatasi per varian. Produk tanpa dokumen stok = perilaku lama.
const STOK_SIZES = ["S", "M", "L", "XL", "XXL", "XXXL"];
let stokMap = {};    // id varian -> qty
let stokPids = {};   // id produk -> true
const stokTracked = p => !!(p && stokPids[p.id]);
const stokQty = (p, color, size) => Number(stokMap[stokId(p.id, color, size)]) || 0;
function stokTotal(p, color) {
    if (p.acc) return stokQty(p, '-', '-');   // aksesoris: satu angka stok, tanpa warna/ukuran
    return STOK_SIZES.reduce((sum, s) => sum + (color
        ? stokQty(p, color, s)
        : p.colors.reduce((a, c) => a + stokQty(p, c, s), 0)), 0);
}
const stokDiKeranjang = (p, color, size) => cartItems.filter(i => i.prod.id === p.id && i.color === color && i.size === size).length;
function sizeTersedia(p, color, size) {
    if (!stokTracked(p)) return p.stock.includes(size);
    return color ? stokQty(p, color, size) > 0 : p.colors.some(c => stokQty(p, c, size) > 0);
}
const warnaTersedia = (p, color) => !stokTracked(p) || STOK_SIZES.some(s => stokQty(p, color, s) > 0);
// Stok khusus early pre-order: satu angka untuk semua warna dan ukuran. null = tidak dibatasi atau early tidak berjalan.
const sisaEarly = p => earlyJalan(p.early) && stokMap[idStokEarly(p.early)] !== undefined ? Math.max(0, stokMap[idStokEarly(p.early)]) : null;
const earlyHabis = p => sisaEarly(p) === 0;
// ── TAMBAHAN OPSIONAL (mis. lengan panjang, bundling syal) ──
// Produk punya p.addons = [{nama, harga}]; pilihan pembeli disimpan sebagai daftar nama di cart.addons / item.addons
const escA = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const addonsItem = (prod, names) => (names || []).map(n => (prod.addons || []).find(a => a.nama === n)).filter(Boolean);
const hargaItem = (prod, names) => (earlyJalan(prod.early) ? prod.early.harga : hargaAngka(prod.price)) + addonsItem(prod, names).reduce((sum, a) => sum + a.harga, 0);
// Selama early pre-order: harga pre-order dicoret, di samping harga early. data-harga = yang dibayar (dibaca tema.js).
const hargaPreorder = (prod, names) => formatRupiah(hargaItem(prod, names) - prod.early.harga + hargaAngka(prod.price));
const tulisHarga = (prod, names) => earlyJalan(prod.early)
    ? `<s>${hargaPreorder(prod, names)}</s> <b data-harga>${formatRupiah(hargaItem(prod, names))}</b>` : formatRupiah(hargaItem(prod, names));
// Di kartu produk: cukup lihat beranda sudah tahu harga early, harga pre-order, dan sisa waktunya
const hargaKartu = p => earlyJalan(p.early)
    ? (earlyHabis(p) ? `Early habis <small>Pre-order ${hargaPreorder(p)}</small>`
        : `<b data-harga>${formatRupiah(hargaItem(p))}</b> <small>Pre-order <s>${hargaPreorder(p)}</s></small>${sisaEarly(p) === null ? '' : ` <small class="sisa-early">Sisa ${sisaEarly(p)} pcs</small>`}`) : tulisHarga(p);
const sisaWaktu = sampai => {
    const d = Math.max(0, Math.ceil((sampai - Date.now()) / 1000)), hari = Math.floor(d / 86400);
    return (hari ? hari + ' hari ' : '') + [Math.floor(d / 3600) % 24, Math.floor(d / 60) % 60, d % 60].map(n => String(n).padStart(2, '0')).join(':');
};
// Tiga kotak: hari, jam, menit. Di hari terakhir jadi jam, menit, detik.
const kotakWaktu = sampai => {
    const d = Math.max(0, Math.ceil((sampai - Date.now()) / 1000)), hari = Math.floor(d / 86400), jam = Math.floor(d / 3600) % 24, menit = Math.floor(d / 60) % 60;
    return (hari ? [[hari, 'hari'], [jam, 'jam'], [menit, 'menit']] : [[jam, 'jam'], [menit, 'menit'], [d % 60, 'detik']])
        .map(([n, satuan]) => `<span><b>${String(n).padStart(2, '0')}</b> ${satuan}</span>`).join(' ');
};
const namaAddons = (prod, names) => addonsItem(prod, names).map(a => a.nama).join(', ');
const labelAddons = (prod, names) => { const t = namaAddons(prod, names); return t ? ` + ${t}` : ''; };
const produkHabis = p => p.badge === 'sold' || (stokTracked(p) && stokTotal(p) <= 0) || earlyHabis(p);
// Aksesoris: tanpa warna & ukuran -> varian tunggal '-' (sama dengan stokIdAks di firebase.js)
const varLabel = (prod, color, size, names) => prod.acc ? 'Aksesoris' : `${color} | ${size}${labelAddons(prod, names)}`;
const awalCart = p => ({ prod: p, size: p.acc ? '-' : '', color: p.acc ? '-' : (p.colors.length === 1 ? p.colors[0] : ''), addons: [] });

// ── KERANJANG & ISIAN TERSIMPAN (tahan muat ulang halaman) ──
// localStorage: isi keranjang (tanpa harga, harga selalu diambil dari data produk terbaru).
// sessionStorage: isian alamat + pilihan "beli langsung", hilang sendiri saat tab ditutup.
const KUNCI_KERANJANG = 'ftr_keranjang';
const KUNCI_PILIHAN = 'ftr_pilihan';
const KUNCI_BAYAR = 'ftr_bayar';   // sedang di halaman Midtrans penuh
const KUNCI_FORM = { single: 'ftr_form_single', cart: 'ftr_form_cart' };
const KOLOM_FORM = ['Name', 'Phone', 'Email', 'Address', 'Provinsi', 'Kota', 'Kecamatan', 'Kelurahan'];
function bacaSimpanan(store, kunci) { try { return JSON.parse(window[store].getItem(kunci)); } catch (e) { return null; } }
function tulisSimpanan(store, kunci, isi) {
    try { if (isi) window[store].setItem(kunci, JSON.stringify(isi)); else window[store].removeItem(kunci); } catch (e) { }
}

// ── BROWSER DI DALAM APLIKASI (Instagram, dll) ──
// Popup Midtrans adalah iframe pihak ketiga dan e-wallet dibuka lewat aplikasi lain; keduanya sering diblokir di sini.
// Jadi: bayar lewat halaman Midtrans penuh, dan sediakan tombol pindah ke Chrome / browser HP.
const UA = navigator.userAgent;
const DALAM_APLIKASI = /Instagram|FBAN|FBAV|Barcelona|musical_ly|TikTok|Bytedance|\bLine\//i.test(UA);
const DI_ANDROID = /Android/i.test(UA);

// Keranjang & pesanan tidak ikut pindah antar browser, jadi dititipkan di alamat (?pindah=). Isinya hanya produk, warna,
// ukuran, dan ID pesanan yang belum dibayar. Nama, nomor HP, dan alamat TIDAK pernah ditaruh di sini.
// Data dari alamat bisa dibuat siapa saja, jadi setiap nilai diperiksa. Harga selalu dari data produk.
const pindahan = (() => {
    const kosong = { bayar: null, pilihan: null, petunjuk: false };
    try {
        const q = new URLSearchParams(location.search);
        const midtrans = /^([A-Z0-9-]{3,40})_([FP])[A-Za-z0-9]+$/.exec(q.get('order_id') || '');   // pulang dari halaman Midtrans
        if (midtrans) return { ...kosong, pulang: { kode: midtrans[1], tahap: midtrans[2] } };
        const d = JSON.parse(q.get('pindah') || 'null');
        if (!d) return kosong;
        const teks = (t, n) => typeof t === 'string' && t.length > 0 && t.length <= n;
        const item = i => i && /^[\w-]{1,60}$/.test(i.pid) && teks(i.color, 60) && teks(i.size, 10)
            ? { pid: i.pid, acc: !!i.acc, color: i.color, size: i.size, addons: (Array.isArray(i.addons) ? i.addons : []).filter(a => teks(a, 80)).slice(0, 10) } : null;
        const lama = bacaSimpanan('localStorage', KUNCI_KERANJANG) || [];
        const baru = (Array.isArray(d.k) ? d.k : []).slice(0, 30).map(i => { const x = item(i); return x && Number.isSafeInteger(i.id) ? { id: i.id, ...x } : null; })
            .filter(x => x && !lama.some(l => l.id === x.id));
        if (baru.length) tulisSimpanan('localStorage', KUNCI_KERANJANG, [...lama, ...baru]);
        const b = Array.isArray(d.b) && /^[A-Z0-9-]{3,40}$/.test(d.b[0]) ? { kode: d.b[0], tahap: d.b[1] === 'P' ? 'P' : 'F' } : null;
        return { bayar: b, pilihan: item(d.s), petunjuk: d.m === 1 };
    } catch (e) { return kosong; }
})();

// Item tersimpan yang produknya belum tiba dari server. Tetap ikut disimpan supaya tidak hilang kalau data terlambat.
let keranjangTertunda = (() => {
    const isi = bacaSimpanan('localStorage', KUNCI_KERANJANG);
    return Array.isArray(isi) ? isi.filter(i => i && i.pid && i.id) : [];
})();
function simpanKeranjang() {
    const isi = [
        ...cartItems.map(i => ({ id: i.id, pid: i.prod.id, acc: !!i.prod.acc, color: i.color, size: i.size, addons: i.addons || [] })),
        ...keranjangTertunda
    ];
    tulisSimpanan('localStorage', KUNCI_KERANJANG, isi.length ? isi : null);
}
function pulihkanKeranjang() {
    if (!keranjangTertunda.length) return;
    // Jangan menambah item saat pembeli di halaman alamat/ringkasan: ongkir dan totalnya sudah dihitung.
    if (['cartForm', 'cartSummary'].some(id => document.getElementById(id)?.classList.contains('active'))) return;
    const sisa = [];
    keranjangTertunda.forEach(i => {
        const prod = products.find(p => p.id === i.pid);
        if (prod) cartItems.push({ id: i.id, prod, size: i.size, color: i.color, addons: Array.isArray(i.addons) ? i.addons : [] });
        // Dibuang hanya kalau daftarnya sudah tiba dan produknya memang tidak ada lagi (daftar kosong = data belum tiba)
        else if (!products.some(p => !!p.acc === !!i.acc)) sisa.push(i);
    });
    keranjangTertunda = sisa;
    simpanKeranjang();
    updateCartBadge();
    renderCartPage();
}
// Keranjang bisa berumur berhari-hari, jadi varian dicek lagi sebelum checkout.
function keranjangAdaYangHabis() {
    const i = cartItems.find(({ prod, color, size }) => produkHabis(prod) || !prod.colors.includes(color) || !sizeTersedia(prod, color, size));
    if (!i) return false;
    triggerAlert(`${i.prod.name}${i.prod.acc ? '' : ` (${i.color} | ${i.size})`} SUDAH HABIS, HAPUS DARI KERANJANG!`);
    return true;
}

// Nomor WA Indonesia: 08..., 62..., +62... (10-14 digit), spasi dan strip boleh. Hasil: angka saja, atau '' kalau salah.
function waValid(teks) {
    const d = String(teks || '').replace(/[\s().-]/g, '').replace(/^\+(?=62)/, '').replace(/^8/, '08');
    return /^(08|628)\d+$/.test(d) && d.length >= 10 && d.length <= 14 ? d : '';
}
function tampilSalahWA(id, salah) {
    const el = document.getElementById(id + 'Msg');   // belum ada di HTML lama yang masih tersimpan di cache
    if (el) el.hidden = !salah;
}
function cekWA(mode) {
    const el = document.getElementById(addrPrefix(mode) + 'Phone');
    const nomor = waValid(el.value);
    tampilSalahWA(el.id, !nomor);
    if (nomor) { el.value = nomor; return nomor; }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    triggerAlert('CEK LAGI NOMOR WHATSAPP!');
    return '';
}

// Kolom wajib yang masih kosong ditandai merah di tempatnya, lalu layar dibawa ke yang pertama.
const WAJIB = { Name: 'Isi nama penerima.', Phone: 'Isi nomor WhatsApp.', Provinsi: 'Pilih provinsi.', Kota: 'Pilih kota atau kabupaten.', Kecamatan: 'Pilih kecamatan.', Kelurahan: 'Pilih kelurahan.', Address: 'Isi alamat lengkap.' };
function tandaiKolom(el, pesan) {
    const kotak = el.closest('.input-group');
    if (!kotak) return;
    let p = kotak.querySelector('.kosong');
    kotak.classList.toggle('salah', !!pesan);
    if (pesan) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    if (!pesan) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement('p'); p.className = 'hint salah kosong'; kotak.appendChild(p); }
    p.textContent = pesan;
}
function formBelumLengkap(mode) {
    const p = addrPrefix(mode);
    const kosong = Object.keys(WAJIB).map(k => {
        const el = document.getElementById(p + k), isi = el && !el.value.trim();
        if (el) tandaiKolom(el, isi ? WAJIB[k] : '');
        return isi ? el : null;
    }).filter(Boolean);
    if (!kosong.length) return false;
    kosong[0].closest('.input-group').scrollIntoView({ behavior: 'smooth', block: 'center' });
    triggerAlert(kosong.length === 1 ? 'ADA 1 KOLOM YANG BELUM DIISI' : `ADA ${kosong.length} KOLOM YANG BELUM DIISI`);
    return true;
}
// Barang yang sedang dibeli ditampilkan di atas form alamat.
function isiRingkas(mode) {
    const el = document.querySelector(`#${mode === 'cart' ? 'cartForm' : 'form'} [data-ringkas]`);
    if (!el) return;
    const isi = mode === 'cart' ? cartItems : (cart.prod ? [cart] : []);
    el.innerHTML = isi.map(i => `
        <div class="ringkas-item"><img src="${gambar(i.prod.thumbnail, 300)}" alt="">
            <p><b>${escA(i.prod.name)}</b><span>${escA(varLabel(i.prod, i.color, i.size, i.addons))}</span></p>
            <strong>${formatRupiah(hargaItem(i.prod, i.addons))}</strong></div>`).join('');
    // isi keranjang bisa berubah sejak form terakhir dibuka, jadi totalnya ditulis ulang
    if (ongkirSaatIni > 0 && document.getElementById(mode === 'cart' ? 'cartTampilOngkir' : 'tampilOngkir')?.classList.contains('siap')) tulisOngkir(mode, '', true);
}

function simpanForm(mode) {
    const p = addrPrefix(mode), isi = {};
    KOLOM_FORM.forEach(k => { isi[k] = document.getElementById(p + k)?.value || ''; });
    tulisSimpanan('sessionStorage', KUNCI_FORM[mode], isi);
}
['input', 'change'].forEach(ev => document.addEventListener(ev, e => {
    const m = /^(in|cartIn)([A-Z][a-z]+)$/.exec(e.target.id || '');
    if (!m || !KOLOM_FORM.includes(m[2])) return;
    if (m[2] === 'Phone') tampilSalahWA(e.target.id, false);
    if (e.target.value.trim()) tandaiKolom(e.target, '');
    simpanForm(m[1] === 'in' ? 'single' : 'cart');
}));
// Dipanggil setiap halaman alamat dibuka: isian tersimpan dulu, sisanya dari profil. Kolom yang sudah terisi tidak ditimpa.
async function isiFormCheckout(mode) {
    isiRingkas(mode);
    muatWilayahLokal();
    warmBiteship();
    const p = addrPrefix(mode);
    const provSel = document.getElementById(p + 'Provinsi');
    if (provSel && provSel.options.length <= 1) initProvinsiDropdown();   // daftar provinsi tadi gagal dimuat
    const isi = bacaSimpanan('sessionStorage', KUNCI_FORM[mode]);
    if (isi) {
        ['Name', 'Phone', 'Email', 'Address'].forEach(k => {
            const el = document.getElementById(p + k);
            if (el && !el.value && isi[k]) el.value = isi[k];
        });
        if (provSel && !provSel.value && isi.Provinsi) {
            await cascadeSelectAddress(mode, { provinsi: isi.Provinsi, kota: isi.Kota, kecamatan: isi.Kecamatan, kelurahan: isi.Kelurahan });
            if (provSel.value) simpanForm(mode);
        }
    }
    await autofillCheckoutFromProfile(mode);
}

// ── CART FUNCTIONS ──────────────────────────────────────────
let addToCartLock = false;
function addToCart() {
    if (addToCartLock) return; // cegah double-tap memicu berkali-kali
    if (!cart.prod) return triggerAlert("PRODUK TIDAK DITEMUKAN!");
    if (produkHabis(cart.prod)) return triggerAlert("PRODUK INI SUDAH HABIS!");
    if (pilihanBelumLengkap()) return;

    if (stokTracked(cart.prod)) {
        const q = stokQty(cart.prod, cart.color, cart.size);
        if (q <= 0) return triggerAlert("STOK VARIAN INI HABIS!");
        if (stokDiKeranjang(cart.prod, cart.color, cart.size) + 1 > q) return triggerAlert(`STOK TINGGAL ${q}, SUDAH DI KERANJANG!`);
    }

    const sisa = sisaEarly(cart.prod);
    if (sisa !== null && cartItems.filter(i => i.prod.id === cart.prod.id).length + 1 > sisa) return triggerAlert(`STOK EARLY TINGGAL ${sisa}, SUDAH DI KERANJANG!`);

    addToCartLock = true;
    setTimeout(() => { addToCartLock = false; }, 800);

    cartItems.push({
        id: Date.now(),
        prod: cart.prod,
        size: cart.size,
        color: cart.color,
        addons: [...(cart.addons || [])]
    });

    vibrate([30, 30, 30]);
    ftrEv('tas', cart.prod && cart.prod.name);
    simpanKeranjang();
    updateCartBadge();
    showCartToast();
}

function openCart() {
    vibrate(30);
    renderCartPage();
    showPage('cartPage');
}

function updateCartBadge() {
    const n = document.getElementById('mastTasN');
    if (n) { n.innerText = cartItems.length; n.hidden = !cartItems.length; }
    document.getElementById('mastTas')?.setAttribute('aria-label', cartItems.length ? `Keranjang, ${cartItems.length} barang` : 'Keranjang');
    const badge = document.getElementById('cartBadge');
    if (!badge) return;
    badge.innerText = cartItems.length;
    badge.style.display = cartItems.length > 0 ? 'flex' : 'none';
    const btn = document.getElementById('floatingCartBtn');
    if (btn) btn.style.display = cartItems.length > 0 ? 'flex' : 'none';
}

let cartToastTimer = null;
const CART_TOAST_DEFAULT = '<i class="fas fa-check"></i> Masuk keranjang <button type="button" onclick="tutupCartToast(); openCart()">LIHAT</button>';
window.tutupCartToast = () => document.getElementById('cartToast')?.classList.remove('show');

function showCartToast(msg) {
    const toast = document.getElementById('cartToast');
    if (!toast) return;

    // Batalkan timer sebelumnya biar tidak tumpang tindih / tersangkut kebuka terus
    if (cartToastTimer) {
        clearTimeout(cartToastTimer);
        cartToastTimer = null;
    }

    toast.innerHTML = msg
        ? `<i class="fas fa-check"></i> ${msg}`
        : CART_TOAST_DEFAULT;

    toast.classList.add('show');
    cartToastTimer = setTimeout(() => {
        toast.classList.remove('show');
        cartToastTimer = null;
        // Kembalikan ke pesan default setelah hilang, supaya add-to-cart berikutnya benar
        toast.innerHTML = CART_TOAST_DEFAULT;
    }, 3500);
}

function removeCartItem(id) {
    vibrate(20);
    cartItems = cartItems.filter(i => i.id !== id);
    simpanKeranjang();
    updateCartBadge();
    renderCartPage();
}

function renderCartPage() {
    const container = document.getElementById('cartList');
    if (!container) return;

    if (cartItems.length === 0) {
        container.innerHTML = `
            <div class="cart-empty">
                <i class="fas fa-shopping-bag"></i>
                <p class="t">Keranjang kosong</p>
                <p class="s">Pilih kaosnya dulu, nanti muncul di sini.</p>
                <button type="button" onclick="showPage('katalog')">LIHAT KATALOG</button>
            </div>`;
        const chkBtn = document.getElementById('cartCheckoutBtn');
        if (chkBtn) chkBtn.style.display = 'none';
        const tArea0 = document.getElementById('cartTotalArea');
        if (tArea0) tArea0.style.display = 'none';
        return;
    }

    const total = totalKeranjang();

    container.innerHTML = cartItems.map(item => `
        <div class="cart-item">
            <img src="${gambar(item.prod.thumbnail, 300)}" alt="">
            <div class="ci">
                <p class="ci-name">${item.prod.name}</p>
                <p class="ci-var">${escA(varLabel(item.prod, item.color, item.size, item.addons))}</p>
                <p class="ci-price">${formatRupiah(hargaItem(item.prod, item.addons))}</p>
            </div>
            <button type="button" class="ci-del" onclick="removeCartItem(${item.id})" aria-label="Hapus">
                <i class="fas fa-trash-alt"></i>
            </button>
        </div>
    `).join('');

    const tEl = document.getElementById('cartTotal');
    if (tEl) tEl.innerText = formatRupiah(total);
    const tArea = document.getElementById('cartTotalArea');
    if (tArea) tArea.style.display = '';

    const chkBtn = document.getElementById('cartCheckoutBtn');
    if (chkBtn) chkBtn.style.display = 'block';
}

function goToCartCheckout() {
    vibrate(40);
    if (keranjangAdaYangHabis()) return;
    showPage('cartForm');
    isiFormCheckout('cart');
}

function validateCartForm() {
    vibrate(40);
    const n = document.getElementById('cartInName').value;
    let p = document.getElementById('cartInPhone').value;

    const alamatDetail = document.getElementById('cartInAddress').value;
    const prov = document.getElementById('cartInProvinsi').value;
    const kota = document.getElementById('cartInKota').value;
    const kec = document.getElementById('cartInKecamatan').value;
    const kel = document.getElementById('cartInKelurahan').value;
    const kodePos = document.getElementById('cartInKodePos').value;

    const a = `${alamatDetail}, ${kel}, Kec. ${kec}, ${kota}, ${prov} ${kodePos}`;

    if (formBelumLengkap('cart')) return;
    if (!(p = cekWA('cart'))) return;

    if (keranjangAdaYangHabis()) return;

    const idAreaCart = document.getElementById('cartInAreaId');
    if (!idAreaCart || !idAreaCart.value || ongkirSaatIni === 0) return ongkirBelumSiap('cart');

    const sumOngkirCart = document.getElementById('cartSumOngkir');
    if (sumOngkirCart) sumOngkirCart.innerText = formatRupiah(ongkirSaatIni);

    isiHargaRingkasan('cart');

    const sumCust = document.getElementById('cartSumCust');
    if (sumCust) sumCust.innerHTML = `<strong>${n}</strong><br>${p}<br>${a}`;

    pasangVoucher('cart');
    renderPay('cart');
    showPage('cartSummary');
}

let currentCheckoutType = '', totalSetuju = 0;

function confirmCheckout(type) {
    vibrate(30);
    const err = validasiPay(type);
    if (err) return triggerAlert(err);

    currentCheckoutType = type;
    totalSetuju = totalBayar(type);
    const m = document.getElementById('confirmModal');
    if (m) m.style.display = 'flex';
}

function closeConfirm() {
    vibrate(20);
    const m = document.getElementById('confirmModal');
    if (m) m.style.display = 'none';
}

// Invoice dikirim server. Apps Script hanya mencatat, kecuali invoice gagal: alamat emailnya diteruskan supaya dia yang mengirim.
let pesananDicatat = null;
async function catatPesanan(url, orderData) {
    let ok = false;
    if (orderData.email) try { ok = (await payApi('/invoice', { kode: orderData.kodePelunasan })).ok; } catch (e) { console.warn('invoice:', e); }
    if (url) await fetch(url, {
        method: "POST", mode: "no-cors", cache: "no-cache", keepalive: true,
        headers: { "Content-Type": "text/plain" }, body: JSON.stringify(ok ? { ...orderData, email: '', emailPembeli: orderData.email } : orderData)
    }).catch(err => console.error(err));
}

async function executeCheckout() {
    vibrate(40);
    closeConfirm();

    const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbypW_Y9MnUwXrC0kePXDn-IkSmYW23a5--sMcjzLBahNcXsq9XXsmP3MSPYYnKBd3x56g/exec';
    tampilLoadingBayar('Menyimpan pesanan…');

    let kodeBaru = null;
    try {
        const { saveOrder, kurangiStok } = await import('./firebase.js?v=20261231');

        // Total yang disimpan harus sama dengan yang tadi dilihat pembeli (masa early pre-order bisa habis tepat di sini)
        detakEarly();
        if (totalBayar(currentCheckoutType) !== totalSetuju) {
            segarkanRingkasan(currentCheckoutType);
            return triggerAlert('HARGA BARU SAJA BERUBAH. CEK TOTALNYA DULU, YA.');
        }

        if (currentCheckoutType === 'single') {
            const n = document.getElementById('inName').value;
            const p = document.getElementById('inPhone').value;
            const email = document.getElementById('inEmail')?.value?.trim() || (currentCustomer?.email || '');

            const alamatDetail = document.getElementById('inAddress').value;
            const prov = document.getElementById('inProvinsi').value;
            const kota = document.getElementById('inKota').value;
            const kec = document.getElementById('inKecamatan').value;
            const kel = document.getElementById('inKelurahan').value;
            const kodePos = document.getElementById('inKodePos').value;
            const a = `${alamatDetail}, ${kel}, Kec. ${kec}, ${kota}, ${prov} ${kodePos}`;

            const hargaProduk = hargaItem(cart.prod, cart.addons);

            const totalAkhir = Math.round(hargaProduk + ongkirSaatIni - nilaiDiskon);
            const bayar = infoBayar('single', totalAkhir);

            const orderData = {
                nama: n, wa: p, email: email, alamat: a,
                customerUid: currentCustomer?.uid || null,
                produk: cart.prod.name, warna: cart.color, size: cart.size,
                ...(cart.prod.acc ? { jenis: 'aksesoris' } : {}),
                tambahan: namaAddons(cart.prod, cart.addons),
                hargaKaos: hargaProduk,
                ongkir: ongkirSaatIni,
                voucherKode: appliedVoucher ? appliedVoucher.kode : "",
                voucherDeskripsi: appliedVoucher ? appliedVoucher.deskripsi : "",
                totalAkhir: totalAkhir,
                tipeBayar: 'Midtrans',
                dp: '', buktiURL: '',
                payMode: bayar.mode, payAmount: bayar.nominal,
                dpEligible: cart.prod.dpAllowed !== 'no',
                kodePrefix: cart.prod.kodePrefix || '',
                isPO: cart.prod.badge === 'pre',
                poIds: cart.prod.badge === 'pre' ? [cart.prod.id] : [],
                poNames: cart.prod.badge === 'pre' ? [cart.prod.name] : []
            };

            if (!(await potongStokCheckout([{ prod: cart.prod, color: cart.color, size: cart.size }], orderData, kurangiStok))) return;
            const orderId = await saveOrder(orderData);
            if (!orderId) throw new Error('saveOrder gagal');
            kodeBaru = orderData.kodePelunasan || null;

            if (appliedVoucher) removeVoucher('single');

            pesananDicatat = catatPesanan(SCRIPT_URL, orderData);

            document.getElementById('inName').value = '';
            document.getElementById('inPhone').value = '';
            document.getElementById('inAddress').value = '';
            cart = { prod: null, size: '', color: '' };
            tulisSimpanan('sessionStorage', KUNCI_FORM.single, null);
            tulisSimpanan('sessionStorage', KUNCI_PILIHAN, null);
            resetPay('single');

        } else if (currentCheckoutType === 'cart') {
            const n = document.getElementById('cartInName').value;
            const p = document.getElementById('cartInPhone').value;
            const email = document.getElementById('cartInEmail')?.value?.trim() || (currentCustomer?.email || '');

            const alamatDetail = document.getElementById('cartInAddress').value;
            const prov = document.getElementById('cartInProvinsi').value;
            const kota = document.getElementById('cartInKota').value;
            const kec = document.getElementById('cartInKecamatan').value;
            const kel = document.getElementById('cartInKelurahan').value;
            const kodePos = document.getElementById('cartInKodePos').value;
            const a = `${alamatDetail}, ${kel}, Kec. ${kec}, ${kota}, ${prov} ${kodePos}`;

            const totalProduk = totalKeranjang();

            const totalAkhir = Math.round(totalProduk + ongkirSaatIni - nilaiDiskon);
            const bayar = infoBayar('cart', totalAkhir);

            const orderData = {
                nama: n, wa: p, email: email, alamat: a,
                customerUid: currentCustomer?.uid || null,
                produk: cartItems.map(i => ({ nama: i.prod.name, warna: i.color, size: i.size, harga: hargaItem(i.prod, i.addons), tambahan: namaAddons(i.prod, i.addons), ...(i.prod.acc ? { jenis: 'aksesoris' } : {}) })),
                produkText: cartItems.map(i => i.prod.acc ? i.prod.name : `${i.prod.name} (${i.color}|${i.size}${labelAddons(i.prod, i.addons)})`).join(', '),
                hargaKaos: totalProduk,
                ongkir: ongkirSaatIni,
                voucherKode: appliedVoucher ? appliedVoucher.kode : "",
                voucherDeskripsi: appliedVoucher ? appliedVoucher.deskripsi : "",
                totalAkhir: totalAkhir,
                tipeBayar: 'Midtrans',
                dp: '', buktiURL: '',
                payMode: bayar.mode, payAmount: bayar.nominal,
                dpEligible: !cartItems.some(i => i.prod.dpAllowed === 'no'),
                kodePrefix: (cartItems.find(i => i.prod.badge === 'pre' && i.prod.kodePrefix) || cartItems.find(i => i.prod.kodePrefix) || { prod: {} }).prod.kodePrefix || '',
                isPO: cartItems.some(i => i.prod.badge === 'pre'),
                poIds: [...new Set(cartItems.filter(i => i.prod.badge === 'pre').map(i => i.prod.id))],
                poNames: [...new Set(cartItems.filter(i => i.prod.badge === 'pre').map(i => i.prod.name))]
            };

            if (!(await potongStokCheckout(cartItems, orderData, kurangiStok))) return;
            const orderId = await saveOrder(orderData);
            if (!orderId) throw new Error('saveOrder gagal');
            kodeBaru = orderData.kodePelunasan || null;

            if (appliedVoucher) removeVoucher('cart');

            pesananDicatat = catatPesanan(SCRIPT_URL, orderData);

            cartItems = [];
            simpanKeranjang();
            tulisSimpanan('sessionStorage', KUNCI_FORM.cart, null);
            updateCartBadge();
            resetPay('cart');
            document.getElementById('cartInName').value = '';
            document.getElementById('cartInPhone').value = '';
            document.getElementById('cartInAddress').value = '';
        }

        showPage('home');
        if (kodeBaru) { ftrEv('pesan'); mulaiBayar(kodeBaru, 'F'); }

    } catch (err) {
        console.error(err);
        triggerAlert("GAGAL MENYIMPAN! COBA LAGI.");
    } finally {
        if (!kodeBaru) sembunyiLoadingBayar();   // kalau lanjut bayar, loading dipegang mulaiBayar sampai popup Midtrans terbuka
    }
}


// Potong stok varian (atomik) SEBELUM order disimpan, supaya tidak oversell. false = stok tidak cukup (order dibatalkan).
async function potongStokCheckout(items, orderData, kurangiStok) {
    const dilacak = [...items.filter(i => stokTracked(i.prod)).map(i => ({ pid: i.prod.id, warna: i.color, size: i.size })),
        ...items.filter(i => sisaEarly(i.prod) !== null).map(i => ({ pid: pidStokEarly(i.prod.early), warna: '-', size: '-' }))];
    if (!dilacak.length) return true;
    try {
        orderData.stokItems = await kurangiStok(dilacak);
        return true;
    } catch (e) {
        if (e && e.code === 'STOK_HABIS') {
            const h = e.habis[0], varian = h.warna === '-' ? '' : ` ${h.warna} ${h.size}`;   // '-' = aksesoris atau stok early
            triggerAlert(h.sisa > 0 ? `STOK${varian} TINGGAL ${h.sisa}!` : `STOK${varian} BARUSAN HABIS!`);
            return false;
        }
        throw e;
    }
}

let uploadedCartBuktiURL = null;
async function previewCartBukti(input) {
    const file = input.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = e => {
        const previewImg = document.getElementById('cartPreviewImg');
        const fileChip = document.getElementById('cartFileChip');
        const fileName = document.getElementById('cartFileName');

        if (previewImg) previewImg.src = e.target.result;
        if (fileName) fileName.innerText = file.name;
        if (fileChip) {
            fileChip.style.display = 'flex';
            fileChip.style.opacity = '0.5';
        }
    };
    reader.readAsDataURL(file);

    const label = document.getElementById('cartLabelBukti');
    if (label) label.innerText = ' Mengupload...';

    const { uploadGambar } = await import('./firebase.js?v=20261231');
    uploadedCartBuktiURL = await uploadGambar(file, 'bukti');

    const fileChip = document.getElementById('cartFileChip');
    if (uploadedCartBuktiURL) {
        if (fileChip) fileChip.style.opacity = '1';
        if (label) label.innerText = ' ✓ Upload berhasil!';
    } else {
        if (fileChip) fileChip.style.display = 'none';
        if (label) label.innerText = ' ✗ Gagal upload, coba lagi';
        uploadedCartBuktiURL = null;
    }
}

let uploadedBuktiURL = null;
async function previewBukti(input) {
    const file = input.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = e => {
        const previewImg = document.getElementById('previewImg');
        const fileChip = document.getElementById('fileChip');
        const fileName = document.getElementById('fileName');

        if (previewImg) previewImg.src = e.target.result;
        if (fileName) fileName.innerText = file.name;
        if (fileChip) {
            fileChip.style.display = 'flex';
            fileChip.style.opacity = '0.5';
        }
    };
    reader.readAsDataURL(file);

    const label = document.getElementById('labelBukti');
    if (label) label.innerText = ' Mengupload...';

    const { uploadGambar } = await import('./firebase.js?v=20261231');
    uploadedBuktiURL = await uploadGambar(file, 'bukti');

    const fileChip = document.getElementById('fileChip');
    if (uploadedBuktiURL) {
        if (fileChip) fileChip.style.opacity = '1';
        if (label) label.innerText = '✓ Upload berhasil!';
    } else {
        if (fileChip) fileChip.style.display = 'none';
        if (label) label.innerText = '✗ Gagal upload, coba lagi';
        uploadedBuktiURL = null;
    }
}

function hapusBukti(inputId, chipId, imgId, labelId) {
    vibrate(20);
    const inp = document.getElementById(inputId);
    if (inp) inp.value = '';
    const chip = document.getElementById(chipId);
    if (chip) chip.style.display = 'none';
    const img = document.getElementById(imgId);
    if (img) img.src = '';
    const lbl = document.getElementById(labelId);
    if (lbl) lbl.innerText = 'Tap untuk upload foto bukti';

    if (inputId === 'inputBukti') {
        uploadedBuktiURL = null;
    } else {
        uploadedCartBuktiURL = null;
    }
}

// ── ROUTING AWAL ───────────────────────────────────────────
// Dipanggil setiap data produk/aksesoris tiba. dataLengkap = false: produk yang dicari mungkin masih di jalan,
// jadi alamatnya dibiarkan dan dicoba lagi saat data berikutnya tiba. showPage() menandai routed, jadi pembeli yang
// sudah pindah halaman sendiri tidak ditarik balik.
function handleInitialRoute(dataLengkap) {
    if (routed) return;

    const path = window.location.pathname.replace(/^\//, '').replace(/\/$/, '').toLowerCase();

    if (path === '' || SLUG_TO_PAGE[path] !== undefined) {
        const targetPage = SLUG_TO_PAGE[path] || 'home';
        routed = true;
        if (targetPage !== 'home') showPage(targetPage);
        return;
    }

    if (path === 'keranjang' || path.startsWith('keranjang/')) {
        if (keranjangTertunda.length && !dataLengkap) return;
        history.replaceState({ page: 'home' }, '', '/');
        if (!cartItems.length) return showPage('home');
        openCart();
        if (path !== 'keranjang') goToCartCheckout();   // ringkasan dimulai lagi dari alamat, karena ongkir harus dihitung ulang
        return;
    }

    const orderMatch = path.match(/^([^\/]+)$/)
        || path.match(/^([^\/]+)\/detail$/)
        || path.match(/^([^\/]+)\/form$/)
        || path.match(/^([^\/]+)\/summary$/);

    if (orderMatch) {
        const productSlug = orderMatch[1];
        const found = cariSlug(productSlug);

        if (found) {
            routed = true;
            cart = awalCart(found);
            const bawaan = pindahan.pilihan;
            if (bawaan && bawaan.pid === found.id) cart = { prod: found, color: bawaan.color, size: bawaan.size, addons: bawaan.addons };
            goDetailSilent(found);
            showPageSilent('detail');
            if (!document.referrer.includes(window.location.hostname)) {
                history.replaceState({ page: 'home' }, '', '/');
                history.pushState({ page: 'detail', product: productSlug }, '', `/${productSlug}`);
            }
            // Muat ulang di halaman alamat/ringkasan: lanjutkan dengan warna & ukuran yang tadi dipilih
            const pilihan = bacaSimpanan('sessionStorage', KUNCI_PILIHAN);
            if (/\/(form|summary)$/.test(path) && pilihan && pilihan.pid === found.id && pilihan.color && pilihan.size) {
                cart = { prod: found, color: pilihan.color, size: pilihan.size, addons: Array.isArray(pilihan.addons) ? pilihan.addons : [] };
                showPage('form');
                isiFormCheckout('single');
            }
            return;
        }
        if (!dataLengkap) return;
    }

    history.replaceState({ page: 'home' }, '', '/');
    showPage('home');
}

// Halaman seperti /katalog atau /pantau tidak butuh data produk untuk dibuka, jadi tidak menunggunya.
function bukaHalamanTetap() {
    const path = window.location.pathname.replace(/^\/|\/$/g, '').toLowerCase();
    if (path && SLUG_TO_PAGE[path] !== undefined) handleInitialRoute(false);
}
// Layar pembuka diangkat begitu halaman yang dituju siap dilihat. Dulu selalu 1 detik, jadi link produk di jaringan lambat
// sempat memperlihatkan beranda kosong lalu melompat. Batas tunggu: link produk 8 detik, halaman lain 2 detik (kartu tunggu sudah tampil).
function angkatTirai() {
    const loader = document.getElementById('loader'), mulai = Date.now();
    if (!loader) return;
    const jalur = window.location.pathname.replace(/^\/|\/$/g, '').toLowerCase();
    const produk = !!jalur && SLUG_TO_PAGE[jalur] === undefined;
    const cek = () => {
        const lama = Date.now() - mulai, siap = produk ? routed : products.length > 0;
        if ((siap && lama > 250) || lama > (produk ? 8000 : 2000)) loader.classList.add('hide');
        else setTimeout(cek, 60);
    };
    cek();
}

window.onload = async () => {
    try {
        history.replaceState({ page: 'home' }, '', window.location.pathname);
        bukaHalamanTetap();
        loadPaySettings().catch(() => { });   // info "Bisa DP" di halaman produk langsung ada, tidak menyusul
        initProvinsiDropdown();

        // Berita & diskusi Journal (gagal pun tidak boleh mengganggu toko)
        import('./journal.js?v=5').then(m => m.initJournal()).catch(err => console.warn('Journal tidak dimuat:', err));

        listenBannerText((data) => {
            const barAtas = document.getElementById('barAtas');
            const barBawah = document.getElementById('barBawah');

            if (barAtas) {
                if (data.topText && data.topText.trim() !== "") {
                    barAtas.innerText = data.topText;
                    barAtas.style.display = 'block';
                } else {
                    barAtas.style.display = 'none';
                }
            }

            if (barBawah) {
                if (data.bottomText && data.bottomText.trim() !== "") {
                    barBawah.innerText = data.bottomText;
                    barBawah.style.display = 'block';
                } else {
                    barBawah.style.display = 'none';
                }
            }
        });

        listenBanners((firestoreBanners) => {
            bannerAdmin = firestoreBanners;
            renderBannerSlider();
        });

        // Produk + aksesoris digabung ke satu daftar `products` (aksesoris = varian tunggal '-', tanpa warna/ukuran)
        let rawProduk = [], rawAks = [], aksTiba = false;
        const arahkan = () => handleInitialRoute(rawProduk.length > 0 && aksTiba);
        setTimeout(() => { aksTiba = true; arahkan(); }, 8000);   // aksesoris macet: jangan ditunggu selamanya
        const gabungProduk = () => {
            const dariProduk = rawProduk.map(p => ({
                id: p.id,
                name: p.nama,
                price: p.harga,
                early: earlyDari(p),
                kodeEarly: p.early?.kode || '',
                bannerEarly: p.early?.banner || null,
                badge: p.badge?.toLowerCase() || '',
                status: p.status || '',
                colors: p.warna ? p.warna.split('/').map(c => c.trim()) : [],
                stock: p.stok ? p.stok.split('/').map(s => s.trim()) : [],
                thumbnail: p.thumbnail || '',
                details: p.details || [],
                specs: p.specs || '',
                showcase: p.showcase || 'no',
                dpAllowed: p.dpAllowed || 'yes',
                dpMode: p.dpMode || '',
                dpValue: Number(p.dpValue) || 0,
                kodePrefix: p.kodePrefix || '',
                addons: Array.isArray(p.tambahan) ? p.tambahan.filter(a => a && a.nama).map(a => ({ nama: String(a.nama), harga: Number(a.harga) || 0 })) : [],
                poClosed: !!p.poClosed,
                desain: p.desain || '',
                kaosCoba: p.kaosCoba || {},
                order: p.order || 0
            }));
            const dariAks = rawAks.map(p => ({
                id: p.id,
                acc: true,
                name: p.nama,
                price: p.harga,
                early: earlyDari(p),
                badge: p.badge?.toLowerCase() || '',
                status: p.status || '',
                colors: ['-'],
                stock: ['-'],
                thumbnail: p.thumbnail || '',
                details: p.details || [],
                specs: p.specs || '',
                showcase: p.showcase || 'no',
                dpAllowed: p.dpAllowed || 'yes',
                dpMode: p.dpMode || '',
                dpValue: Number(p.dpValue) || 0,
                kodePrefix: p.kodePrefix || '',
                addons: [],
                poClosed: !!p.poClosed,
                order: p.order || 0
            }));
            products = [...dariProduk, ...dariAks];
            products.sort((a, b) => (b.order || 0) - (a.order || 0));
            // Segarkan salinan produk di halaman detail & keranjang, supaya perubahan dari admin
            // (mis. minimal DP produk) langsung dipakai tanpa harus muat ulang halaman.
            if (cart.prod) { const baru = products.find(x => x.id === cart.prod.id); if (baru) cart.prod = baru; }
            cartItems.forEach(i => { const baru = products.find(x => x.id === i.prod.id); if (baru) i.prod = baru; });
            pulihkanKeranjang();
            renderAllSections();
            detakEarly();
            segarkanLinkBanner();
            arahkan();
        };

        setTimeout(() => {   // data produk tidak datang juga: jangan biarkan kartu tunggu berkedip selamanya
            if (products.length) return;
            document.querySelectorAll('.products:has(.kartu-tunggu)').forEach(e => { e.innerHTML = `<div class="list-kosong"><p>Produk belum bisa dimuat. Cek koneksi internetmu.</p><button type="button" onclick="location.reload()">MUAT ULANG</button></div>`; });
        }, 15000);
        listenProduk((firestoreProducts) => { rawProduk = firestoreProducts; gabungProduk(); });
        if (typeof FBX.listenAksesoris === 'function') {
            try { FBX.listenAksesoris((firestoreAks) => { rawAks = firestoreAks; aksTiba = true; gabungProduk(); }, () => { rawAks = []; aksTiba = true; gabungProduk(); }); }
            catch (e) { aksTiba = true; console.warn('Aksesoris tidak dimuat:', e); }
        } else { aksTiba = true; console.warn('firebase.js belum memuat listenAksesoris (cache lama?)'); }

        if (typeof FBX.listenTataLetak === 'function') {
            try { FBX.listenTataLetak((d) => { tataLetak = d || {}; renderAllSections(); }); }
            catch (e) { console.warn('Tata letak tidak dimuat:', e); }
        }
        if (typeof FBX.listenTabelUkuran === 'function') {
            try { FBX.listenTabelUkuran(isiTabelUkuran); }
            catch (e) { console.warn('Tabel ukuran tidak dimuat:', e); }
        }

        listenStok((docs) => {
            stokMap = {}; stokPids = {};
            docs.forEach(d => { stokMap[d.id] = Number(d.qty) || 0; if (d.pid) stokPids[d.pid] = true; });
            renderAllSections();
            if (cart.prod && document.getElementById('detail')?.classList.contains('active')) {
                const p = products.find(x => x.id === cart.prod.id);
                if (p) { cart.prod = p; renderVarianOptions(p); }
            }
        });

        listenGaleri((firestoreGaleri) => {
            galleryImages = firestoreGaleri.map(g => g.url);
            if (document.getElementById('galeri')?.classList.contains('active')) renderGallery();   // selain itu dimuat saat halamannya dibuka
        });
    } catch (error) {
        console.error("Initialization Error:", error);
    } finally {
        angkatTirai();
    }

    pasangBukaLuar();
    lanjutkanSetelahPindah();

    window.addEventListener('popstate', (e) => {
        let page = e.state?.page || 'home';
        // Halaman produk hanya satu wadah: kalau riwayat menunjuk produk lain dari yang terakhir dibuka, isinya digambar ulang
        const slug = PRODUCT_PAGES.includes(page) && e.state?.product;
        const pLama = slug && cariSlug(slug);
        if (pLama && pLama.id !== cart.prod?.id) {
            cart = awalCart(pLama);
            renderDetailContent(pLama, cart.color);
            if (page !== 'detail') { page = 'detail'; history.replaceState({ page, product: slug }, '', `/${slug}`); }   // pilihan ukurannya sudah tidak ada
        }
        const menuBtn = document.getElementById('mast');

        const invalidProduct = PRODUCT_PAGES.includes(page) && !cart.prod;
        const invalidCart = butuhIsiKeranjang(page) && cartItems.length === 0;

        if (invalidProduct || invalidCart) {
            history.replaceState({ page: 'home' }, '', '/');
            document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
            const pHome = document.getElementById('home');
            if (pHome) pHome.classList.add('active');
            aturHeader();
            if (menuBtn) menuBtn.style.display = 'flex';
            return;
        }

        document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
        const target = document.getElementById(page);
        if (target) {
            target.classList.add('active');
            target.scrollTop = 0;
        }
        if (page === 'cartPage') renderCartPage();
        if (page === 'detail') renderVarianOptions(cart.prod);   // pilihan bisa dipulihkan sebelum data stok tiba

        if (ORDER_PAGES.includes(page)) {
            if (menuBtn) menuBtn.style.display = 'none';
        } else {
            if (menuBtn) menuBtn.style.display = 'flex';
            lastPage = page;
        }
        onPageChanged(page);
    });
};

// Tata letak dari admin (settings/tataLetak): urutan kartu per halaman. Item yang belum tercantum tampil paling atas.
// Halaman yang belum disusun ikut urutan Beranda, lalu barang yang tidak tampil di Beranda.
let tataLetak = {};
function urutLayout(items, key) {
    const ids = Array.isArray(tataLetak[key]) ? tataLetak[key] : [];
    if (!ids.length) {
        if (key === 'home') return items;
        const beranda = urutLayout(produkUmum().filter(p => p.showcase === 'yes'), 'home');
        return [...beranda.filter(p => items.includes(p)), ...items.filter(p => !beranda.includes(p))];
    }
    const pos = new Map(ids.map((id, i) => [id, i]));
    return [...items.filter(p => !pos.has(p.id)), ...items.filter(p => pos.has(p.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id))];
}
function renderAllSections() {
    renderList(urutLayout(produkUmum().filter(p => p.showcase === 'yes'), 'home'), 'list-home');
    const pre = urutLayout(produkUmum().filter(p => p.badge === 'pre'), 'preorder');
    const ready = urutLayout(produkUmum().filter(p => p.badge === 'ready'), 'katalog');
    renderList(pre, 'list-preorder', 'Belum ada pre order yang dibuka.', ['katalog', 'LIHAT KATALOG']);
    renderList([...ready, ...pre], 'list-katalog', 'Belum ada produk yang bisa dipesan saat ini.', ['arsip', 'LIHAT ARSIP']);
    renderList(urutLayout(produkUmum().filter(p => p.badge === 'sold'), 'arsip'), 'list-arsip', 'Belum ada produk di arsip.', ['katalog', 'LIHAT KATALOG']);
    injectFooters();
    if (bannerAdmin && earlyBanner() !== earlyTampil) renderBannerSlider();
}

function renderList(items, containerId, pesanKosong, [tujuan, tombol] = []) {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (!products.length) return;   // data belum tiba: kartu tunggu dari HTML tetap tampil
    container.innerHTML = '';
    if (!items.length && pesanKosong) {
        container.innerHTML = `<div class="list-kosong"><p>${pesanKosong}</p><button type="button" onclick="showPage('${tujuan}')">${tombol}</button></div>`;
        return;
    }
    items.forEach(p => {
        const isSold = produkHabis(p);
        const habisStok = isSold && p.badge !== 'sold', early = earlyJalan(p.early) && (!isSold || earlyHabis(p));
        const link = `href="/${slugProduk(p)}" onclick="return bukaProduk(event,'${p.id}')"`;
        container.innerHTML += `
            <div class="card ${isSold ? 'sold-out-display' : ''} ${p.acc ? 'card-acc' : ''}">
                ${isSold ? '<div class="card-media">' : `<a class="card-media" ${link} tabindex="-1" aria-hidden="true">`}
                    ${early ? `<div class="badge pre hitung"><span>Pre-order</span><b data-sampai="${p.early.sampai}">${sisaWaktu(p.early.sampai)}</b></div>`
                        : `<div class="badge ${habisStok ? 'sold' : p.badge}">${habisStok ? 'SOLD OUT' : ((p.status || '').trim() || ({ pre: 'PRE ORDER', ready: 'READY', sold: 'SOLD OUT' }[p.badge] || ''))}</div>`}
                    <img src="${gambar(p.thumbnail, 600)}" alt="${String(p.name).replace(/"/g, '&quot;')}" loading="lazy">
                ${isSold ? '</div>' : '</a>'}
                <div class="card-body">
                    ${early ? '<div class="nama-early">' : ''}<h3>${isSold ? p.name : `<a ${link}>${p.name}</a>`}</h3>${early ? '<span class="tanda-early">Early<br>PO</span></div>' : ''}
                    <p class="price">${isSold && !early ? 'OUT OF STOCK' : hargaKartu(p)}</p>
                    <button type="button" ${early ? 'class="tombol-early" ' : ''}onclick="bukaProduk(event,'${p.id}')" ${isSold ? 'disabled' : ''}>
                        ${isSold ? 'SOLD' : early ? 'EARLY PRE-ORDER' : 'SELECT'}
                    </button>
                </div>
            </div>`;
    });
}

// Foto dan nama kartu berupa <a href> asli (bisa dibuka di tab baru), tapi tap biasa tetap SPA
window.bukaProduk = (e, id) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return true;
    e.preventDefault();
    vibrate(40);
    goDetail(id);
    return false;
};

// Susunan galeri: tiap blok selebar halaman dan rapat, isinya foto dengan lebar dan tinggi berbeda [kolom, baris, lebar, tinggi]
const BLOK_HP = [   // 12 kolom
    [[1, 1, 12, 15]],
    [[1, 1, 7, 18], [8, 1, 5, 8], [8, 9, 5, 10]],
    [[1, 1, 12, 11]],
    [[1, 1, 5, 8], [6, 1, 7, 12], [1, 9, 5, 13], [6, 13, 7, 9]],
    [[1, 1, 8, 12], [9, 1, 4, 12]],
    [[1, 1, 5, 11], [6, 1, 7, 17], [1, 12, 5, 6]],
];
const BLOK_PC = [   // 24 kolom
    [[1, 1, 9, 14], [10, 1, 9, 8], [19, 1, 6, 8], [10, 9, 15, 6]],
    [[1, 1, 6, 11], [7, 1, 11, 11], [18, 1, 7, 11]],
    [[1, 1, 7, 9], [8, 1, 11, 16], [19, 1, 6, 6], [19, 7, 6, 10], [1, 10, 7, 7]],
    [[1, 1, 14, 11], [15, 1, 10, 11]],
    [[1, 1, 24, 12]],
];
function susunGaleri(jumlah, blok) {
    const letak = [];
    let i = 0, baris = 0;
    while (letak.length < jumlah) {
        const sisa = jumlah - letak.length, urut = blok.map((_, n) => blok[(i + n) % blok.length]);
        // pilih blok yang pas dengan sisa foto, jadi tidak pernah ada kotak kosong di akhir
        const b = urut.find(x => x.length <= sisa && (sisa - x.length !== 1 || blok === BLOK_HP) && (x.length > 1 || blok === BLOK_HP)) || urut.find(x => x.length <= sisa);
        b.forEach(([k, r, w, h]) => letak.push([`${baris + r} / ${k} / span ${h} / span ${w}`, w]));
        baris += Math.max(...b.map(x => x[1] + x[3] - 1));
        i = blok.indexOf(b) + 1;
    }
    return letak;
}

function renderGallery() {
    const container = document.getElementById('gallery-container');
    if (!container) return;
    container.innerHTML = '';
    const hp = susunGaleri(galleryImages.length, BLOK_HP), pc = susunGaleri(galleryImages.length, BLOK_PC);
    container.innerHTML = galleryImages.map((img, i) => {
        const lebar = hp[i][1] > 8 || pc[i][1] > 11 ? 1200 : 800;
        return `<img src="${gambar(img, lebar)}" style="--hp:${hp[i][0]};--pc:${pc[i][0]}" alt="Galeri Gloriam" loading="lazy" decoding="async" onclick="vibrate(20); openImage('${gambar(img, 1600)}')">`;
    }).join('');
}

function openImage(src) {
    const modal = document.getElementById('imageModal');
    const modalImg = document.getElementById('modalImg');
    if (modalImg) modalImg.src = src;
    if (modal) modal.style.display = 'flex';
    vibrate(20);
}

function closeImage() {
    const modal = document.getElementById('imageModal');
    if (modal) modal.style.display = 'none';
}

function injectFooters() {
    const footerHTML = `
        <footer class="foot">
            <div class="wrap foot-in">
                <div class="foot-brand">
                    <img src="/logo-gloriam.webp" width="900" height="305" alt="Gloriam" class="foot-logo">
                    <div class="footer-slogan">MAKE STAND WITH PRIDE</div>
                    <div class="footer-socials">
                        <a href="https://www.instagram.com/gloriam____" target="_blank" aria-label="Instagram" onclick="vibrate(30)"><i class="fab fa-instagram"></i></a>
                        <a href="https://wa.me/6285725706337" target="_blank" aria-label="WhatsApp" onclick="vibrate(30)"><i class="fab fa-whatsapp"></i></a>
                        <a href="https://shopee.co.id/gloriam__" target="_blank" aria-label="Shopee" onclick="vibrate(30)"><i class="fas fa-shopping-bag"></i></a>
                    </div>
                    <div class="footer-contact-title">KONTAK</div>
                    <div class="footer-contact-info">
                        WhatsApp: <a href="https://wa.me/6285725706337">085725706337</a><br>
                        Email: <a href="mailto:gloriammakestand@gmail.com">gloriammakestand@gmail.com</a><br>
                        Instagram: <a href="https://www.instagram.com/gloriam____" target="_blank" rel="noopener">gloriam____</a>, <a href="https://www.instagram.com/gloriam.exe" target="_blank" rel="noopener">gloriam.exe</a><br>
                        <a href="https://whatsapp.com/channel/0029Vb7jjbj8vd1GK8ZiTz0y" target="_blank" rel="noopener">Ikuti saluran WhatsApp</a>
                    </div>
                </div>
                <div class="foot-cols">
                    <nav aria-label="Store">
                        <b>STORE</b>
                        <a href="/" onclick="return navLink(event,'home')">Beranda</a>
                        <a href="/preorder" onclick="return navLink(event,'preorder')">Pre Order</a>
                        <a href="/katalog" onclick="return navLink(event,'katalog')">Katalog</a>
                        <a href="/arsip" onclick="return navLink(event,'arsip')">Arsip</a>
                        <a href="/galeri" onclick="return navLink(event,'galeri')">Galeri</a>
                        <a href="/pantau" onclick="return navLink(event,'pantau')">Cek Pesanan</a>
                        <a href="/tentang" onclick="return navLink(event,'tentang')">Tentang</a>
                    </nav>
                    <nav aria-label="Journal">
                        <b>JOURNAL</b>
                        <a href="/berita" onclick="return navLink(event,'berita')">Berita</a>
                        <a href="/diskusi" onclick="return navLink(event,'diskusi')">Diskusi</a>
                        <a href="https://jurnal.gloriam.id/">Situs Journal ↗</a>
                    </nav>
                </div>
            </div>
            <p class="copyright">© 2026 Gloriam Store. All rights reserved.</p>
            <a class="foot-powered" href="https://web.gloriam.id/" target="_blank" rel="noopener">
                <span>Powered by</span>
                <img src="/logo-ftr.webp" alt="Gloriam" width="225" height="330" loading="lazy">
                <b>Wfactory by Gloriam</b>
            </a>
        </footer>`;

    ['home', 'pre', 'kat', 'ars', 'about', 'galeri', 'berita', 'diskusi'].forEach(id => {
        const el = document.getElementById(`footer-${id}`);
        if (el) el.innerHTML = footerHTML;
    });
}

function toggleSidebar() {
    vibrate(20);
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (sidebar) sidebar.classList.toggle('open');
    if (overlay) overlay.classList.toggle('show');
}

function navTo(pageId) {
    toggleSidebar();
    showPage(pageId);
}

function showPage(id) {
    routed = true;
    if (META[id]) updateMeta(META[id].title, META[id].desc);
    const menuBtn = document.getElementById('mast');
    const mainMenus = ['home', 'preorder', 'katalog', 'arsip', 'galeri', 'tentang', 'berita', 'diskusi', 'pantau'];

    if (PRODUCT_PAGES.includes(id) && !cart.prod) {
        history.pushState({ page: 'home' }, '', '/');
        id = 'home';
    } else if (butuhIsiKeranjang(id) && cartItems.length === 0) {
        history.pushState({ page: 'home' }, '', '/');
        id = 'home';
    }

    if (mainMenus.includes(id)) {
        lastPage = id;
        const slug = PAGE_SLUGS[id] || '/';
        history.pushState({ page: id }, '', slug);
    }

    if (PRODUCT_PAGES.includes(id) && cart.prod) {
        const productSlug = slugProduk(cart.prod);
        let url = `/${productSlug}`;
        if (id === 'form') url = `/${productSlug}/form`;
        if (id === 'summary') url = `/${productSlug}/summary`;
        history.pushState({ page: id, product: productSlug }, '', url);
    }

    if (CART_PAGES.includes(id)) {
        history.pushState({ page: id }, '', CART_SLUGS[id]);
    }

    if (menuBtn) menuBtn.style.display = ORDER_PAGES.includes(id) ? 'none' : 'flex';

    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const target = document.getElementById(id);
    if (target) {
        target.classList.add('active');
        target.scrollTop = 0;
    }
    onPageChanged(id);
}

// Header mengecil begitu halaman digulir. Tiap .page punya gulirannya sendiri, jadi didengar lewat fase capture.
// Batas mengecil dan membesar dibuat berbeda supaya header tidak bolak-balik di satu titik
function aturHeader() {
    const y = document.querySelector('.page.active')?.scrollTop || 0;
    const akar = document.documentElement.classList;
    const kecil = akar.contains('mast-ringkas');
    if (!kecil && y > 40) akar.add('mast-ringkas');
    else if (kecil && y < 12) akar.remove('mast-ringkas');
}
document.addEventListener('scroll', e => { if (e.target.classList?.contains('page')) aturHeader(); }, { capture: true, passive: true });

// Tandai menu aktif (masthead + drawer) dan kabari modul Journal
function onPageChanged(id) {
    aturHeader();
    window.tutupCartToast();
    document.querySelectorAll('[data-nav]').forEach(a => {
        if (a.dataset.nav === id) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
    });
    const tab = document.querySelector('.cats [aria-current]');   // di HP bar atas bisa digeser: tab aktif dibawa ke tengah
    if (tab) tab.parentNode.scrollTo({ left: tab.offsetLeft - (tab.parentNode.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
    if (id === 'galeri') renderGallery();
    if (window.journalPageShown) window.journalPageShown(id);
}

// Link menu berupa <a href> asli (bisa dibuka di tab baru), tapi klik biasa tetap SPA
window.navLink = (e, id, fromDrawer) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)) return true;
    if (e) e.preventDefault();
    if (fromDrawer) navTo(id); else showPage(id);
    return false;
};

function navBack() {
    vibrate(30);
    if (window.history.length > 1) {
        history.back();
        return;
    }
    showPage(lastPage || 'home');
}

function renderDetailContent(p, selectedColor) {
    const elName = document.getElementById('detName');
    if (elName) elName.innerText = p.name;

    tampilHarga(p);

    const slider = document.getElementById('detImgs');
    if (slider) {
        if (p.details && p.details.length > 0) {
            slider.innerHTML = p.details.map((d, i) => `<img src="${gambar(d, 1200)}" alt=""${i ? ' loading="lazy"' : ''}>`).join('');
        } else {
            slider.innerHTML = `<img src="${gambar(p.thumbnail, 1200)}" alt="">`;
        }
        slider.scrollLeft = 0;
        hitungFoto();
    }

    // Tampilkan Product Specifications langsung di halaman (tanpa modal)
    const specEl = document.getElementById('detSpecsContent');
    if (specEl) {
        specEl.innerHTML = p.specs
            ? p.specs.replace(/\\n/g, '<br>').replace(/\n/g, '<br>')
            : "Spesifikasi belum tersedia.";
    }

    ['colorArea', 'sizeArea'].forEach(id => document.getElementById(id)?.classList.remove('kurang'));   // tanda merah milik produk sebelumnya
    renderVarianOptions(p, selectedColor);
}

// Penghitung foto (1/3) di HP, karena fotonya digeser ke samping.
function hitungFoto() {
    const s = document.getElementById('detImgs'), el = document.getElementById('detHitung');
    if (!s || !el) return;
    const f = [...s.children], tengah = s.scrollLeft + s.clientWidth / 2;
    let i = f.findIndex(x => x.offsetLeft - s.offsetLeft + x.offsetWidth > tengah);
    if (i < 0) i = f.length - 1;
    el.hidden = f.length < 2;
    el.innerText = `${i + 1}/${f.length}`;
    // jarak foto yang sedang dilihat dari tepi kiri, supaya hitungan dan tombol coba tetap di atas fotonya
    const kiri = f[i] ? f[i].offsetLeft - s.offsetLeft : 0, henti = kiri - (s.clientWidth - (f[i]?.offsetWidth || 0)) / 2;
    s.parentElement.style.setProperty('--foto-x', Math.round(kiri - Math.min(Math.max(henti, 0), s.scrollWidth - s.clientWidth)) + 'px');
}
document.getElementById('detImgs')?.addEventListener('scroll', hitungFoto, { passive: true });
window.addEventListener('resize', hitungFoto);

// Pilihan yang sudah lengkap diulang tepat di atas tombol beli, dengan harga akhirnya (tambahan ikut dihitung).
function tampilPilihan() {
    const el = document.getElementById('detPilihan'), p = cart.prod;
    if (!el) return;
    el.hidden = !p || p.acc || !cart.color || !cart.size;
    if (el.hidden) return;
    el.innerHTML = `<span>${escA([cart.color, cart.size, ...addonsItem(p, cart.addons).map(a => a.nama)].join(' · '))}</span><b>${formatRupiah(hargaItem(p, cart.addons))}</b>`;
}

// Harga dan info beli di bawahnya. Hanya menulis hal yang memang ada datanya.
function tampilHarga(p) {
    const elPrice = document.getElementById('detPrice');
    if (elPrice) elPrice.innerHTML = tulisHarga(p, cart.prod && cart.prod.id === p.id ? cart.addons : []);
    tampilPilihan();
    const habis = produkHabis(p);
    tampilEarly(p, habis);
    const beli = document.getElementById('detBeli');
    if (beli) { beli.innerText = habis ? (earlyHabis(p) ? 'EARLY HABIS' : 'SUDAH HABIS') : 'BELI SEKARANG'; beli.disabled = habis; }
    const tas = document.getElementById('detTas');
    if (tas) tas.disabled = habis;

    const wa = document.getElementById('detWa');
    if (wa) wa.href = 'https://wa.me/6285725706337?text=' + encodeURIComponent(`Halo, saya mau tanya soal ${p.name}.`);
    const dp = document.getElementById('detDp');
    if (!dp) return;
    dp.hidden = true;
    if (habis || p.dpAllowed === 'no') return;
    loadPaySettings().then(() => {
        if (!cart.prod || cart.prod.id !== p.id) return;
        const total = hargaItem(p, cart.addons), min = minDPType('single', total);
        dp.hidden = !(min < total);
        dp.innerText = `Bisa DP mulai ${formatRupiah(min)}`;
    }).catch(e => console.warn('Info DP tidak dimuat:', e));
}

// ── EARLY PRE-ORDER (payment-worker/early.js) ──
// Keterangan dan hitungan mundur di halaman produk.
const waktuWIB = ms => new Date(ms).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(' pukul', ',') + ' WIB';
function tampilEarly(p, habis) {
    const el = document.getElementById('detEarly');
    if (!el) return;
    el.hidden = (habis && !earlyHabis(p)) || !earlyJalan(p.early);
    if (el.hidden) return;
    const e = p.early, terbuka = earlyBuka === p.id;
    const isi = `
        <div class="hitung-kotak"><small>Pre-order dibuka dalam</small><div role="timer" data-kotak="${e.sampai}">${kotakWaktu(e.sampai)}</div></div>
        <dl><div><dt>Harga pre-order</dt><dd>${hargaPreorder(p, cart.prod && cart.prod.id === p.id ? cart.addons : [])}</dd></div></dl>
        <div class="early-tanya" role="button" tabindex="0" aria-expanded="${terbuka}" aria-controls="earlyIsi" onclick="bukaEarly(this)">Tentang early pre-order</div>
        <div id="earlyIsi" class="early-isi"${terbuka ? '' : ' hidden'}>
        <p><b>Make a stand, sebelum yang lain.</b></p>
        <p>Early pre-order adalah tes pasar kami sebelum rilis ini dibuka untuk umum. Kalau kamu percaya dengan desainnya, di sini tempatmu berdiri lebih dulu.</p>
        <p>Suaramu ikut membentuk rilis ini. Kritik dan saranmu bisa kami pakai untuk menyesuaikan desainnya.</p>
        <p>Kamu menunggu lebih lama, jadi harganya lebih murah. Kalau pre-order umum tidak jadi dibuka, uangmu kami refund.</p>${e.catatan ? `
        <p>${escA(e.catatan)}</p>` : ''}</div>`;
    // Hanya ditulis ulang kalau isinya berubah, supaya ketukan yang sedang berjalan tidak kehilangan tombolnya
    if (isi !== earlyIsiTadi) { earlyIsiTadi = isi; el.innerHTML = isi; }
}
// Penjelasan buka-tutup, dengan cara ketuk yang sama seperti pilihan warna dan ukuran
let earlyBuka = '', earlyIsiTadi = '';
function bukaEarly(tombol) {
    const buka = tombol.getAttribute('aria-expanded') !== 'true';
    earlyBuka = buka ? cart.prod?.id || '' : '';
    tombol.setAttribute('aria-expanded', buka);
    tombol.nextElementSibling.hidden = !buka;
    earlyIsiTadi = '';
}
window.bukaEarly = bukaEarly;
// Tiap detik, dan setiap data produk tiba. Begitu hitungan habis, harga di semua halaman kembali ke harga pre-order.
let earlyTadi = [];
const isiKotakWaktu = () => document.querySelectorAll('[data-kotak]').forEach(el => { const isi = kotakWaktu(+el.dataset.kotak); if (el.innerHTML !== isi) el.innerHTML = isi; });
function detakEarly() {
    document.querySelectorAll('[data-sampai]').forEach(el => { el.textContent = sisaWaktu(+el.dataset.sampai); });
    isiKotakWaktu();
    const kini = products.filter(p => earlyJalan(p.early)).map(p => p.id), berakhir = earlyTadi.filter(id => !kini.includes(id));
    earlyTadi = kini;
    if (!berakhir.length) return;
    renderAllSections();
    const hal = document.querySelector('.page.active')?.id, tipe = CART_PAGES.includes(hal) ? 'cart' : 'single';
    const kena = tipe === 'cart' ? cartItems.some(i => berakhir.includes(i.prod.id)) : PRODUCT_PAGES.includes(hal) && berakhir.includes(cart.prod?.id);
    if (!kena) return;
    if (hal === 'detail') renderVarianOptions(cart.prod);
    else if (hal === 'cartPage') renderCartPage();
    else if (hal === 'form' || hal === 'cartForm') isiRingkas(tipe);
    else segarkanRingkasan(tipe);
    triggerAlert('EARLY PRE-ORDER SELESAI. HARGA SEKARANG HARGA PRE-ORDER.');
}
setInterval(detakEarly, 1000);
// Harga di halaman ringkasan ditulis ulang: barang, diskon, total, dan minimal DP.
function segarkanRingkasan(tipe) {
    const m = document.getElementById('confirmModal');
    if (m) m.style.display = 'none';
    isiHargaRingkasan(tipe);
    pasangVoucher(tipe);
    renderPay(tipe);
}
function isiHargaRingkasan(tipe) {
    const total = hitungTotalProduk(tipe), tulis = (id, isi) => { const el = document.getElementById(id); if (el) el.innerHTML = isi; };
    if (tipe === 'single') tulis('sumPrice', formatRupiah(total));
    else tulis('cartSumItems', cartItems.map(item => `
        <div class="sum-item">
            <div>
                <p class="n">${item.prod.name}</p>
                <p class="v">${escA(varLabel(item.prod, item.color, item.size, item.addons))}</p>
            </div>
            <p class="pr">${formatRupiah(hargaItem(item.prod, item.addons))}</p>
        </div>
    `).join(''));
    tulis(tipe === 'single' ? 'sumTotal' : 'cartSumTotal', formatRupiah(total + ongkirSaatIni - nilaiDiskon));
}
// Pilihan yang masih kosong digulirkan ke layar.
function pilihanBelumLengkap() {
    if (cart.color && cart.size) return false;
    document.getElementById('colorArea')?.classList.toggle('kurang', !cart.color);
    document.getElementById('sizeArea')?.classList.toggle('kurang', !cart.size);
    document.getElementById(cart.color ? 'sizeArea' : 'colorArea')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    triggerAlert(cart.color ? 'PILIH UKURAN DULU!' : cart.size ? 'PILIH WARNA DULU!' : 'PILIH WARNA & UKURAN!');
    return true;
}

// Bulatan contoh warna. Nama warna ditulis bebas di admin, jadi yang tidak dikenal tampil tanpa bulatan.
const WARNA = { black: '#111', hitam: '#111', white: '#fff', putih: '#fff', red: '#d92b2b', merah: '#d92b2b', blue: '#2563c9', biru: '#2563c9', navy: '#1c2a4a', green: '#2e8b57', hijau: '#2e8b57', yellow: '#ffd21f', kuning: '#ffd21f', grey: '#8d8d8d', gray: '#8d8d8d', abu: '#8d8d8d', cream: '#f3e9d2', krem: '#f3e9d2', brown: '#6b4423', cokelat: '#6b4423', maroon: '#6d1a2a', pink: '#f39ac0' };
function contohWarna(nama) {
    const w = String(nama).toLowerCase().split(/[\s-]+/).map(k => WARNA[k]).filter(Boolean);
    if (!w.length) return '';
    return `<i class="contoh-warna" style="background:${w[1] ? `linear-gradient(135deg,${w[0]} 50%,${w[1]} 50%)` : w[0]}"></i>`;
}
document.addEventListener('keydown', e => {   // pilihan berupa div: Enter dan spasi bekerja seperti tombol
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.option-box > [tabindex], .early-tanya')) { e.preventDefault(); e.target.click(); }
});

/* ---- Coba di badanmu (folder coba-foto) ----
   Pembeli memberi satu foto, AI memakaikan kaos dan warna pilihannya. Foto kaosnya dari PNG kaos di admin (kaosCoba), atau dicari sendiri dari foto detail produk, dan desainnya ditempel dari gambar desain di admin, jadi kaos baru langsung bisa dicoba. */
const SERVER_COBA = 'https://fvck-coba-foto.gooletok.workers.dev';
const bisaDicoba = p => !p.acc && !produkHabis(p) && p.colors.length > 0 && [...p.details, p.thumbnail].some(u => /^https:\/\/res\.cloudinary\.com\//.test(u));
async function cobaBadan() {
    const p = cart.prod;
    if (!p || !bisaDicoba(p)) return;
    vibrate(20); ftrEv('coba', p.name);
    if (!cart.color) selOpt('color', p.colors.find(c => warnaTersedia(p, c)) || p.colors[0], document.querySelector('#colorArea .option-box > :not(.disabled)'));
    try {
        const { bukaCobaFoto } = await import('./coba-foto/coba-foto.js?v=15');
        await bukaCobaFoto({
            server: SERVER_COBA, teksBeli: 'Beli sekarang',
            keadaan: () => ({
                nama: p.name, harga: formatRupiah(hargaItem(p, cart.addons)), foto: gambar(p.thumbnail, 600), fotoProduk: p.details.length ? p.details : [p.thumbnail], desain: p.desain, kaosCoba: p.kaosCoba,
                warna: p.colors.map(c => ({ nama: c, aktif: cart.color === c, ada: warnaTersedia(p, c), contoh: contohWarna(c) })),
                ukuran: STOK_SIZES.map(s => ({ nama: s, aktif: cart.size === s, ada: sizeTersedia(p, cart.color, s) })).filter(s => s.ada)
            }),
            pilih: (jenis, nilai) => {
                const tipe = jenis === 'warna' ? 'color' : 'size', el = [...document.querySelectorAll(`#${tipe}Area .option-box:not(.addon-box) > div`)].find(d => d.innerText.trim() === nilai);
                if (el) selOpt(tipe, nilai, el);
            },
            beli: validateDetail,
            catat: x => ftrEv(x === 'jadi' ? 'coba_jadi' : 'coba_gagal', x)
        });
    } catch (e) { console.warn('coba:', e); triggerAlert('BELUM BISA DIBUKA. PERIKSA INTERNETMU.'); }
}
window.cobaBadan = cobaBadan;
// Tombolnya menempel di foto produk. Dibuat sekali, lalu hanya muncul untuk produk yang bisa dicoba.
function tampilTombolCoba(p) {
    const foto = document.querySelector('#detail .det-foto');
    if (!foto) return;
    let b = foto.querySelector('.btn-coba');
    if (!b) {
        foto.insertAdjacentHTML('beforeend', `<button type="button" class="btn-coba" onclick="cobaBadan()"><i class="fas fa-camera" aria-hidden="true"></i>Coba di badanmu</button>`);
        b = foto.lastElementChild;
    }
    b.hidden = !bisaDicoba(p);
}

// Pilihan warna & ukuran (+ info stok). Dipanggil saat buka detail, saat pilih opsi, dan saat stok berubah realtime.
function renderVarianOptions(p, selectedColor) {
    tampilTombolCoba(p);
    if (p.acc) {   // aksesoris: tanpa pilihan warna/ukuran, hanya info stok
        const ca = document.getElementById('colorArea'); if (ca) ca.innerHTML = '';
        const sa = document.getElementById('sizeArea'); if (sa) sa.innerHTML = `<div class="stok-info" id="stokInfo"></div>`;
        updateStokInfo(p, '-');
        tampilHarga(p);
        return;
    }
    const col = selectedColor !== undefined ? selectedColor : cart.color;
    if (cart.prod && cart.prod.id === p.id) {
        // ukuran yang terpilih tapi sudah habis (mis. barusan dibeli orang lain) -> batalkan pilihan
        if (cart.size && !sizeTersedia(p, col, cart.size)) cart.size = '';
        if (col && !warnaTersedia(p, col)) { cart.color = ''; }
    }
    const warnaAktif = (cart.prod && cart.prod.id === p.id) ? cart.color : col;
    if (warnaAktif) document.getElementById('colorArea')?.classList.remove('kurang');
    if (cart.size) document.getElementById('sizeArea')?.classList.remove('kurang');
    const pil = (aktif, ok) => `role="button" aria-pressed="${!!(aktif && ok)}" ${ok ? 'tabindex="0"' : 'aria-disabled="true"'}`;

    let cHTML = `<div class="section-label"><span>PILIH WARNA</span></div><div class="option-box">`;
    p.colors.forEach(c => {
        const ok = warnaTersedia(p, c);
        cHTML += `<div class="${warnaAktif === c ? 'active' : ''} ${ok ? '' : 'disabled'}" ${pil(warnaAktif === c, ok)} onclick="${ok ? `selOpt('color','${c}',this)` : ''}">${contohWarna(c)}${c}</div>`;
    });
    const colArea = document.getElementById('colorArea');
    if (colArea) colArea.innerHTML = cHTML + `</div>`;

    let sHTML = `<div class="section-label"><span>PILIH UKURAN</span><button type="button" class="link-btn det-guide" onclick="openSize()">Tabel ukuran</button></div><div class="option-box">`;
    STOK_SIZES.forEach(sz => {
        const ok = sizeTersedia(p, warnaAktif, sz);
        sHTML += `<div class="${cart.size === sz && ok ? 'active' : ''} ${ok ? '' : 'disabled'}" ${pil(cart.size === sz, ok)} onclick="${ok ? `selOpt('size','${sz}',this)` : ''}">${sz}</div>`;
    });
    sHTML += `</div><div class="stok-info" id="stokInfo"></div>`;
    if ((p.addons || []).length) {
        const dipilih = (cart.prod && cart.prod.id === p.id) ? (cart.addons || []) : [];
        sHTML += `<div class="section-label" style="margin-top:22px">TAMBAHAN (OPSIONAL)</div><div class="option-box addon-box">` +
            p.addons.map((a, i) => `<div class="${dipilih.includes(a.nama) ? 'active' : ''}" role="checkbox" aria-checked="${dipilih.includes(a.nama)}" tabindex="0" onclick="toggleAddon(${i})"><span>${escA(a.nama)}</span><b>+${formatRupiah(a.harga)}</b></div>`).join('') + `</div>`;
    }
    const szArea = document.getElementById('sizeArea');
    if (szArea) szArea.innerHTML = sHTML;
    updateStokInfo(p, warnaAktif);
    // harga di atas ikut tambahan yang dipilih
    tampilHarga(p);
}

function toggleAddon(i) {
    const p = cart.prod;
    const a = p && (p.addons || [])[i];
    if (!a) return;
    vibrate(20);
    cart.addons = cart.addons || [];
    const k = cart.addons.indexOf(a.nama);
    if (k >= 0) cart.addons.splice(k, 1); else cart.addons.push(a.nama);
    renderVarianOptions(p);
}
window.toggleAddon = toggleAddon;

// Seperti Shopee: tanpa pilihan -> total stok; pilih warna -> stok warna itu; pilih warna+ukuran -> stok varian itu
function updateStokInfo(p, warnaAktif) {
    const el = document.getElementById('stokInfo');
    if (!el) return;
    const early = sisaEarly(p);
    if (early !== null) { el.className = 'stok-info tipis'; el.innerText = early ? `Sisa ${early} pcs` : 'Early habis'; return; }
    if (!stokTracked(p)) { el.innerHTML = ''; return; }
    const sz = (cart.prod && cart.prod.id === p.id) ? cart.size : '';
    const q = (warnaAktif && sz) ? stokQty(p, warnaAktif, sz) : stokTotal(p, warnaAktif || '');
    const label = (warnaAktif && sz) ? 'Stok' : (warnaAktif ? `Stok ${warnaAktif}` : 'Total stok');
    el.className = 'stok-info' + (q <= 0 ? ' habis' : q <= 5 ? ' tipis' : '');
    el.innerText = q <= 0 ? `${label}: habis` : `${label}: ${q}${q <= 5 ? ' · tinggal sedikit!' : ''}`;
}

function goDetail(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;

    if (document.getElementById('sidebar')?.classList.contains('open')) {
        toggleSidebar();
    }

    cart = awalCart(p);
    renderDetailContent(p, cart.color);
    showPage('detail');
}

function goDetailSilent(p) {
    renderDetailContent(p, p.acc ? '-' : (p.colors.length === 1 ? p.colors[0] : ''));
}

function selOpt(type, val, el) {
    vibrate(20);
    cart[type] = val;
    ftrEv(type === 'size' ? 'ukuran' : 'warna', val);
    if (cart.prod && stokTracked(cart.prod)) { renderVarianOptions(cart.prod); return; }
    el.parentElement.querySelectorAll('div').forEach(d => { d.classList.remove('active'); d.setAttribute('aria-pressed', 'false'); });
    el.classList.add('active');
    el.setAttribute('aria-pressed', 'true');
    document.getElementById(type === 'size' ? 'sizeArea' : 'colorArea')?.classList.remove('kurang');
    tampilPilihan();
}

/* ===== TARIK UNTUK MEMUAT ULANG (gesturnya di tarik.js) =====
   Produk, stok, banner, dan galeri sudah langsung dari server; di sini sambungannya disegarkan supaya data yang tertinggal
   langsung masuk, lalu berita/diskusi/pesanan di halaman itu dimuat lagi. Kalau tema atau versi web berganti, halaman dimuat penuh.
   Hasil 'pindah' = halaman sedang dimuat ulang penuh. */
async function versiWebBerganti() {
    const html = await (await fetch(location.pathname, { cache: 'no-cache' })).text();
    const dimuat = [...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(e => new URL(e.src || e.href, location.href)).filter(u => u.origin === location.origin);
    const tema = (html.match(/, V = '(\w+)'/) || [])[1];   // berkas di /tema/ memakai satu versi bersama
    return dimuat.some(u => {
        if (u.pathname.startsWith('/tema/')) return !!tema && tema !== u.searchParams.get('v');
        const baru = html.match(new RegExp('"' + u.pathname.replace(/[.]/g, '\\.') + '\\?v=([\\w.-]+)"'));
        return baru && baru[1] !== u.searchParams.get('v');
    });
}
async function temaBerganti(fs) {
    const snap = await fs.getDocFromServer(fs.doc(FBX.db, 'settings', 'tema'));   // sekaligus memastikan server benar-benar menjawab
    let contoh = null;
    try { contoh = sessionStorage.getItem('temaContoh'); } catch (e) { }
    if (contoh) return false;
    const aktif = snap.exists() && snap.data().aktif, tema = ['default', 'ceria', 'warna', 'angin', 'lapang'].includes(aktif) ? aktif : 'default';
    if (tema === document.documentElement.dataset.tema) return false;
    try { localStorage.setItem('tema', tema); return localStorage.getItem('tema') === tema; } catch (e) { return false; }
}
window.segarkanToko = async (id) => {
    const kerja = async () => {
        if (navigator.onLine === false) throw new Error('offline');
        if (!products.length) return true;   // produk belum pernah berhasil dimuat
        const fs = await import('https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js');
        try { await fs.disableNetwork(FBX.db); } finally { await fs.enableNetwork(FBX.db); }
        const [tema, versi] = await Promise.all([temaBerganti(fs), versiWebBerganti().catch(() => false)]);
        if (tema || versi) return true;
        loadPaySettings().catch(() => { });
        if (window.journalMuatUlang) await window.journalMuatUlang(id);
        if (id === 'pantau' && document.getElementById('pantauInput').value.trim() && document.getElementById('pantauResult').innerHTML.trim()) await cekPantau();
        return false;
    };
    try {
        const penuh = await Promise.race([kerja(), new Promise((_, gagal) => setTimeout(() => gagal(new Error('terlalu lama')), 9000))]);
        if (penuh) { location.reload(); return 'pindah'; }
    } catch (e) {
        console.warn('Muat ulang gagal:', e);
        triggerAlert('Belum bisa memuat ulang. Cek koneksi internetmu.');
    }
};

function triggerAlert(msg) {
    vibrate([50, 50, 50]);
    const toast = document.getElementById('toast');
    if (toast) {
        toast.innerText = msg;
        toast.classList.add('show', 'shake');
        setTimeout(() => toast.classList.remove('shake'), 400);
        setTimeout(() => toast.classList.remove('show'), 2500);
    }
}

function validateDetail() {
    if (produkHabis(cart.prod)) return triggerAlert("PRODUK INI SUDAH HABIS!");
    if (pilihanBelumLengkap()) return;
    if (stokTracked(cart.prod) && stokQty(cart.prod, cart.color, cart.size) <= 0) return triggerAlert("STOK VARIAN INI HABIS!");
    vibrate(40);
    tulisSimpanan('sessionStorage', KUNCI_PILIHAN, { pid: cart.prod.id, color: cart.color, size: cart.size, addons: cart.addons || [] });
    showPage('form');
    isiFormCheckout('single');
}

function validateForm() {
    vibrate(40);
    const n = document.getElementById('inName').value;
    let p = document.getElementById('inPhone').value;

    const alamatDetail = document.getElementById('inAddress').value;
    const prov = document.getElementById('inProvinsi').value;
    const kota = document.getElementById('inKota').value;
    const kec = document.getElementById('inKecamatan').value;
    const kel = document.getElementById('inKelurahan').value;
    const kodePos = document.getElementById('inKodePos').value;

    const a = `${alamatDetail}, ${kel}, Kec. ${kec}, ${kota}, ${prov} ${kodePos}`;

    if (formBelumLengkap('single')) return;
    if (!(p = cekWA('single'))) return;

    const sumP = document.getElementById('sumProd');
    if (sumP) sumP.innerText = cart.prod.name;

    const sumF = document.getElementById('sumFoto');
    if (sumF) { sumF.src = gambar(cart.prod.thumbnail, 300); sumF.hidden = false; }

    const sumV = document.getElementById('sumVar');
    if (sumV) sumV.innerText = varLabel(cart.prod, cart.color, cart.size, cart.addons);

    const idArea = document.getElementById('inAreaId');
    if (!idArea || !idArea.value || ongkirSaatIni === 0) return ongkirBelumSiap('single');

    const sumOng = document.getElementById('sumOngkir');
    if (sumOng) sumOng.innerText = formatRupiah(ongkirSaatIni);

    isiHargaRingkasan('single');

    const sumC = document.getElementById('sumCust');
    if (sumC) sumC.innerHTML = `<strong>${n}</strong><br>${p}<br>${a}`;

    pasangVoucher('single');
    renderPay('single');
    showPage('summary');
}

function openSize() {
    const m = document.getElementById('sizeModal'); if (m) m.style.display = 'flex';
    tabUkuran('tabel');
    tandaiUkuran();
}
// Dua tab di Panduan Ukuran: tabelnya, dan "Cari ukuran" dari tinggi dan berat (ukuran.js, dimuat saat pertama dibuka)
async function tabUkuran(tab) {
    document.querySelectorAll('#sizeModal [data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    document.querySelectorAll('#sizeModal [data-panel]').forEach(d => d.classList.toggle('buka', d.dataset.panel === tab));
    const p = cart.prod;
    if (tab !== 'cari' || !p) return;
    vibrate(20);
    try {
        const { cariUkuran } = await import('./ukuran.js?v=2');
        await cariUkuran(document.querySelector('#sizeModal [data-panel="cari"]'), {
            badan: bacaSimpanan('localStorage', KUNCI_BADAN), simpan: badan => tulisSimpanan('localStorage', KUNCI_BADAN, badan),
            tabel: bacaTabelUkuran, warna: () => cart.color, ada: u => sizeTersedia(p, cart.color, u),
            pakai: u => {
                closeSize();
                const el = [...document.querySelectorAll('#sizeArea .option-box:not(.addon-box) > div')].find(d => d.innerText.trim() === u);
                if (el) selOpt('size', u, el);
            },
            tanya: () => window.open('https://wa.me/6285725706337?text=' + encodeURIComponent(`Halo, saya mau tanya ukuran ${p.name}.`), '_blank', 'noopener')
        });
    } catch (e) { console.warn('cari ukuran:', e); tabUkuran('tabel'); triggerAlert('BELUM BISA DIBUKA. PERIKSA INTERNETMU.'); }
}
window.tabUkuran = tabUkuran;
/* ---- Cari ukuran (ukuran.js) ----
   Saran ukuran dihitung dari tabel ukuran yang tampil di halaman, dan tabel itu mengikuti admin (Toko > Tabel Ukuran).
   Jadi kalau angka S di admin dibesarkan jadi seukuran L, orang yang tadinya disarankan L sekarang disarankan S. */
const KUNCI_BADAN = 'ftr_badan';   // { t: tinggi cm, b: berat kg, longgar }, hanya di HP pembeli, tidak pernah dikirim
const samakanUkuran = u => String(u).trim().toUpperCase().replace(/^([2-9])XL$/, (_, n) => 'X'.repeat(n) + 'L');   // admin boleh menulis 2XL
function bacaTabelUkuran() {
    const cm = td => parseFloat(String(td?.textContent).replace(',', '.'));
    const baris = [...document.querySelectorAll('#sizeModal .tabel-ukuran tbody tr')].map(tr => ({ u: samakanUkuran(tr.dataset.ukuran), l: cm(tr.cells[1]), p: cm(tr.cells[2]) }));
    return STOK_SIZES.map(s => baris.find(b => b.u === s)).filter(b => b && b.l > 0 && b.p > 0);
}
function tandaiUkuran() { document.querySelectorAll('.tabel-ukuran tr').forEach(t => t.classList.toggle('dipilih', !!cart.size && t.dataset.ukuran === cart.size)); }
// Angka dari admin menggantikan baris bawaan yang tertulis di HTML
function isiTabelUkuran(baris) {
    const cm = n => String(n).replace('.', ',');
    document.querySelectorAll('.tabel-ukuran tbody').forEach(tb => tb.replaceChildren(...baris.map(b => {
        const tr = document.createElement('tr'), th = document.createElement('th');
        tr.dataset.ukuran = b.u; th.scope = 'row'; th.textContent = b.u; tr.append(th);
        [b.l, b.p].forEach(n => { const td = document.createElement('td'); td.textContent = cm(n); tr.append(td); });
        return tr;
    })));
    tandaiUkuran();
    document.dispatchEvent(new Event('tabel-ukuran'));   // "Cari ukuran" yang sedang terbuka ikut menghitung ulang
}
function closeSize() { const m = document.getElementById('sizeModal'); if (m) m.style.display = 'none'; }

function showPageSilent(id) {
    const menuBtn = document.getElementById('mast');
    if (ORDER_PAGES.includes(id) && menuBtn) menuBtn.style.display = 'none';
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const target = document.getElementById(id);
    if (target) target.classList.add('active');
    onPageChanged(id);
}

function vibrate(ms) { if (navigator.vibrate) navigator.vibrate(ms); }

// ── ISI OTOMATIS ALAMAT DARI PROFIL (dropdown bertingkat) ──
async function cascadeSelectAddress(mode, data) {
    if (!data || !data.provinsi) return;
    const p = addrPrefix(mode);
    const provSel = document.getElementById(p + 'Provinsi');
    if (!provSel) return;

    // tunggu daftar provinsi selesai dimuat (maks ~3 detik)
    for (let i = 0; i < 20 && provSel.options.length <= 1; i++) {
        await new Promise(r => setTimeout(r, 150));
    }
    if (provSel.options.length <= 1) return;

    provSel.value = data.provinsi;
    if (provSel.value !== data.provinsi) return;
    await onProvinsiChange(mode);

    const kotaSel = document.getElementById(p + 'Kota');
    if (kotaSel && data.kota) {
        kotaSel.value = data.kota;
        if (kotaSel.value === data.kota) await onKotaChange(mode);
    }

    const kecSel = document.getElementById(p + 'Kecamatan');
    if (kecSel && data.kecamatan) {
        kecSel.value = data.kecamatan;
        if (kecSel.value === data.kecamatan) await onKecamatanChange(mode);
    }

    const kelSel = document.getElementById(p + 'Kelurahan');
    if (kelSel && data.kelurahan) {
        kelSel.value = data.kelurahan;
        if (kelSel.value === data.kelurahan) await onKelurahanChange(mode);
    }
}

async function autofillCheckoutFromProfile(mode) {
    if (!currentCustomer) return;
    const p = addrPrefix(mode);

    try {
        const profile = await getCustomerProfile(currentCustomer.uid);
        if (!profile) return;

        const nameEl = document.getElementById(p + 'Name');
        const phoneEl = document.getElementById(p + 'Phone');
        const addrEl = document.getElementById(p + 'Address');

        if (nameEl && !nameEl.value && profile.nama) nameEl.value = profile.nama;
        if (phoneEl && !phoneEl.value && profile.noHp) phoneEl.value = profile.noHp;
        if (addrEl && !addrEl.value && profile.alamat) addrEl.value = profile.alamat;

        const provSel = document.getElementById(p + 'Provinsi');
        if (provSel && !provSel.value) {
            await cascadeSelectAddress(mode, profile);
        }
    } catch (e) {
        console.error('Gagal autofill dari profil:', e);
    }
}

// ══════════════════════════════════════════════════════════════
// SISTEM DROPDOWN WILAYAH
// ══════════════════════════════════════════════════════════════
const WILAYAH_API = "https://www.emsifa.com/api-wilayah-indonesia/v2";
const WILAYAH_ACRONYMS = ['DKI', 'DIY', 'NAD', 'NTB', 'NTT'];

function titleCaseWilayah(str) {
    if (!str) return str;
    return str
        .toLowerCase()
        .split(' ')
        .map(word => {
            const upper = word.toUpperCase();
            if (WILAYAH_ACRONYMS.includes(upper)) return upper;
            return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(' ');
}

const _wilCache = {};
async function fetchWilayah(path) {
    if (_wilCache[path]) return _wilCache[path];
    try { const s = sessionStorage.getItem('wil:' + path); if (s) return (_wilCache[path] = JSON.parse(s)); } catch (e) {}
    const data = await ambilWilayah(path);
    _wilCache[path] = data;
    try { sessionStorage.setItem('wil:' + path, JSON.stringify(data)); } catch (e) {}
    return data;
}

// Daftar kota dan kecamatan ikut dimuat dari toko sendiri (wilayah.json, dibuat oleh tools/wilayah.mjs) begitu form dibuka.
// API tetap dipakai untuk kelurahan, dan sebagai cadangan bila berkas itu belum selesai atau gagal dimuat.
let _wilLokal = null, _wilJalan = null;
function muatWilayahLokal() {
    if (!_wilJalan) _wilJalan = fetch('/wilayah.json?v=1').then(r => r.ok ? r.json() : null).then(d => (_wilLokal = d)).catch(() => { _wilJalan = null; return null; });
    return _wilJalan;
}
function cariWilayahLokal(path) {
    const m = /^\/(regencies|districts)\/([\d.]+)\.json$/.exec(path);
    const isi = m && _wilLokal && _wilLokal[m[1]] && _wilLokal[m[1]][m[2]];
    return isi && isi.length ? isi.map(([id, name]) => ({ id, name })) : null;
}
function ambilWilayah(path) {
    const ada = cariWilayahLokal(path);
    if (ada) return Promise.resolve(ada);
    const api = _fetchWilayahRaw(path);
    if (!_wilJalan) return api;
    return new Promise((ok, gagal) => {   // mana yang lebih dulu selesai
        api.then(ok, gagal);
        _wilJalan.then(() => { const d = cariWilayahLokal(path); if (d) ok(d); });
    });
}

async function _fetchWilayahRaw(path) {
    try {
        const res = await fetch(`${WILAYAH_API}${path}`);
        if (!res.ok) throw new Error('Response tidak ok');
        const json = await res.json();
        return json.data || json;
    } catch (e) {
        await new Promise(r => setTimeout(r, 800));
        const res2 = await fetch(`${WILAYAH_API}${path}`);
        if (!res2.ok) throw new Error('Gagal setelah retry');
        const json2 = await res2.json();
        return json2.data || json2;
    }
}

async function initProvinsiDropdown() {
    const p1 = document.getElementById('inProvinsi');
    const p2 = document.getElementById('cartInProvinsi');
    const p3 = document.getElementById('profProvinsi');
    try {
        const data = await fetchWilayah('/provinces.json');
        const opts = (data || []).map(p => `<option value="${titleCaseWilayah(p.name)}" data-code="${p.id}">${titleCaseWilayah(p.name)}</option>`).join('');
        const html = `<option value="">Pilih provinsi...</option>${opts}`;
        if (p1) p1.innerHTML = html;
        if (p2) p2.innerHTML = html;
        if (p3) p3.innerHTML = html;
    } catch (e) {
        console.error('Gagal memuat provinsi:', e);
        const errHtml = '<option value="">Gagal memuat, cek koneksi</option>';
        if (p1) p1.innerHTML = errHtml;
        if (p2) p2.innerHTML = errHtml;
        if (p3) p3.innerHTML = errHtml;
        if (document.querySelector('#form.active, #cartForm.active')) triggerAlert("GAGAL MUAT PROVINSI, COBA LAGI!");   // di halaman lain pengunjung belum butuh alamat
    }
}

// mode: 'single' | 'cart' | 'profile' (boolean true/false tetap didukung utk kompatibilitas)
function normalizeMode(m) {
    if (m === true) return 'cart';
    if (m === false) return 'single';
    return m;
}
function addrPrefix(mode) {
    if (mode === 'cart') return 'cartIn';
    if (mode === 'profile') return 'prof';
    return 'in';
}

// Tulisan ongkir di form. siap = tarif sudah ada, sekaligus tampil total yang harus dibayar.
const PETUNJUK_ONGKIR = 'Ongkir J&T muncul setelah kelurahan dipilih.';
function tulisOngkir(mode, teks, siap) {
    const el = document.getElementById(mode === 'cart' ? 'cartTampilOngkir' : 'tampilOngkir');
    if (!el) return;
    el.classList.toggle('siap', !!siap);
    if (!siap) { el.innerText = teks; return; }
    el.innerHTML = `<span>Ongkir J&amp;T</span><b>${formatRupiah(ongkirSaatIni)}</b><span>Total</span><b>${formatRupiah(hitungTotalProduk(mode) + ongkirSaatIni)}</b>`;
}

// Ongkir gagal: beri jalan keluar (coba lagi / tanya WA), jangan biarkan pembeli mentok.
function tampilOngkirGagal(mode, pesan, bisaUlang = true) {
    const el = document.getElementById(mode === 'cart' ? 'cartTampilOngkir' : 'tampilOngkir');
    const barang = (mode === 'cart' ? cartItems : [cart]).filter(i => i.prod).map(i => i.prod.name + (i.prod.acc ? '' : ` ukuran ${i.size}`)).join(', ');
    const wa = 'https://wa.me/6285725706337?text=' + encodeURIComponent(`Halo, saya mau tanya ongkir untuk ${barang}.`);
    ongkirSaatIni = 0;
    el.classList.remove('siap');
    el.innerHTML = `
        <div class="ongkir-gagal">
            <p>${escA(pesan)}</p>
            ${bisaUlang ? `<button type="button" onclick="vibrate(20); onKelurahanChange('${mode}')">COBA LAGI</button>` : ''}
            <a href="${escA(wa)}" target="_blank" rel="noopener">Tanya ongkir via WhatsApp</a>
        </div>`;
}
function ongkirBelumSiap(mode) {
    const el = document.getElementById(mode === 'cart' ? 'cartTampilOngkir' : 'tampilOngkir');
    if (!el.querySelector('.ongkir-gagal')) return triggerAlert("TUNGGU ONGKIR MUNCUL DULU!");
    el.scrollIntoView({ block: 'center' });
    triggerAlert(el.querySelector('button') ? "ONGKIR GAGAL DIMUAT, TAP COBA LAGI!" : "ONGKIR SEDANG GANGGUAN, TANYA LEWAT WHATSAPP!");
}

function resetOngkirArea(modeInput) {
    const mode = normalizeMode(modeInput);
    const p = addrPrefix(mode);
    const areaId = document.getElementById(p + 'AreaId');
    const kodePos = document.getElementById(p + 'KodePos');
    if (areaId) areaId.value = '';
    if (kodePos) kodePos.value = '';
    if (mode !== 'profile') {
        tulisOngkir(mode, PETUNJUK_ONGKIR);
        ongkirSaatIni = 0;
        window._areaToken = (window._areaToken || 0) + 1;   // batalkan pencarian ongkir untuk alamat lama
        removeVoucher(mode === 'cart' ? 'cart' : 'single');
    }
}

function kunciKelurahan(p) {
    const el = document.getElementById(p + 'Kelurahan');
    if (!el) return;
    el.innerHTML = '<option value="">Pilih kecamatan dulu</option>';
    el.disabled = true;
}

async function onProvinsiChange(modeInput) {
    muatWilayahLokal();
    const mode = normalizeMode(modeInput);
    const p = addrPrefix(mode);

    const provSel = document.getElementById(p + 'Provinsi');
    const kotaSel = document.getElementById(p + 'Kota');
    const kecSel = document.getElementById(p + 'Kecamatan');

    kecSel.innerHTML = '<option value="">Pilih kota dulu</option>';
    kecSel.disabled = true;
    kunciKelurahan(p);
    resetOngkirArea(mode);

    const code = provSel.options[provSel.selectedIndex]?.dataset.code;
    if (!code) {
        kotaSel.innerHTML = '<option value="">Pilih provinsi dulu</option>';
        kotaSel.disabled = true;
        return;
    }

    kotaSel.innerHTML = '<option value="">Memuat...</option>';
    kotaSel.disabled = true;

    try {
        const data = await fetchWilayah(`/regencies/${code}.json`);
        kotaSel.innerHTML = '<option value="">Pilih kota/kab...</option>' +
            (data || []).map(k => `<option value="${titleCaseWilayah(k.name)}" data-code="${k.id}">${titleCaseWilayah(k.name)}</option>`).join('');
        kotaSel.disabled = false;
    } catch (e) {
        kotaSel.innerHTML = '<option value="">Gagal memuat, coba lagi</option>';
    }
}

async function onKotaChange(modeInput) {
    const mode = normalizeMode(modeInput);
    const p = addrPrefix(mode);

    const kotaSel = document.getElementById(p + 'Kota');
    const kecSel = document.getElementById(p + 'Kecamatan');

    kunciKelurahan(p);   // kelurahan dari kota lama tidak berlaku lagi
    resetOngkirArea(mode);

    const code = kotaSel.options[kotaSel.selectedIndex]?.dataset.code;
    if (!code) {
        kecSel.innerHTML = '<option value="">Pilih kota dulu</option>';
        kecSel.disabled = true;
        return;
    }

    kecSel.innerHTML = '<option value="">Memuat...</option>';
    kecSel.disabled = true;

    try {
        const data = await fetchWilayah(`/districts/${code}.json`);
        kecSel.innerHTML = '<option value="">Pilih kecamatan...</option>' +
            (data || []).map(d => `<option value="${titleCaseWilayah(d.name)}" data-code="${d.id}">${titleCaseWilayah(d.name)}</option>`).join('');
        kecSel.disabled = false;
    } catch (e) {
        kecSel.innerHTML = '<option value="">Gagal memuat, coba lagi</option>';
    }

    const kelSel = document.getElementById(p + 'Kelurahan');
    if (kelSel) {
        kelSel.innerHTML = '<option value="">Pilih kecamatan dulu</option>';
        kelSel.disabled = true;
    }
}

async function onKecamatanChange(modeInput) {
    const mode = normalizeMode(modeInput);
    const p = addrPrefix(mode);

    const kecSel = document.getElementById(p + 'Kecamatan');
    const kelSel = document.getElementById(p + 'Kelurahan');
    const kodePos = document.getElementById(p + 'KodePos');

    resetOngkirArea(mode);
    if (kodePos) kodePos.value = '';

    const code = kecSel.options[kecSel.selectedIndex]?.dataset.code;
    if (!code) {
        kelSel.innerHTML = '<option value="">Pilih kecamatan dulu</option>';
        kelSel.disabled = true;
        return;
    }

    kelSel.innerHTML = '<option value="">Memuat...</option>';
    kelSel.disabled = true;

    try {
        const data = await fetchWilayah(`/villages/${code}.json`);
        kelSel.innerHTML = '<option value="">Pilih kelurahan...</option>' +
            (data || []).map(v => {
                const postal = v.postal_code || v.postalCode || v.kodepos || '';
                return `<option value="${titleCaseWilayah(v.name)}" data-postal="${postal}">${titleCaseWilayah(v.name)}</option>`;
            }).join('');
        kelSel.disabled = false;
        // Tarif berlaku per kecamatan, jadi sudah diminta selagi pembeli memilih kelurahan. Kalau gagal, cadangan (RajaOngkir) yang disiapkan.
        if (mode !== 'profile') ambilTarif('kec-' + code, beratKirim(mode === 'cart')).catch(() => cariAreaBiteship(kunciKecamatan(kecSel, kelSel))).catch(() => { });
    } catch (e) {
        kelSel.innerHTML = '<option value="">Gagal memuat, coba lagi</option>';
    }
}

// Ongkir utama: api.co.id lewat server toko (/ongkir), 1 panggilan per kecamatan, jatah gratis 1.000 per bulan.
// Cadangan: RajaOngkir lewat Apps Script, jatah gratis 100 panggilan per HARI, 2 sampai 3 panggilan per pembeli. Jangan diuji beban, dan jawaban yang berhasil disimpan selama tab terbuka.
const KUNCI_ONGKIR = 'ftr_ongkir';
const { area: _areaCache = {}, tarif: _tarifCache = {} } = bacaSimpanan('sessionStorage', KUNCI_ONGKIR) || {};
const simpanCacheOngkir = () => tulisSimpanan('sessionStorage', KUNCI_ONGKIR, { area: _areaCache, tarif: _tarifCache });
let _gasWarm = false;
function warmBiteship() {
    if (_gasWarm) return;
    _gasWarm = true;
    fetch(`${URL_GAS_BITESHIP}?endpoint=siap`).catch(() => {});   // hanya membangunkan Apps Script, tidak memakai jatah ongkir
}

// Permintaan yang sama dan masih berjalan dipakai bersama, tidak dikirim dua kali.
const _areaJalan = {}, _tarifJalan = {}, _tarifKosong = new Set();

// Jatah harian habis: pencarian area hanya menjawab kosong tanpa alasan, alasannya cuma ada di jawaban tarif.
// Jadi saat pencarian kosong, tarif ke satu area yang pasti ada (Dago, Bandung) dicek untuk membedakan "layanan gangguan" dan "area tidak ada".
const AREA_CEK = 4917;
let _ongkirMatiSampai = 0;
const ongkirMati = () => Date.now() < _ongkirMatiSampai;
const galatOngkirMati = () => Object.assign(new Error('Layanan ongkir gangguan'), { ongkirMati: true });
function ongkirGagalKarena(mode, e) {
    if (e && e.ongkirMati) tampilOngkirGagal(mode, "Layanan ongkir sedang gangguan, bukan karena alamatmu. Tanya ongkirnya lewat WhatsApp dulu ya.", false);
    else tampilOngkirGagal(mode, "Gagal memuat ongkir, cek koneksi lalu coba lagi.");
}

function cariAreaBiteship(keyword) {
    const key = String(keyword || '').trim().toLowerCase();
    if (!key) return Promise.resolve([]);
    if (_areaCache[key]) return Promise.resolve(_areaCache[key]);
    if (ongkirMati()) return Promise.reject(galatOngkirMati());
    return _areaJalan[key] || (_areaJalan[key] = _cariAreaRaw(keyword, key).finally(() => { delete _areaJalan[key]; }));
}

async function _cariAreaRaw(keyword, key) {
    let areas = null, galat = null;
    for (let attempt = 0; attempt < 2 && !areas; attempt++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        try {
            const res = await fetch(`${URL_GAS_BITESHIP}?endpoint=search&input=${encodeURIComponent(keyword)}`, { signal: ctrl.signal });
            areas = (await res.json()).areas || [];
        } catch (e) { galat = e; } finally { clearTimeout(timer); }
    }
    if (!areas) throw galat;
    if (areas.length) { _areaCache[key] = areas; simpanCacheOngkir(); }   // jawaban kosong/gagal tidak disimpan supaya "coba lagi" benar-benar mencoba lagi
    else await ambilTarif(AREA_CEK, 250);   // melempar galat bila layanannya yang gangguan
    return areas;
}

function cocokkanArea(areas, kelurahan, kecamatan) {
    const kel = kelurahan.toUpperCase(), kec = kecamatan.toUpperCase();
    const has = (a, s) => (a.label || '').toUpperCase().includes(s);
    return areas.find(a => has(a, kel) && has(a, kec)) || areas.find(a => has(a, kel)) || areas[0];
}

const beratKirim = isCart => isCart ? (cartItems.length * 250) : 250;
function ambilTarif(destId, berat) {
    const rk = destId + '|' + berat;
    if (_tarifCache[rk]) return Promise.resolve(_tarifCache[rk]);
    const kec = String(destId).startsWith('kec-');
    if (!kec && ongkirMati()) return Promise.reject(galatOngkirMati());
    return _tarifJalan[rk] || (_tarifJalan[rk] = (async () => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), kec ? 10000 : 20000);
        try {
            if (kec) {
                if (_tarifKosong.has(rk)) throw new Error('Tarif kecamatan tidak ada');
                const { PAYMENT_API } = await import('./payment-config.js?v=2');
                const res = await fetch(PAYMENT_API + '/ongkir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kode: destId.slice(4), berat }), signal: ctrl.signal });
                const harga = res.ok ? Number((await res.json()).harga) : 0;
                if (res.status === 404) _tarifKosong.add(rk);   // J&T tidak ada di jawaban utama, langsung pakai cadangan
                if (!(harga > 0)) throw new Error('Tarif kecamatan tidak ada (' + res.status + ')');
                _tarifCache[rk] = { pricing: [{ price: harga }] }; simpanCacheOngkir();
                return _tarifCache[rk];
            }
            const res = await fetch(`${URL_GAS_BITESHIP}?endpoint=rates&dest=${destId}&weight=${berat}`, { signal: ctrl.signal });
            const data = await res.json();
            if (data && data.pricing && data.pricing.length) { _tarifCache[rk] = data; simpanCacheOngkir(); }
            else if (/limit|\b429\b/i.test(String((data && (data.debug_message || data.error)) || ''))) { _ongkirMatiSampai = Date.now() + 5 * 60000; throw galatOngkirMati(); }
            return data;
        } finally { clearTimeout(timer); delete _tarifJalan[rk]; }
    })());
}

// Satu pencarian per kecamatan, dikirim selagi pembeli masih memilih kelurahan. Kalau kode posnya cuma satu, pakai kode pos itu.
function kunciKecamatan(kecSel, kelSel) {
    const pos = new Set([...kelSel.options].map(o => o.dataset.postal).filter(Boolean));
    return pos.size === 1 ? [...pos][0] : kecSel.value;
}
// Hasil per kecamatan hanya dipakai bila kelurahan, kecamatan, dan kode posnya cocok semua. Selain itu dicari ulang lewat kode pos.
async function cariAreaTujuan(kelurahan, kecamatan, pos, kunci) {
    if (pos && kunci !== pos) {
        const kel = kelurahan.toUpperCase(), kec = kecamatan.toUpperCase();
        const pas = (await cariAreaBiteship(kunci)).find(a => {
            const [l, k] = (a.label || '').toUpperCase().split(',').map(x => x.trim());
            return l === kel && k === kec && String(a.zip) === String(pos);
        });
        if (pas) return pas;
    }
    for (const kata of [pos, `${kelurahan} ${kecamatan}`, kelurahan]) {
        const areas = kata ? await cariAreaBiteship(kata) : [];
        if (areas.length) return cocokkanArea(areas, kelurahan, kecamatan);
    }
    return null;
}

async function onKelurahanChange(modeInput) {
    const mode = normalizeMode(modeInput);
    const p = addrPrefix(mode);

    const kelSel = document.getElementById(p + 'Kelurahan');
    const kecSel = document.getElementById(p + 'Kecamatan');
    const kodePos = document.getElementById(p + 'KodePos');

    if (!kelSel.value) {
        resetOngkirArea(mode);
        if (kodePos) kodePos.value = '';
        return;
    }

    const postalFromData = kelSel.options[kelSel.selectedIndex]?.dataset.postal || '';

    // Mode PROFILE: cukup isi kode pos dari data wilayah, tanpa hitung ongkir/area pengiriman
    if (mode === 'profile') {
        if (kodePos) kodePos.value = postalFromData;
        return;
    }

    const areaId = document.getElementById(p + 'AreaId');

    if (kodePos && postalFromData) kodePos.value = postalFromData;
    tulisOngkir(mode, 'Mencari ongkir ke alamatmu...');
    areaId.value = '';
    ongkirSaatIni = 0;

    const token = (window._areaToken = (window._areaToken || 0) + 1);
    const slowHint = setTimeout(() => {
        if (token === window._areaToken && !areaId.value) tulisOngkir(mode, 'Server sedang lambat, tunggu sebentar...');
    }, 6000);

    try {
        const kecId = 'kec-' + (kecSel.options[kecSel.selectedIndex]?.dataset.code || '');
        const utama = await ambilTarif(kecId, beratKirim(mode === 'cart')).catch(() => null);
        if (token !== window._areaToken) return clearTimeout(slowHint);
        if (utama) {
            clearTimeout(slowHint);
            areaId.value = kecId;
            return await hitungOngkirBiteship(kecId, mode === 'cart', token);
        }

        const match = await cariAreaTujuan(kelSel.value, kecSel.value, postalFromData, kunciKecamatan(kecSel, kelSel));
        clearTimeout(slowHint);
        if (token !== window._areaToken) return;

        if (!match) {
            return tampilOngkirGagal(mode, "Ongkir ke area ini belum ketemu.");
        }

        areaId.value = match.id;
        if (kodePos && !kodePos.value) kodePos.value = match.zip || postalFromData;

        await hitungOngkirBiteship(match.id, mode === 'cart', token);
    } catch (e) {
        clearTimeout(slowHint);
        if (token === window._areaToken) ongkirGagalKarena(mode, e);
    }
}

async function hitungOngkirBiteship(destId, isCart, token) {
    const berat = beratKirim(isCart);
    const mode = isCart ? 'cart' : 'single';

    tulisOngkir(mode, 'Menghitung ongkir...');

    try {
        const data = await ambilTarif(destId, berat);

        if (token !== window._areaToken) return;   // alamat sudah diganti

        if (data.pricing && data.pricing.length > 0) {
            ongkirSaatIni = data.pricing[0].price;
            tulisOngkir(mode, '', true);
        } else {
            console.warn('Ongkir kosong:', data.debug_message || data.error || '');
            tampilOngkirGagal(mode, "Ongkir belum tersedia.");
        }
    } catch (e) {
        if (token === window._areaToken) ongkirGagalKarena(mode, e);
    }
}

// ── BANNER LOGIC ──────────────────────────────────────────
// Pilihan link di admin hanya Katalog / Pre Order. Kalau judul atau subjudul banner persis nama produk yang masih dijual,
// tombolnya langsung membuka produk itu.
let bannerAktif = [], bannerAdmin = null;   // bannerAdmin = isi tab Banner di admin, null selama belum tiba
// Early pre-order yang pilihan "Tampilkan di banner"-nya menyala: tampil paling depan, hilang sendiri saat waktunya habis.
const KET_EARLY = 'Pesan sebelum rilis umum. Kamu menunggu lebih lama, jadi harganya lebih murah.';
const produkDiBanner = () => produkUmum().filter(p => p.bannerEarly?.tampil && earlyJalan(p.early)).sort((a, b) => a.early.sampai - b.early.sampai);
const slideEarly = (p, i) => `
        <div class="banner-slide banner-early">
            <div class="banner-foto"><img src="${escA(gambar(p.bannerEarly.gambar || p.thumbnail, 1200))}" alt=""></div>
            <div class="banner-content">
                <small>Early pre-order</small>
                <h3>${escA(p.name)}</h3>
                <div class="banner-harga">${hargaKartu(p)}</div>
                <p>${escA(p.bannerEarly.teks || KET_EARLY)}</p>
                <div class="hitung-kotak"><small>Pre-order dibuka dalam</small><div role="timer" data-kotak="${p.early.sampai}"></div></div>
                <a href="/${slugProduk(p)}" data-banner="${i}" onclick="return bukaBanner(event,${i})">LIHAT PRODUK</a>
            </div>
        </div>
    `;
const earlyBanner = () => produkDiBanner().map(slideEarly).join('');
let earlyTampil = '';
function produkBanner(b) {
    if (b.early) return products.find(x => x.id === b.early);
    const nama = [b.link, b.subtitle, b.title].map(t => slugify(String(t || '').trim()));
    return produkUmum().find(x => nama.includes(slugify(x.name)) && !produkHabis(x));
}
function alamatBanner(b) {
    const p = produkBanner(b);
    return p ? `/${slugify(p.name)}` : (PAGE_SLUGS[b.link] || '/');
}
// Produk bisa tiba setelah banner tergambar, jadi alamat tombol disegarkan setiap daftar produk berubah.
function segarkanLinkBanner() {
    document.querySelectorAll('#bannerTrack a[data-banner]').forEach(a => {
        const b = bannerAktif[a.dataset.banner];
        if (b) a.setAttribute('href', alamatBanner(b));
    });
}
window.bukaBanner = (e, i) => {
    e.preventDefault();
    vibrate(30);
    const b = bannerAktif[i];
    const p = produkBanner(b);
    if (p) goDetail(p.id); else showPage(b.link);
    return false;
};
function renderBannerSlider() {
    const track = document.getElementById('bannerTrack');
    const dots = document.getElementById('bannerDots');
    const sliderContainer = document.querySelector('.banner-slider');
    if (!track || !dots || !sliderContainer) return;

    const banners = [...produkDiBanner().map(p => ({ early: p.id })), ...bannerAdmin];
    earlyTampil = earlyBanner();
    if (banners.length === 0) {
        track.innerHTML = dots.innerHTML = '';
        sliderContainer.style.display = 'none';
        return;
    }
    sliderContainer.style.display = 'block';

    bannerAktif = banners;
    track.innerHTML = earlyTampil + banners.map((b, i) => b.early ? '' : `
        <div class="banner-slide">
            <div class="banner-foto"><img src="${gambar(b.image, 1200)}" alt=""></div>
            <div class="banner-content">
                ${b.title ? `<h3>${b.title}</h3>` : ''}
                ${b.subtitle ? `<p>${b.subtitle}</p>` : ''}
                ${b.link ? `<a href="${alamatBanner(b)}" data-banner="${i}" onclick="return bukaBanner(event,${i})">LIHAT PRODUK</a>` : ''}
            </div>
        </div>
    `).join('');
    isiKotakWaktu();

    const ke = Math.min(Math.round(track.scrollLeft / track.clientWidth) || 0, banners.length - 1);
    dots.innerHTML = banners.map((b, i) => `
        <span class="dot ${i === ke ? 'active' : ''}" onclick="goToSlide(${i})"></span>
    `).join('');
}

function goToSlide(index) {
    const track = document.getElementById('bannerTrack');
    if (track) track.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' });
}

document.addEventListener('DOMContentLoaded', () => {
    const track = document.getElementById('bannerTrack');
    if (track) {
        track.addEventListener('scroll', () => {
            const dots = document.querySelectorAll('#bannerDots .dot');
            if (dots.length > 0) {
                const index = Math.round(track.scrollLeft / track.clientWidth);
                dots.forEach(d => d.classList.remove('active'));
                if (dots[index]) dots[index].classList.add('active');
            }
        });
    }
});

// ── VOUCHER LOGIC ──────────────────────────────────────────
let appliedVoucher = null;
let nilaiDiskon = 0;

function hitungTotalProduk(type) {
    if (type === 'single') return cart.prod ? hargaItem(cart.prod, cart.addons) : 0;
    return totalKeranjang();
}

const jumlahKaos = type => type === 'single' ? (cart.prod && !cart.prod.acc ? 1 : 0) : cartItems.filter(i => !i.prod.acc).length;

// Hitung diskon dari isi pesanan SAAT INI lalu tampilkan di ringkasan. Dipanggil saat voucher dipakai dan setiap ringkasan dibuka lagi.
function pasangVoucher(type) {
    const v = appliedVoucher;
    if (!v) return;
    if (jumlahKaos(type) < (v.minQty || 0)) {
        removeVoucher(type);
        return triggerAlert(`VOUCHER DILEPAS: MINIMAL ${v.minQty} PCS`);
    }

    const diskonArea = document.getElementById(type === 'single' ? 'sumDiskonArea' : 'cartSumDiskonArea');
    const diskonValEl = document.getElementById(type === 'single' ? 'sumDiskon' : 'cartSumDiskon');
    const totalEl = document.getElementById(type === 'single' ? 'sumTotal' : 'cartSumTotal');
    const ongkirEl = document.getElementById(type === 'single' ? 'sumOngkir' : 'cartSumOngkir');

    const totalProduk = hitungTotalProduk(type);

    if (v.tipe === 'nominal') {
        nilaiDiskon = Number(v.nilai);
        v.deskripsi = `Diskon Belanja Rp${nilaiDiskon.toLocaleString('id-ID')}`;
    } else if (v.tipe === 'persen') {
        nilaiDiskon = (totalProduk * Number(v.nilai)) / 100;
        v.deskripsi = `Diskon Belanja ${v.nilai}%`;
    } else if (v.tipe === 'free_ongkir') {
        nilaiDiskon = ongkirSaatIni;
        v.deskripsi = `Gratis Ongkos Kirim`;
    }

    const totalSemua = totalProduk + ongkirSaatIni;
    if (nilaiDiskon > totalSemua) nilaiDiskon = totalSemua;

    if (v.tipe === 'free_ongkir') {
        ongkirEl.innerText = "Rp0 (Gratis Ongkir)";
        diskonArea.style.display = 'none';
    } else {
        ongkirEl.innerText = formatRupiah(ongkirSaatIni);
        diskonArea.style.display = 'flex';
        diskonValEl.innerText = "- " + formatRupiah(nilaiDiskon);
    }
    totalEl.innerText = formatRupiah(totalSemua - nilaiDiskon);

    document.getElementById('activeVoucher_' + type).style.display = 'flex';
    document.getElementById('lblVoucherKode_' + type).innerText = v.kode;
    document.getElementById('lblVoucherDesc_' + type).innerText = v.deskripsi;
    document.getElementById('btnOpenVoucher_' + type).style.display = 'none';
}

window.openVoucherModal = (type) => {
    vibrate(20);
    document.getElementById('modalVoucherType').value = type;
    document.getElementById('modalInVoucher').value = '';
    document.getElementById('modalVoucherMsg').innerText = '';
    document.getElementById('voucherModal').style.display = 'flex';
};

window.closeVoucherModal = () => {
    document.getElementById('voucherModal').style.display = 'none';
};

window.removeVoucher = (type) => {
    vibrate(20);
    appliedVoucher = null;
    nilaiDiskon = 0;

    const activeEl = document.getElementById('activeVoucher_' + type);
    const btnOpenEl = document.getElementById('btnOpenVoucher_' + type);
    const diskonArea = document.getElementById(type === 'single' ? 'sumDiskonArea' : 'cartSumDiskonArea');
    const ongkirEl = document.getElementById(type === 'single' ? 'sumOngkir' : 'cartSumOngkir');
    const totalEl = document.getElementById(type === 'single' ? 'sumTotal' : 'cartSumTotal');

    if (activeEl) activeEl.style.display = 'none';
    if (btnOpenEl) btnOpenEl.style.display = 'flex';
    if (diskonArea) diskonArea.style.display = 'none';
    if (ongkirEl) ongkirEl.innerText = formatRupiah(ongkirSaatIni);

    const totalProduk = hitungTotalProduk(type);
    if (totalEl) totalEl.innerText = formatRupiah(totalProduk + ongkirSaatIni);
    renderPay(type);
};

window.applyVoucherModal = async () => {
    const type = document.getElementById('modalVoucherType').value;
    const inEl = document.getElementById('modalInVoucher');
    const msgEl = document.getElementById('modalVoucherMsg');

    const kode = inEl.value.trim().toUpperCase();
    if (!kode) {
        msgEl.style.color = '#b3261e'; msgEl.innerText = "Masukkan kode promo terlebih dahulu!";
        return;
    }

    msgEl.style.color = '#555'; msgEl.innerText = "Mengecek voucher...";

    try {
        const { getVoucherByKode } = await import('./firebase.js?v=20261231');
        const v = await getVoucherByKode(kode, jumlahKaos(type));

        if (!v) {
            msgEl.style.color = '#b3261e'; msgEl.innerText = "Kode voucher tidak ditemukan / salah!";
            return;
        }
        if (Number(v.kuota) <= 0) {
            msgEl.style.color = '#b3261e'; msgEl.innerText = "Yahh.. Kuota voucher ini sudah habis :(";
            return;
        }

        if (jumlahKaos(type) < (v.minQty || 0)) {
            msgEl.style.color = '#b3261e'; msgEl.innerText = `Voucher ini berlaku untuk minimal ${v.minQty} pcs.`;
            return;
        }

        appliedVoucher = v;
        vibrate(30);
        pasangVoucher(type);
        closeVoucherModal();

        renderPay(type);
        showCartToast("Voucher Berhasil Dipakai!");

    } catch (e) {
        console.error(e);
        msgEl.style.color = '#b3261e'; msgEl.innerText = e.pesan || "Terjadi masalah saat mengecek voucher.";
    }
};

// ══════════════════════════════════════════════════════════════
// CUSTOMER AUTH (SIGN IN / SIGN UP)
// ══════════════════════════════════════════════════════════════
onAuthStateChanged(auth, (user) => {
    currentCustomer = user;
    updateBottomNavAuth();
    autoFillEmailFields();
});

function updateBottomNavAuth() {
    const signInItem = document.getElementById('navSignInItem');
    const profileItem = document.getElementById('navProfileItem');
    const logoutItem = document.getElementById('navLogoutItem');
    updateMastAuth();
    if (!signInItem || !profileItem || !logoutItem) return;

    if (currentCustomer) {
        signInItem.style.display = 'none';
        profileItem.style.display = '';
        logoutItem.style.display = '';
    } else {
        signInItem.style.display = '';
        profileItem.style.display = 'none';
        logoutItem.style.display = 'none';
    }
}

// Tombol akun di masthead: "SIGN IN" atau nama depan (nama profil toko kalau ada)
function updateMastAuth() {
    const btn = document.getElementById('mastAuthBtn');
    if (!btn) return;
    const teks = document.getElementById('mastAuthText') || btn;
    btn.classList.toggle('masuk', !!currentCustomer);
    btn.setAttribute('aria-label', currentCustomer ? 'Profil dan pesanan' : 'Masuk ke akun');
    if (!currentCustomer) { teks.textContent = 'SIGN IN'; mastProfileName = ''; return; }
    const base = (mastProfileName || currentCustomer.displayName || (currentCustomer.email || 'AKUN').split('@')[0]).trim();
    teks.textContent = base.split(/\s+/)[0];
    if (!mastProfileName) {
        const uid = currentCustomer.uid;
        getCustomerProfile(uid).then(p => {
            if (currentCustomer && currentCustomer.uid === uid && p && p.nama) { mastProfileName = p.nama; updateMastAuth(); }
        });
    }
}
window.mastAuthClick = () => { vibrate(20); if (currentCustomer) openProfileModal(); else openAuthModal(); };

function autoFillEmailFields() {
    const inEmail = document.getElementById('inEmail');
    const cartInEmail = document.getElementById('cartInEmail');
    const noteSingle = document.getElementById('emailNote');
    const noteCart = document.getElementById('cartEmailNote');

    if (currentCustomer) {
        [inEmail, cartInEmail].forEach(el => {
            if (!el) return;
            el.value = currentCustomer.email;
            el.readOnly = true;
            el.style.background = '#f5f5f5';
            el.style.color = '#555';
            el.style.cursor = 'not-allowed';
        });
        [noteSingle, noteCart].forEach(n => {
            if (n) { n.innerText = '(terisi otomatis)'; n.style.color = '#000000'; }
        });
    } else {
        [inEmail, cartInEmail].forEach(el => {
            if (!el) return;
            el.readOnly = false;
            el.style.background = '';
            el.style.color = '';
            el.style.cursor = '';
        });
        [noteSingle, noteCart].forEach(n => {
            if (n) { n.innerText = '(opsional)'; n.style.color = ''; }
        });
    }
}

function closeSidebarIfOpen() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (sidebar?.classList.contains('open')) {
        sidebar.classList.remove('open');
        overlay?.classList.remove('show');
    }
}

window.handleLogout = () => {
    vibrate(20);
    closeSidebarIfOpen();

    if (!currentCustomer) return;

    if (confirm('Yakin ingin log out dari akun ' + currentCustomer.email + '?')) {
        const profileModal = document.getElementById('profileModal');
        if (profileModal) profileModal.style.display = 'none';
        customerSignOut().then(() => {
            triggerAlert('BERHASIL LOG OUT');
        });
    }
};

function openAuthModal() {
    closeSidebarIfOpen();
    authMode = 'signin';
    document.getElementById('authEmail').value = '';
    document.getElementById('authPassword').value = '';
    document.getElementById('authMsg').innerText = '';
    updateAuthModalUI();
    document.getElementById('authModal').style.display = 'flex';
    vibrate(20);
}
window.openAuthModal = openAuthModal;

window.closeAuthModal = () => {
    document.getElementById('authModal').style.display = 'none';
};

window.signInWithGoogle = async () => {
    vibrate(20);
    const msg = document.getElementById('authMsg');
    try {
        await customerSignInGoogle();
        if (msg) { msg.style.color = '#000000'; msg.innerText = 'Berhasil masuk!'; }
        setTimeout(() => {
            closeAuthModal();
            triggerAlert('SELAMAT DATANG!');
        }, 600);
    } catch (err) {
        console.error('Google sign-in gagal:', err);
        if (msg) {
            msg.style.color = '#b3261e';
            msg.innerText = err.code === 'auth/popup-closed-by-user'
                ? 'Login dibatalkan.'
                : 'Gagal masuk dengan Google. Coba lagi.';
        }
    }
};

window.toggleAuthMode = () => {
    authMode = authMode === 'signin' ? 'signup' : 'signin';
    document.getElementById('authMsg').innerText = '';
    updateAuthModalUI();
};

function updateAuthModalUI() {
    const title = document.getElementById('authModalTitle');
    const desc = document.getElementById('authModalDesc');
    const btn = document.getElementById('authSubmitBtn');
    const toggleText = document.getElementById('authToggleText');
    const toggleBtn = document.getElementById('authToggleBtn');
    if (authMode === 'signin') {
        title.innerText = 'SIGN IN';
        desc.innerText = 'Masuk untuk auto-fill email saat checkout.';
        btn.innerText = 'SIGN IN';
        toggleText.innerText = 'Belum punya akun?';
        toggleBtn.innerText = 'Daftar';
    } else {
        title.innerText = 'SIGN UP';
        desc.innerText = 'Buat akun agar email otomatis terisi saat checkout.';
        btn.innerText = 'DAFTAR';
        toggleText.innerText = 'Sudah punya akun?';
        toggleBtn.innerText = 'Masuk';
    }
}

window.submitAuth = async () => {
    const email = document.getElementById('authEmail').value.trim();
    const pass = document.getElementById('authPassword').value;
    const msg = document.getElementById('authMsg');
    const btn = document.getElementById('authSubmitBtn');

    msg.style.color = '#b3261e';
    if (!email || !email.includes('@')) { msg.innerText = 'Email tidak valid.'; return; }
    if (!pass || pass.length < 6) { msg.innerText = 'Password minimal 6 karakter.'; return; }

    btn.disabled = true;
    btn.innerText = 'Memproses...';
    msg.style.color = '#555'; msg.innerText = 'Mohon tunggu...';

    try {
        if (authMode === 'signin') {
            await customerSignIn(email, pass);
        } else {
            await customerSignUp(email, pass);
        }
        msg.style.color = '#000000';
        msg.innerText = authMode === 'signin' ? 'Berhasil masuk!' : 'Akun berhasil dibuat!';
        setTimeout(() => {
            closeAuthModal();
            triggerAlert(authMode === 'signin' ? 'SELAMAT DATANG!' : 'AKUN DIBUAT!');
        }, 500);
    } catch (err) {
        console.error(err);
        const code = err.code || '';
        if (code.includes('invalid-credential') || code.includes('wrong-password')) msg.innerText = 'Email atau password salah.';
        else if (code.includes('user-not-found')) msg.innerText = 'Akun tidak ditemukan. Silakan daftar dulu.';
        else if (code.includes('email-already-in-use')) msg.innerText = 'Email sudah terdaftar. Silakan sign in.';
        else if (code.includes('weak-password')) msg.innerText = 'Password terlalu lemah.';
        else if (code.includes('invalid-email')) msg.innerText = 'Format email salah.';
        else msg.innerText = 'Gagal: ' + (err.message || 'coba lagi');
    } finally {
        btn.disabled = false;
        updateAuthModalUI();
    }
};

// ══════════════════════════════════════════════════════════════
// CUSTOMER PROFILE (DATA PRIBADI + RIWAYAT PESANAN)
// ══════════════════════════════════════════════════════════════
async function openProfileModal() {
    if (!currentCustomer) { openAuthModal(); return; }

    closeSidebarIfOpen();
    vibrate(20);

    const emailEl = document.getElementById('profEmail');
    const namaEl = document.getElementById('profNama');
    const noHpEl = document.getElementById('profNoHp');
    const alamatEl = document.getElementById('profAlamat');
    const kodePosEl = document.getElementById('profKodePos');
    const msgEl = document.getElementById('profMsg');
    const orderListEl = document.getElementById('profileOrderList');

    emailEl.value = currentCustomer.email || '';
    namaEl.value = '';
    noHpEl.value = '';
    alamatEl.value = '';
    if (kodePosEl) kodePosEl.value = '';
    msgEl.innerText = '';
    orderListEl.innerHTML = '<p class="none">Memuat riwayat pesanan...</p>';

    // reset dropdown wilayah profil
    ['profProvinsi', 'profKota', 'profKecamatan', 'profKelurahan'].forEach((id, i) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (i === 0) { el.value = ''; return; }
        el.innerHTML = `<option value="">Pilih ${['', 'provinsi', 'kota', 'kecamatan'][i]} dulu</option>`;
        el.disabled = true;
    });

    document.getElementById('profileModal').style.display = 'flex';

    try {
        const profile = await getCustomerProfile(currentCustomer.uid);
        if (profile) {
            namaEl.value = profile.nama || '';
            noHpEl.value = profile.noHp || '';
            alamatEl.value = profile.alamat || '';
            if (profile.provinsi) await cascadeSelectAddress('profile', profile);
        }
    } catch (e) { console.error(e); }

    renderProfileOrders();
}

async function renderProfileOrders() {
    const orderListEl = document.getElementById('profileOrderList');
    if (!currentCustomer || !orderListEl) return;

    try {
        const orders = await getCustomerOrders(currentCustomer.uid);

        if (!orders.length) {
            orderListEl.innerHTML = '<p class="none">Belum ada pesanan.</p>';
            return;
        }

        const statusLabel = { pending: 'DIPROSES', diproses: 'DIPROSES', dikirim: 'DIKIRIM', selesai: 'SELESAI', batal: 'DIBATALKAN', dp: 'DP', lunas: 'LUNAS', rejected: 'DITOLAK' };

        orderListEl.innerHTML = orders.map(o => {
            const status = (o.status || 'pending').toLowerCase();
            const label = statusLabel[status] || status.toUpperCase();
            const produkText = o.produkText || o.produk || '-';
            const tanggal = o.createdAt ? new Date(o.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
            const total = typeof o.totalAkhir === 'number' ? 'Rp' + o.totalAkhir.toLocaleString('id-ID') : '-';

            return `
                <div class="order-item">
                    <div class="order-head">
                        <span class="d">${tanggal}</span>
                        <span class="order-status st-${status}">${label}</span>
                    </div>
                    ${o.kodePelunasan ? `<p class="p">ID Pemesanan: <b style="user-select:all;letter-spacing:.06em">${escH(o.kodePelunasan)}</b></p>` : ''}
                    <p class="p">${escH(produkText)}</p>
                    <p class="t">${total}</p>
                    ${status === 'dp' && o.dpNominal ? `<p class="p">DP ${rpFmt(o.dpNominal)} · Sisa ${rpFmt(o.sisaBayar)}</p>` : ''}
                    ${o.kodePelunasan ? `<p class="p"><a href="#" onclick="lacakDariRiwayat('${escH(o.kodePelunasan)}');return false" style="text-decoration:underline">Cek pesanan →</a></p>` : ''}
                </div>
            `;
        }).join('');
    } catch (e) {
        console.error(e);
        orderListEl.innerHTML = '<p class="none bad">Gagal memuat riwayat pesanan.</p>';
    }
}

function closeProfileModal() {
    document.getElementById('profileModal').style.display = 'none';
}

async function saveProfile() {
    if (!currentCustomer) return;
    vibrate(20);

    const namaEl = document.getElementById('profNama');
    const noHpEl = document.getElementById('profNoHp');
    const alamatEl = document.getElementById('profAlamat');
    const provEl = document.getElementById('profProvinsi');
    const kotaEl = document.getElementById('profKota');
    const kecEl = document.getElementById('profKecamatan');
    const kelEl = document.getElementById('profKelurahan');
    const kodePosEl = document.getElementById('profKodePos');
    const msgEl = document.getElementById('profMsg');
    const btn = document.getElementById('profSaveBtn');

    if (!namaEl.value.trim() || !noHpEl.value.trim() || !alamatEl.value.trim() || !provEl.value || !kotaEl.value || !kecEl.value || !kelEl.value) {
        msgEl.style.color = '#b3261e';
        msgEl.innerText = 'Lengkapi semua data (nama, no. HP, alamat, provinsi, kota, kecamatan, kelurahan).';
        return;
    }

    btn.disabled = true;
    btn.innerText = 'MENYIMPAN...';
    msgEl.style.color = '#555'; msgEl.innerText = 'Mohon tunggu...';

    const ok = await updateCustomerProfile(currentCustomer.uid, {
        nama: namaEl.value.trim(),
        noHp: noHpEl.value.trim(),
        alamat: alamatEl.value.trim(),
        provinsi: provEl.value,
        kota: kotaEl.value,
        kecamatan: kecEl.value,
        kelurahan: kelEl.value,
        kodePos: kodePosEl ? kodePosEl.value : ''
    });

    btn.disabled = false;
    btn.innerText = 'SIMPAN PROFIL';

    if (ok) {
        msgEl.style.color = '#000000';
        msgEl.innerText = 'Profil berhasil disimpan!';
    } else {
        msgEl.style.color = '#b3261e';
        msgEl.innerText = 'Gagal menyimpan profil. Coba lagi.';
    }
}

// ── EASTER EGG: klik logo header 5x cepat ──
(() => {
    let count = 0, timer = null;
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.logo')) return;
        count++;
        clearTimeout(timer);
        timer = setTimeout(() => { count = 0; }, 600); // reset kalau jeda >0,6 detik
        if (count >= 5) {
            count = 0;
            e.preventDefault();
            e.stopImmediatePropagation();
            window.location.href = 'https://fvcktherules3404-sketch.github.io/prediksi/';
        }
    }, true);
})();

// ── EXPORT KE WINDOW ────────────────────────────────────────
window.toggleSidebar = toggleSidebar;
window.navTo = navTo;
window.showPage = showPage;
window.goDetail = goDetail;
window.selOpt = selOpt;
window.validateDetail = validateDetail;
window.validateForm = validateForm;
window.openSize = openSize;
window.closeSize = closeSize;
window.previewBukti = previewBukti;
window.openImage = openImage;
window.closeImage = closeImage;
window.vibrate = vibrate;
window.navBack = navBack;
window.addToCart = addToCart;
window.removeCartItem = removeCartItem;
window.goToCartCheckout = goToCartCheckout;
window.validateCartForm = validateCartForm;
window.previewCartBukti = previewCartBukti;
window.openCart = openCart;
window.goToSlide = goToSlide;
window.hapusBukti = hapusBukti;
window.confirmCheckout = confirmCheckout;
window.closeConfirm = closeConfirm;
window.executeCheckout = executeCheckout;
window.onProvinsiChange = onProvinsiChange;
window.onKotaChange = onKotaChange;
window.onKecamatanChange = onKecamatanChange;
window.onKelurahanChange = onKelurahanChange;
window.closeAuthModal = closeAuthModal;
window.toggleAuthMode = toggleAuthMode;
window.submitAuth = submitAuth;
window.openProfileModal = openProfileModal;
window.closeProfileModal = closeProfileModal;
window.saveProfile = saveProfile;


/* ================= PELUNASAN ================= */
const rpFmt = n => 'Rp' + Number(n || 0).toLocaleString('id-ID');
const escH = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function tampilKodePelunasan(kode) {
    const m = document.getElementById('kodeModal');
    document.getElementById('kodeModalValue').innerText = kode;
    m.style.display = 'flex';
}
function closeKodeModal() { document.getElementById('kodeModal').style.display = 'none'; }
async function salinKodePelunasan() {
    const kode = document.getElementById('kodeModalValue').innerText;
    try { await navigator.clipboard.writeText(kode); triggerAlert('KODE DISALIN!'); }
    catch { triggerAlert('TAHAN & SALIN KODE MANUAL'); }
}

window.closeKodeModal = closeKodeModal;
window.salinKodePelunasan = salinKodePelunasan;
window.tampilKodePelunasan = tampilKodePelunasan;


/* ================= CEK PESANAN (PANTAU) ================= */
function tsMillis(v) {
    if (!v) return 0;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.seconds === 'number') return v.seconds * 1000;
    const t = new Date(v).getTime();
    return isNaN(t) ? 0 : t;
}
let pantauList = [];
function fmtWaktu(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\./g, ':').replace(',', ' —');
}
function pantauStepHTML(s, last) {
    const garis = last ? '' : '<span style="width:2px;flex:1;min-height:30px;background:currentColor;opacity:.25"></span>';
    return `
    <div style="display:flex;gap:14px">
        <div style="display:flex;flex-direction:column;align-items:center">
            <span style="width:14px;height:14px;border-radius:50%;border:2px solid currentColor;flex:none;margin-top:3px;background:currentColor"></span>${garis}
        </div>
        <div style="padding-bottom:18px;min-width:0">
            <div style="font-weight:600;font-size:14px;word-break:break-word">${escH(s.text)}</div>
            <div style="font-size:12px;opacity:.75;margin-top:2px">${escH(fmtWaktu(s.at))}</div>
        </div>
    </div>`;
}
const PAY_LABEL = { pending: 'Pending', dp: 'DP', lunas: 'Lunas', ditolak: 'Ditolak' };
const baris = (k, v) => `<div style="display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:4px 0"><span style="opacity:.7">${k}</span><b style="text-align:right;word-break:break-word">${v}</b></div>`;

// Perjalanan paket dibaca langsung lewat API toko (payment-worker /resi). Tautan J&T hanya muncul kalau API-nya gagal.
const TAHAP_RESI = ['Dikirim', 'Di jalan', 'Diantar', 'Diterima'];
const STATUS_RESI = ['Paket diserahkan ke J&amp;T', 'Paket dalam perjalanan', 'Paket diantar ke alamatmu', 'Paket sudah diterima'];
function resiBoxHTML(d) {
    if (!d.resi) return '';
    return `<section class="lacak" aria-label="Lacak paket">
            <div class="lacak-atas"><div><span class="cap">Resi J&amp;T</span><span class="lacak-no">${escH(d.resi)}</span></div>
            <button type="button" class="lacak-salin" data-resi="${escH(d.resi)}" onclick="salinResiJnt(this)">Salin</button></div>
            <div class="lacak-isi" data-kode="${escH(d.kode)}" aria-live="polite"><div class="lacak-memuat"></div><div class="lacak-memuat" style="width:62%"></div><p class="sr-only">Memuat perjalanan paket...</p></div>
        </section>`;
}
function fmtWaktuResi(w) {   // "2026-12-21 08:30" sudah waktu setempat dari J&T, tidak digeser zona waktu
    const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}))?/.exec(w || '');
    if (!m) return w || '';
    const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][m[2] - 1] || '';
    return `${Number(m[3])} ${bulan} ${m[1]}${m[4] ? ', ' + m[4] : ''}`;
}
function lacakHTML(r) {
    const t = Math.min(3, Math.max(0, Number(r.tahap) || 0)), n = r.riwayat || [], AWAL = 4;
    return `<h3 class="lacak-status">${r.retur ? 'Paket dikembalikan' : STATUS_RESI[t]}</h3>
        ${r.retur ? '<p>Hubungi kami lewat WhatsApp supaya paketnya bisa dikirim ulang.</p>' : `<div class="lacak-jalan" style="--maju:${t / 3}" aria-hidden="true">${TAHAP_RESI.map((_, i) => `<i style="--n:${i}" class="${i <= t ? 'lewat' : ''}${i === t && t < 3 ? ' kini' : ''}"></i>`).join('')}</div>
        <div class="lacak-label" aria-hidden="true">${TAHAP_RESI.map((x, i) => `<span style="--n:${i}" class="${i === t ? 'kini' : ''}">${x}</span>`).join('')}</div>`}
        ${n.length ? `<ol class="lacak-riwayat">${n.map((e, i) => `<li style="--i:${i}" class="${i >= AWAL ? 'lama' : ''}">${escH(e.teks)}<small>${escH([e.kota, fmtWaktuResi(e.waktu)].filter(Boolean).join(' · '))}</small></li>`).join('')}</ol>${n.length > AWAL ? `<button type="button" class="lacak-semua" onclick="this.previousElementSibling.classList.add('semua');this.remove()">Lihat ${n.length - AWAL} riwayat sebelumnya</button>` : ''}`
            : '<p style="margin-top:14px">Belum ada catatan perjalanan. Biasanya muncul beberapa jam setelah paket dipindai J&amp;T.</p>'}
        ${r.dicek ? `<p class="lacak-dicek">Dicek ${escH(fmtWaktu(new Date(r.dicek).toISOString()))}</p>` : ''}`;
}
async function muatLacak(box) {
    const el = box && box.querySelector('.lacak-isi');
    if (!el) return;
    try {
        const { PAYMENT_API } = await import('./payment-config.js?v=2');
        const res = await fetch(PAYMENT_API + '/resi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kode: el.dataset.kode }), signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error('resi ' + res.status);
        const r = await res.json();
        if (!r.ada) throw new Error('resi kosong');
        el.innerHTML = lacakHTML(r);
    } catch (e) {
        console.warn('Lacak resi:', e.message);
        el.innerHTML = `<p style="margin-top:14px">Paket sudah diserahkan ke J&amp;T. Perjalanannya belum bisa dimuat di sini, coba lagi sebentar lagi.</p>
            <a class="lacak-jnt" href="https://jet.co.id/track" target="_blank" rel="noopener">Lacak di situs J&amp;T</a>`;
    }
}
async function salinResiJnt(el) {
    const resi = el.getAttribute('data-resi') || '';
    try { await navigator.clipboard.writeText(resi); triggerAlert('RESI DISALIN!'); }
    catch { triggerAlert('SALIN RESI MANUAL: ' + resi); }
}
window.salinResiJnt = salinResiJnt;
// Tagihan yang masih terbuka: belum dibayar (tahap 'F', lunas atau DP sesuai pilihan saat checkout) atau sisa DP (tahap 'P').
// Order lama tidak menyimpan pilihan saat checkout, jadi yang ditampilkan totalnya; jumlah pasti dihitung server.
function tagihanHTML(d) {
    const p = d.tagihan, awal = d.pay === 'pending';
    if (!awal && !(p && d.pay === 'dp' && p.status !== 'lunas')) return '';
    const dp = awal && d.payMode === 'dp' && Number(d.payAmount) > 0;
    const label = !awal ? 'Sisa pelunasan' : dp ? 'DP yang harus dibayar' : d.payMode ? 'Harus dibayar' : 'Total pesanan';
    const catatan = !awal ? (p.status === 'menunggu_verifikasi' ? 'Bukti pelunasan manual sudah terkirim dan menunggu verifikasi admin. Kamu juga bisa membayar langsung di sini.' : 'Bayar lewat QRIS, e-wallet, virtual account bank, dan metode lain.')
        : (dp || d.payMode ? '' : 'Kalau kamu memilih DP saat checkout, yang ditagih sekarang hanya DP-nya. ') + 'Selesaikan sebelum batas waktu, kalau tidak pesanan dibatalkan otomatis.';
    return `<div class="tagihan"><div class="tagihan-atas"><span>${label}</span><b>${rpFmt(!awal ? p.sisa : dp ? d.payAmount : d.total)}</b></div>
            <button type="button" onclick="mulaiBayar('${escH(d.kode)}','${awal ? 'F' : 'P'}')">${awal ? 'LANJUT BAYAR' : 'LUNASI SEKARANG'}</button>
            <p>${catatan}</p></div>`;
}
function renderPantauDetail(d, timeline) {
    const items = (d.items && d.items.length) ? d.items : [{ nama: d.produk || '', warna: '', size: '' }];
    const artikel = (d.poNames && d.poNames.length) ? d.poNames.join(', ') : (d.produk || '');
    const events = timeline.length ? timeline.map(e => ({ text: e.text, at: tsMillis(e.createdAt) ? new Date(tsMillis(e.createdAt)).toISOString() : '' }))
                                   : [{ text: 'Pesanan dibuat', at: d.createdAt }];
    const pay = d.pay || 'pending';
    return `
    <div class="card-box" style="margin-top:14px">
        <span class="cap">ID Pemesanan</span>
        <p style="margin:8px 0 12px;font-size:20px;font-weight:700;letter-spacing:.08em;word-break:break-all;user-select:all">${escH(d.kode)}</p>
        ${tagihanHTML(d)}
        ${resiBoxHTML(d)}
        <p style="margin:0 0 12px;font-size:13px;opacity:.85">${escH(artikel)}</p>
        ${baris('Nama', escH(d.nama || '-'))}
        ${d.email ? baris('Email', escH(d.email)) : ''}
        ${d.hp ? baris('Nomor HP', escH(d.hp)) : ''}
        ${items.map(i => baris('Produk', escH(i.nama)) + ((i.warna || i.size) && i.jenis !== 'aksesoris' && !(i.warna === '-' && i.size === '-') ? baris('Warna / Size', escH(i.warna) + ' / ' + escH(i.size)) : '')).join('')}
        <div style="border-top:1px solid rgba(128,128,128,.35);margin:8px 0"></div>
        ${d.total ? baris('Total', rpFmt(d.total)) : ''}
        ${pay === 'dp' && d.dpNominal ? baris('DP', rpFmt(d.dpNominal)) + baris('Sisa', rpFmt(d.sisa)) : ''}
        ${baris('Status', escH(PAY_LABEL[pay] || pay))}
        ${!d.resi && (pay === 'dp' || pay === 'lunas') ? baris('Resi', 'Belum dikirim') : ''}
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid rgba(128,128,128,.35)">
            <p style="margin:0 0 14px;font-weight:600">Timeline</p>
            ${events.map((e, k) => pantauStepHTML(e, k === events.length - 1)).join('')}
        </div>
    </div>`;
}
async function tampilPantau(kode) {
    const d = pantauList.find(x => x.kode === kode);
    const box = document.getElementById('pantauDetail');
    if (!d || !box) return;
    box.innerHTML = '<p style="font-size:13px;opacity:.7;margin-top:14px">Memuat...</p>';
    let tl = [];
    try {
        const { getTimeline, getPoUpdates } = await import('./firebase.js?v=20261231');
        tl = (await getTimeline(kode)).filter(e => e.kind !== 'legacy');
        // update per artikel (mis. "Kaos dikirim") ikut tampil, hanya yang terjadi setelah order dibuat
        const mulai = tsMillis(d.createdAt);
        const art = (await getPoUpdates(d.isPO === false ? [] : d.poIds)).filter(e => tsMillis(e.createdAt) >= mulai);
        tl = tl.concat(art).sort((a, b) => (tsMillis(a.createdAt) - tsMillis(b.createdAt)) || (a.kind === 'created' ? -1 : 0));
    } catch (e) { console.error(e); }
    box.innerHTML = renderPantauDetail(d, tl);
    muatLacak(box);
}
function renderPantau(list) {
    const out = document.getElementById('pantauResult');
    pantauList = list;
    if (!list.length) {
        out.innerHTML = '<div class="card-box"><span class="cap">Pesanan tidak ditemukan</span><p style="margin:8px 0 0;font-size:13px;line-height:1.6">Periksa kembali ID Order, email, atau no. HP yang kamu pakai saat checkout.</p></div>';
        return;
    }
    if (list.length === 1) {
        out.innerHTML = '<div id="pantauDetail"></div>';
        tampilPantau(list[0].kode);
        return;
    }
    out.innerHTML = `
    <div class="card-box" style="margin-top:14px">
        <span class="cap">Pilih Pesanan</span>
        <select id="pantauPilih" onchange="if(this.value)tampilPantau(this.value)" style="width:100%;margin-top:10px;padding:12px 38px 12px 12px;font-size:14px;text-overflow:ellipsis">
            <option value="">— pilih salah satu (${list.length} pesanan) —</option>
            ${list.map(d => `<option value="${escH(d.kode)}">${escH(d.kode)} — ${escH((d.poNames && d.poNames.length) ? d.poNames.join(', ') : d.produk)} (${{ pending: 'Belum dibayar', dp: 'DP', ditolak: 'Dibatalkan' }[d.pay || 'pending'] || (d.resi ? 'Dikirim' : 'Lunas')})</option>`).join('')}
        </select>
    </div>
    <div id="pantauDetail"></div>`;
}
// Satu kolom input: ID Order / Email / Nomor HP
function klasifikasiPantau(v) {
    v = String(v || '').trim();
    if (v.includes('@')) return { email: v };
    if (/[A-Za-z]/.test(v) && v.includes('-')) return { kode: v };
    if (/^[\d+\s().-]{6,}$/.test(v)) return { hp: v };
    return { kode: v };
}
async function cekPantau() {
    const val = document.getElementById('pantauInput').value.trim();
    const out = document.getElementById('pantauResult');
    if (!val) return triggerAlert('ISI ID ORDER / EMAIL / NO HP DULU!');
    const btn = document.getElementById('pantauBtn');
    btn.disabled = true; btn.innerText = 'MENCARI...';
    try {
        const { cariLacak, cariPelunasan } = await import('./firebase.js?v=20261231'), q = klasifikasiPantau(val);
        const [list, tagihan] = await Promise.all([cariLacak(q), cariPelunasan(q).catch(e => { console.error(e); return []; })]);
        list.forEach(d => { d.tagihan = tagihan.find(p => p.kode === d.kode); });
        // order DP lama yang belum punya data pelacakan tetap bisa dilunasi
        tagihan.filter(p => p.status !== 'pending' && !list.some(d => d.kode === p.kode)).forEach(p => list.push({ kode: p.kode, produk: p.produk, nama: p.nama, total: p.totalAkhir, dpNominal: p.dpNominal, sisa: p.sisa, pay: p.status === 'lunas' ? 'lunas' : 'dp', isPO: false, createdAt: p.createdAt, tagihan: p }));
        renderPantau(list);
    } catch (e) {
        console.error(e);
        out.innerHTML = '<div class="card-box"><span class="cap">Gagal memuat</span><p style="margin:8px 0 0;font-size:13px">Coba lagi sebentar lagi.</p></div>';
    }
    btn.disabled = false; btn.innerText = 'CEK PESANAN';
}
function lacakDariRiwayat(kode) {
    showPage('pantau');
    document.getElementById('pantauInput').value = kode;
    cekPantau();
}
window.cekPantau = cekPantau;
window.tampilPantau = tampilPantau;
window.lacakDariRiwayat = lacakDariRiwayat;


/* ================= PEMBAYARAN (MIDTRANS) =================
   Key Midtrans tidak ada di sini. Browser hanya bicara ke API pembayaran (payment-worker) yang memegang
   Server Key dari GitHub Secrets. Total & nominal DP dicek ulang di server. */
let paySettings = null;
const payState = { single: { mode: 'lunas', dp: 0 }, cart: { mode: 'lunas', dp: 0 } };
const resetPay = type => { payState[type] = { mode: 'lunas', dp: 0 }; };

async function loadPaySettings() {
    if (!paySettings) paySettings = await FBX.getPaymentSettings();
    return paySettings;
}
/* Minimal DP per produk: produk yang punya aturan sendiri dihitung sendiri, jumlahnya dijumlah.
   Produk yang ikut "pengaturan umum" dihitung pakai aturan umum (kalau semua ikut umum: sama seperti dulu).
   Rumus yang sama dipakai di payment-worker/worker.js -- ubah keduanya bersamaan. */
const dpMilikSendiri = i => !!(i && (i.dpMode === 'percent' || i.dpMode === 'nominal') && Number(i.dpValue) > 0);
function minDPType(type, total) {
    const arr = type === 'single'
        ? (cart.prod ? [{ harga: hargaItem(cart.prod, cart.addons), dpMode: cart.prod.dpMode, dpValue: cart.prod.dpValue }] : [])
        : cartItems.map(i => ({ harga: hargaItem(i.prod, i.addons), dpMode: i.prod.dpMode, dpValue: i.prod.dpValue }));
    const own = arr.filter(dpMilikSendiri), def = arr.filter(i => !dpMilikSendiri(i));
    if (!own.length) return FBX.hitungMinDP(total, paySettings);
    let min = own.reduce((a, i) => a + FBX.hitungMinDP(i.harga, { dpMode: i.dpMode, dpValue: i.dpValue }), 0);
    if (def.length) min += FBX.hitungMinDP(def.reduce((a, i) => a + i.harga, 0), paySettings);
    return min;
}
const totalBayar = type => Math.round(hitungTotalProduk(type) + ongkirSaatIni - nilaiDiskon);
const payDPBoleh = type => type === 'single'
    ? !!(cart.prod && cart.prod.dpAllowed !== 'no')
    : (cartItems.length > 0 && !cartItems.some(i => i.prod.dpAllowed === 'no'));   // satu item "tanpa DP" => seluruh keranjang wajib lunas

function infoBayar(type, total) {
    const st = payState[type];
    return st.mode === 'dp' ? { mode: 'dp', nominal: Math.round(st.dp) } : { mode: 'lunas', nominal: total };
}

function validasiPay(type) {
    if (!paySettings) return 'MEMUAT PENGATURAN BAYAR, COBA LAGI';
    const st = payState[type], total = totalBayar(type);
    if (!(total > 0)) return 'TOTAL PESANAN TIDAK VALID';
    if (st.mode === 'dp') {
        if (!payDPBoleh(type)) return 'PESANAN INI TIDAK BISA DP';
        const min = minDPType(type, total);
        if (!(min < total)) return 'DP TIDAK TERSEDIA, PILIH LUNAS';
        if (!st.dp) return 'TULIS NOMINAL DP DULU!';
        if (st.dp < min) return 'DP MINIMAL ' + formatRupiah(min) + '!';
        if (st.dp >= total) return 'DP HARUS KURANG DARI TOTAL';
    }
    return '';
}

async function renderPay(type) {
    const box = document.getElementById(type === 'single' ? 'payBox' : 'cartPayBox');
    if (!box) return;
    await loadPaySettings();
    const total = totalBayar(type), st = payState[type];
    const min = minDPType(type, total);
    const bisaDP = payDPBoleh(type) && min < total;
    if (!bisaDP) {   // hanya lunas: pilihan LUNAS / DP tidak ditampilkan
        st.mode = 'lunas'; st.dp = 0;
        box.innerHTML = `<span class="cap">Pembayaran</span>
            <div class="pay-single"><span>Bayar penuh (lunas)</span><b>${formatRupiah(total)}</b></div>
            <p class="pay-note">Metode pembayaran (QRIS, e-wallet, virtual account bank, dll) dipilih di langkah berikutnya.</p>`;
        return;
    }
    box.innerHTML = `<span class="cap">Pilihan pembayaran</span>
        <div class="pay-opts">
            <button type="button" class="pay-opt ${st.mode === 'lunas' ? 'on' : ''}" onclick="setPayMode('${type}','lunas')"><b>LUNAS</b><small>${formatRupiah(total)}</small></button>
            <button type="button" class="pay-opt ${st.mode === 'dp' ? 'on' : ''}" onclick="setPayMode('${type}','dp')"><b>DP</b><small>Min. ${formatRupiah(min)}</small></button>
        </div>
        ${st.mode === 'dp' ? `<div class="pay-dp input-group">
            <label for="payDp_${type}">Nominal DP</label>
            <input type="text" inputmode="numeric" id="payDp_${type}" autocomplete="off" placeholder="Tulis nominal DP, mis. ${min.toLocaleString('id-ID')}" value="${st.dp ? st.dp.toLocaleString('id-ID') : ''}" oninput="onPayDpInput('${type}', this)">
            <p class="pay-hint" id="payHint_${type}"></p>
        </div>` : ''}
        <p class="pay-note">Metode pembayaran (QRIS, e-wallet, virtual account bank, dll) dipilih di langkah berikutnya.</p>`;
    if (st.mode === 'dp') updatePayHint(type);
}

function updatePayHint(type) {
    const el = document.getElementById('payHint_' + type);
    if (!el) return;
    const total = totalBayar(type), min = minDPType(type, total), dp = payState[type].dp;
    let txt, err = false;
    if (!dp) txt = `DP minimal ${formatRupiah(min)}. Sisanya dilunasi nanti di menu Cek Pesanan.`;
    else if (dp < min) { txt = `Kurang dari DP minimal ${formatRupiah(min)}.`; err = true; }
    else if (dp >= total) { txt = 'DP harus kurang dari total. Mau bayar penuh? Pilih LUNAS.'; err = true; }
    else txt = `Bayar sekarang ${formatRupiah(dp)} · sisa ${formatRupiah(total - dp)} dilunasi di menu Cek Pesanan.`;
    el.textContent = txt;
    el.className = 'pay-hint' + (err ? ' err' : '');
}
function onPayDpInput(type, el) {
    const nom = Number(String(el.value).replace(/\D/g, '')) || 0;
    payState[type].dp = nom;
    el.value = nom ? nom.toLocaleString('id-ID') : '';
    updatePayHint(type);
}
function setPayMode(type, mode) {
    vibrate(20);
    payState[type].mode = mode === 'dp' ? 'dp' : 'lunas';
    renderPay(type);
}

/* ---- Snap ---- */
let payCfg = null, snapLoading = null, payWaitCtx = null, payRun = 0;
async function payApi(path, body) {
    const { PAYMENT_API } = await import('./payment-config.js?v=2');
    if (/GANTI/.test(PAYMENT_API)) throw new Error('Pembayaran online belum diaktifkan. Hubungi admin.');
    const opsi = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
    let r;
    for (let i = 0; i < 3; i++) {   // coba sampai 3x (koneksi HP / browser Instagram sering putus sesaat)
        const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 12000);
        try { r = await fetch(PAYMENT_API + path, { ...opsi, signal: ctrl.signal, cache: 'no-store' }); clearTimeout(t); break; }
        catch (e) {
            clearTimeout(t);
            if (i === 2) throw new Error('Tidak bisa terhubung ke server pembayaran. Cek koneksi, lalu tekan "lanjut bayar" lagi. Kalau dari Instagram, buka lewat Chrome.');
            await new Promise(res => setTimeout(res, 1200 * (i + 1)));
        }
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Server pembayaran sedang bermasalah.');
    return d;
}
function muatSnap(cfg) {
    if (window.snap) return Promise.resolve();
    if (!/^https:\/\/app(\.sandbox)?\.midtrans\.com\/snap\/snap\.js$/.test(String(cfg.snapJs || ''))) return Promise.reject(new Error('Alamat halaman pembayaran tidak dikenali. Hubungi admin.'));
    if (!snapLoading) snapLoading = new Promise((res, rej) => {
        const sc = document.createElement('script');
        const gagal = msg => { clearTimeout(t); snapLoading = null; sc.remove(); rej(new Error(msg)); };
        const t = setTimeout(() => gagal('Halaman pembayaran Midtrans terlalu lama dimuat.'), 15000);   // tanpa batas waktu, loading bisa berputar selamanya
        sc.src = cfg.snapJs; sc.setAttribute('data-client-key', cfg.clientKey);
        sc.onload = () => { clearTimeout(t); res(); };
        sc.onerror = () => gagal('Gagal memuat halaman pembayaran Midtrans.');
        document.head.appendChild(sc);
    });
    return snapLoading;
}
const halamanAktif = id => { const e = document.getElementById(id); return !!(e && e.classList.contains('active')); };

/* Loading khusus pembayaran (beda dari splash logo saat web pertama dibuka) */
function tampilLoadingBayar(teks) {
    let el = document.getElementById('payLoader');
    if (!el) {
        el = document.createElement('div');
        el.id = 'payLoader'; el.className = 'pay-loader';
        el.innerHTML = '<div class="pay-loader-box"><div class="pay-spin"></div><div class="pay-loader-t" id="payLoaderT"></div><div class="pay-loader-s">Jangan tutup halaman ini</div><div id="payLoaderFb" style="display:none;margin-top:12px;text-align:center"></div></div>';
        document.body.appendChild(el);
    }
    document.getElementById('payLoaderT').textContent = teks || 'Menyiapkan pembayaran…';
    el.classList.add('show');
}
function sembunyiLoadingBayar() {
    resetCadangan();
    const el = document.getElementById('payLoader');
    if (el) el.classList.remove('show');
}

/* ---- Cadangan bila halaman pembayaran Midtrans tidak terbuka ----
   Link "klik di sini" muncul bila loading terlalu lama (PAY_T.linkMs) atau bila popup Midtrans tidak selesai dimuat (PAY_T.popupMs).
   Alamat halaman Midtrans datang dari server pembayaran (redirectUrl) dan hanya diterima bila hostnya Midtrans resmi. */
const PAY_T = { linkMs: 7000, popupMs: 12000 };
const MID_HALAMAN = /^https:\/\/app(\.sandbox)?\.midtrans\.com\//;
let payFb = { url: '', coba: null, tutup: null, tampil: false }, payFbTimer = 0, popupWatch = 0, popupOnLoad = null, popupLoaded = false;

function urlHalamanMidtrans(d) { const u = String((d && d.redirectUrl) || ''); return MID_HALAMAN.test(u) ? u : ''; }
function jadwalCadangan(ms) { clearTimeout(payFbTimer); payFb.tampil = false; payFbTimer = setTimeout(() => { payFb.tampil = true; isiCadangan(); }, ms); }
function resetCadangan() {
    clearTimeout(payFbTimer); payFb.tampil = false;
    const fb = document.getElementById('payLoaderFb'); if (fb) { fb.style.display = 'none'; fb.textContent = ''; }
}
function isiCadangan() {
    const fb = document.getElementById('payLoaderFb'); if (!fb) return;
    fb.textContent = '';
    const baris = el => { el.style.cssText += ';display:block;margin:8px auto 0'; fb.appendChild(el); };
    if (payFb.url) {
        const a = document.createElement('a');
        a.href = payFb.url; a.rel = 'noopener'; a.textContent = 'Halaman pembayaran tidak terbuka? Klik di sini';
        a.style.cssText = 'font-weight:700;font-size:13px;text-decoration:underline;color:inherit';
        baris(a);
    }
    const tombol = (teks, fn) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = teks; b.onclick = fn;
        b.style.cssText = 'background:none;border:0;padding:4px 0;font:inherit;font-size:13px;text-decoration:underline;color:inherit;cursor:pointer';
        baris(b);
    };
    if (payFb.coba) tombol(payFb.url ? 'Coba muat ulang' : 'Terlalu lama? Coba lagi', payFb.coba);
    if (payFb.tutup) tombol('Batal', payFb.tutup);
    fb.style.display = 'block';
}
function tampilBarCadangan(url) {      // dipakai saat popup Midtrans macet: loader sudah ditutup, jadi link tampil melayang di atas popup
    if (!url || document.getElementById('payFbBar')) return;
    const b = document.createElement('div'); b.id = 'payFbBar';
    b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;background:#111;color:#fff;border-radius:12px;padding:12px 14px;font:600 13px/1.4 system-ui,sans-serif;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.4)';
    const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; a.textContent = 'Halaman pembayaran tidak terbuka? Klik di sini';
    a.style.cssText = 'color:#fff;text-decoration:underline';
    b.appendChild(a);
    if (payFb.tutup) {
        const t = document.createElement('button'); t.type = 'button'; t.textContent = 'Batal';
        t.style.cssText = 'display:block;width:auto;margin:8px auto 0;padding:2px 10px;background:none;border:0;box-shadow:none;color:#fff;font:inherit;opacity:.8;text-decoration:underline';
        t.onclick = () => { try { window.snap.hide(); } catch (e) { } stopAwasiPopup(); hapusBarCadangan(); payFb.tutup(); };
        b.appendChild(t);
    }
    document.body.appendChild(b);
}
function hapusBarCadangan() { const b = document.getElementById('payFbBar'); if (b) b.remove(); }
function stopAwasiPopup() { clearInterval(popupWatch); popupWatch = 0; if (popupOnLoad) { document.removeEventListener('load', popupOnLoad, true); popupOnLoad = null; } }
/* Awasi popup Snap: bila iframe Midtrans tidak selesai dimuat dalam PAY_T.popupMs, tampilkan link cadangan. aktif() = masih menunggu hasil bayar. */
function awasiPopup(url, aktif) {
    stopAwasiPopup(); hapusBarCadangan(); popupLoaded = false;
    popupOnLoad = e => { const t = e && e.target; if (t && t.tagName === 'IFRAME' && /midtrans\.com/.test(String(t.src || ''))) {
        popupLoaded = true; hapusBarCadangan(); resetCadangan();
        // Di HP popup menutup seluruh layar, jadi loading di bawahnya dibiarkan sampai popup ditutup. Di layar lebar toko ditampilkan lagi.
        if (window.innerWidth > 600) setTimeout(() => { if (aktif()) sembunyiLoadingBayar(); }, 1500);
    } };
    document.addEventListener('load', popupOnLoad, true);
    const mulai = Date.now();
    popupWatch = setInterval(() => {
        if (!aktif() || popupLoaded || Date.now() - mulai > 120000) { stopAwasiPopup(); return; }
        if (Date.now() - mulai > PAY_T.popupMs) tampilBarCadangan(url);
    }, 500);
}

// tahap 'F' = pembayaran awal (lunas / DP), 'P' = pelunasan sisa DP
async function mulaiBayar(kode, tahap) {
    tahap = tahap === 'P' ? 'P' : 'F';
    vibrate(30);
    ftrEv('bayar_buka', tahap);
    const run = ++payRun, batal = () => run !== payRun;    // "Coba lagi" / "Batal" membatalkan proses lama supaya tidak muncul dua popup
    payFb = {
        url: '', tampil: false,
        coba: () => { payRun++; sembunyiLoadingBayar(); mulaiBayar(kode, tahap); },
        tutup: () => { payRun++; sembunyiLoadingBayar(); tampilPayWait(kode, tahap); }
    };
    tampilLoadingBayar('Menyiapkan pembayaran…');
    jadwalCadangan(PAY_T.linkMs);
    if (DALAM_APLIKASI) return bayarHalamanPenuh(kode, tahap, batal);
    let selesai = false;
    const akhir = () => { selesai = true; stopAwasiPopup(); hapusBarCadangan(); sembunyiLoadingBayar(); };
    try {
        if (!payCfg) payCfg = await payApi('/config');
        if (batal()) return;
        const d = await payApi('/snap', { kode, tahap });             // token lebih dulu: tidak bergantung pada file snap.js
        if (batal()) return;
        payFb.url = urlHalamanMidtrans(d);
        if (payFb.tampil) isiCadangan();                               // link sudah bisa dipakai
        await muatSnap(payCfg);
        if (batal()) return;
        // Loading tetap terpasang di bawah popup: popup Midtrans masih bening beberapa detik, dan tanpa ini beranda terlihat kosong.
        tampilLoadingBayar('Membuka pembayaran…');
        resetCadangan();               // mulai dari sini jalan keluarnya bar di atas popup (awasiPopup), karena popup menutupi tombol di loading
        window.snap.pay(d.token, {
            onSuccess: () => { akhir(); selesaiBayar(kode, tahap, 'success'); },
            onPending: () => { akhir(); selesaiBayar(kode, tahap, 'pending'); },
            onError: () => { akhir(); tampilPayWait(kode, tahap, 'Pembayaran gagal diproses. Coba lagi atau pilih metode lain.'); },
            onClose: () => { if (!selesai) { akhir(); tampilPayWait(kode, tahap); } }
        });
        awasiPopup(payFb.url, () => !selesai && !batal());
    } catch (e) {
        console.error(e);
        if (batal()) return;
        if (payFb.url) {              // token sudah ada tetapi popup tidak bisa dimuat: loader tetap tampil beserta link ke halaman Midtrans
            tampilLoadingBayar('Halaman pembayaran belum bisa dibuka.');
            payFb.tampil = true; isiCadangan();
        } else {
            sembunyiLoadingBayar();
            tampilPayWait(kode, tahap, e.message || 'Gagal memulai pembayaran.');
        }
    }
}

// Browser dalam aplikasi: buka halaman Midtrans penuh (tanpa popup dan tanpa snap.js), lalu pembeli dipulangkan ke toko.
async function bayarHalamanPenuh(kode, tahap, batal) {
    try {
        const d = await payApi('/snap', { kode, tahap, halaman: true });
        if (batal()) return;
        payFb.url = urlHalamanMidtrans(d);
        if (!payFb.url) throw new Error('Alamat halaman pembayaran tidak dikenali. Hubungi admin.');
        if (payFb.tampil) isiCadangan();
        tulisSimpanan('sessionStorage', KUNCI_BAYAR, { kode, tahap });   // supaya tombol "kembali" di HP tetap bisa melanjutkan
        tampilLoadingBayar('Membuka halaman pembayaran…');
        await Promise.race([pesananDicatat, new Promise(res => setTimeout(res, 4000))]);   // pindah halaman membatalkan pencatatan yang belum selesai
        location.href = payFb.url;
    } catch (e) {
        console.error(e);
        if (batal()) return;
        sembunyiLoadingBayar();
        tampilPayWait(kode, tahap, e.message || 'Gagal memulai pembayaran.');
    }
}
// Pembeli pulang dari halaman Midtrans. Hasilnya ditanyakan ke server, bukan dibaca dari alamat.
async function pulangDariMidtrans({ kode, tahap }) {
    tulisSimpanan('sessionStorage', KUNCI_BAYAR, null);
    payRun++;
    tampilLoadingBayar('Mengecek pembayaran…');
    let trx = '';
    try { trx = (await payApi('/sync', { kode, tahap })).trx; } catch (e) { console.warn('sync:', e); }
    sembunyiLoadingBayar();
    if (trx === 'settlement' || trx === 'capture') selesaiBayar(kode, tahap, 'success');
    else if (trx === 'pending') selesaiBayar(kode, tahap, 'pending');
    else tampilPayWait(kode, tahap);
}
function lanjutkanSetelahPindah() {
    const pulang = pindahan.pulang || bacaSimpanan('sessionStorage', KUNCI_BAYAR);
    if (pulang && pulang.kode) pulangDariMidtrans(pulang);
    else if (pindahan.bayar) tampilPayWait(pindahan.bayar.kode, pindahan.bayar.tahap, `Pesanan ${pindahan.bayar.kode} sudah tersimpan. Lanjutkan pembayarannya di sini, tidak perlu pesan ulang.`);
    if (pindahan.petunjuk && DALAM_APLIKASI) tampilPetunjukBrowser(location.origin + '/');
    window.addEventListener('pageshow', e => {   // tombol kembali memulihkan halaman lama tanpa memuat ulang
        const b = e.persisted && bacaSimpanan('sessionStorage', KUNCI_BAYAR);
        if (b) pulangDariMidtrans(b);
    });
}

/* ---- Pindah ke Chrome / browser HP ---- */
function alamatPindahan(bayar) {
    const isi = {};
    let path = '/';
    if (bayar) isi.b = [bayar.kode, bayar.tahap];
    else {
        const aktif = document.querySelector('.page.active')?.id;
        if (cartItems.length) isi.k = cartItems.map(i => ({ id: i.id, pid: i.prod.id, acc: !!i.prod.acc, color: i.color, size: i.size, addons: i.addons || [] }));
        if (aktif === 'cartPage') path = CART_SLUGS.cartPage;
        if (aktif === 'detail' && cart.prod) {
            path = '/' + slugProduk(cart.prod);
            if (cart.color && cart.size) isi.s = { pid: cart.prod.id, color: cart.color, size: cart.size, addons: cart.addons || [] };
        }
    }
    return m => {
        const d = m ? { ...isi, m: 1 } : isi;
        return location.origin + path + (Object.keys(d).length ? '?pindah=' + encodeURIComponent(JSON.stringify(d)) : '');
    };
}
window.bukaLuar = (untukBayar) => {
    vibrate(30);
    const alamat = alamatPindahan(untukBayar ? payWaitCtx : null), url = alamat();
    // Android: intent resmi Chrome; tanpa Chrome, kembali ke sini dengan petunjuk manual. iPhone: hanya Instagram yang punya jalannya
    // (tidak resmi, bisa berubah), jadi petunjuk manual selalu muncul kalau halaman ini masih terlihat.
    const tujuan = DI_ANDROID
        ? `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(alamat(true))};end`
        : /Instagram/i.test(UA) ? 'instagram://extbrowser/?url=' + encodeURIComponent(url) : '';
    if (tujuan) location.href = tujuan;
    setTimeout(() => { if (document.visibilityState === 'visible') tampilPetunjukBrowser(url); }, tujuan ? 1800 : 0);
};
function tampilPetunjukBrowser(url) {
    let m = document.getElementById('bukaLuarModal');
    if (!m) {
        m = document.createElement('div');
        m.id = 'bukaLuarModal'; m.className = 'modal-overlay';
        m.innerHTML = `<div class="modal-card center">
            <h3 class="modal-title">Buka di browser</h3>
            <p class="modal-desc">Ketuk titik tiga di pojok atas layar, lalu pilih buka di browser. Atau salin link ini dan tempel di ${DI_ANDROID ? 'Chrome' : 'Safari'}.</p>
            <div class="modal-actions"><button type="button" class="btn-ghost" id="bukaLuarTutup">TUTUP</button><button type="button" id="bukaLuarSalin">SALIN LINK</button></div>
        </div>`;
        document.body.appendChild(m);
        document.getElementById('bukaLuarTutup').onclick = () => { m.style.display = 'none'; };
    }
    document.getElementById('bukaLuarSalin').onclick = async () => {
        let ok = false;
        try { await navigator.clipboard.writeText(url); ok = true; }
        catch (e) {   // browser dalam aplikasi sering menolak clipboard API
            const t = document.createElement('textarea'); t.value = url; t.style.cssText = 'position:fixed;opacity:0';
            document.body.appendChild(t); t.select();
            try { ok = document.execCommand('copy'); } catch (er) { }
            t.remove();
        }
        triggerAlert(ok ? 'LINK DISALIN!' : 'GAGAL MENYALIN, PAKAI TITIK TIGA');
    };
    m.style.display = 'flex';
}
// Kartu kecil yang ikut mengalir di halaman (tidak menempel), hanya di browser dalam aplikasi.
function pasangBukaLuar() {
    if (!DALAM_APLIKASI) return;
    const nama = DI_ANDROID ? 'CHROME' : 'BROWSER';
    const kartu = () => {
        const d = document.createElement('div');
        d.className = 'buka-luar';
        d.innerHTML = `<p>Bayar lebih lancar di ${DI_ANDROID ? 'Chrome' : 'browser HP'}. Pilihanmu ikut pindah.</p><button type="button" onclick="bukaLuar()">BUKA DI ${nama}</button>`;
        return d;
    };
    document.getElementById('homeProduk')?.append(kartu());
    document.querySelector('#detail .det-info')?.after(kartu());
    document.getElementById('cartCheckoutBtn')?.after(kartu());
    document.querySelector('#payWaitModal .modal-actions')?.insertAdjacentHTML('afterend', `<button type="button" class="link-btn buka-luar-bayar" onclick="bukaLuar(true)">Tidak bisa bayar di sini? Buka di ${DI_ANDROID ? 'Chrome' : 'browser HP'}</button>`);
}

async function selesaiBayar(kode, tahap, hasil) {
    try { await payApi('/sync', { kode, tahap }); } catch (e) { console.warn('sync:', e); }   // webhook tetap jalan; ini supaya status langsung terbarui
    ftrEv(hasil === 'success' ? 'bayar_ok' : 'bayar_tunggu', tahap);
    triggerAlert(hasil === 'success' ? 'PEMBAYARAN BERHASIL!' : 'MENUNGGU PEMBAYARAN. SELESAIKAN SEBELUM BATAS WAKTU.');
    if (halamanAktif('pantau')) { document.getElementById('pantauInput').value = kode; cekPantau(); }
    else { showPage('home'); if (tahap === 'F') setTimeout(() => tampilKodePelunasan(kode), 900); }
}

function tampilPayWait(kode, tahap, pesan) {
    payWaitCtx = { kode, tahap };
    const d = document.getElementById('payWaitDesc');
    if (d) d.textContent = pesan || (tahap === 'P'
        ? 'Pelunasan belum selesai. Kamu bisa lanjut sekarang atau nanti lewat menu Cek Pesanan.'
        : 'Pesananmu sudah tersimpan. Selesaikan pembayarannya sebelum batas waktu, kalau tidak pesanan dibatalkan otomatis. Bisa dilanjutkan lewat menu Cek Pesanan.');
    const m = document.getElementById('payWaitModal');
    if (m) m.style.display = 'flex';
}
function tutupPayWait() {
    vibrate(20);
    const m = document.getElementById('payWaitModal');
    if (m) m.style.display = 'none';
    const c = payWaitCtx; payWaitCtx = null;
    if (c && c.tahap === 'F' && !halamanAktif('pantau')) { showPage('home'); setTimeout(() => tampilKodePelunasan(c.kode), 400); }
}
function lanjutPayWait() {
    const c = payWaitCtx; if (!c) return;
    const m = document.getElementById('payWaitModal');
    if (m) m.style.display = 'none';
    payWaitCtx = null;
    mulaiBayar(c.kode, c.tahap);
}

window.setPayMode = setPayMode;
window.onPayDpInput = onPayDpInput;
window.mulaiBayar = mulaiBayar;
window.tutupPayWait = tutupPayWait;
window.lanjutPayWait = lanjutPayWait;
