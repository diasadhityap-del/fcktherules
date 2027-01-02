/* Membuat halaman pratinjau per produk, supaya link produk (misal https://gloriam.id/sweet-chaos)
   tampil sebagai kartu produk (gambar, judul, harga, deskripsi) di WhatsApp, Instagram, Telegram, dan sejenisnya.
   Penyebabnya: pembaca pratinjau tidak menjalankan JavaScript, jadi mereka hanya membaca tag <meta> di HTML.
   Skrip ini membaca koleksi "produk" dan "aksesoris" (publik) lalu menulis /<slug>/index.html dari index.html
   dengan tag <meta> khusus produk tersebut. Pengunjung tetap mendapat toko yang sama (SPA membaca alamatnya).
   Dijalankan otomatis oleh .github/workflows/pratinjau-produk.yml. */
import fs from 'node:fs';
import path from 'node:path';
import { hargaSekarang, earlyDari, earlyPrivat } from '../payment-worker/early.js';

const PROJECT = 'fvcktherules-store';
const API_KEY = 'AIzaSyCVL_C4opQiKC6fNG_Rw4l-519rQZICH58';   // kunci web publik (sama dengan firebase.js), bukan rahasia
const SITE = 'https://gloriam.id';
const ROOT = process.cwd();
const MANIFEST = path.join(ROOT, '.pratinjau-produk.json');
const RESERVED = new Set(['', 'preorder', 'katalog', 'arsip', 'galeri', 'tentang', 'pantau', 'resi', 'pelunasan', 'keranjang', 'admin', 'journal', 'berita', 'diskusi', 'list', 'lineup', 'game', 'city', 'ai', 'jurnal', 'rail', 'web', 'tools', 'assets']);

/* sama persis dengan slugify() di script.js, agar alamatnya cocok dengan yang dibaca situs */
const slugify = t => String(t).toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').trim();
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const DESKRIPSI = 'Make a stand with pride';
/* gambar Cloudinary dikecilkan (lebar maks 1200, JPG, ukuran file kecil) TANPA mengubah rasio/bentuk foto aslinya.
   Foto PNG asli terlalu besar untuk WhatsApp, makanya WA jatuh ke ikon situs. */
const kecil = u => /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(u) && !/\/upload\/[^/]*(w_\d|f_jpg)/.test(u)
  ? u.replace('/image/upload/', '/image/upload/c_limit,w_1200,b_white,f_jpg,q_auto:eco/').replace(/\.(png|webp|gif)(\?.*)?$/i, '.jpg') : u;
const rupiah = v => 'Rp' + Number(String(v).replace(/\D/g, '') || 0).toLocaleString('id-ID');

/* ---- baca Firestore lewat REST ---- */
function nilai(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(nilai);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, nilai(x)]));
  return null;
}
async function baca(koleksi) {
  const hasil = []; let token = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${koleksi}?pageSize=300&key=${API_KEY}${token ? '&pageToken=' + encodeURIComponent(token) : ''}`;
    const r = await fetch(url, { headers: { Referer: SITE + '/', Origin: SITE } });
    if (!r.ok) throw new Error(`${koleksi}: HTTP ${r.status}` + (r.status === 403 ? ' (kunci API dibatasi? tambahkan gloriam.id dan *.github.io pada pembatasan referrer, atau hapus pembatasan)' : ''));
    const j = await r.json();
    for (const d of j.documents || []) hasil.push({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, x]) => [k, nilai(x)])) });
    token = j.nextPageToken || '';
  } while (token);
  return hasil;
}

/* ---- isi pratinjau ---- */
function setMeta(html, attr, nama, isi) {
  const re = new RegExp(`(<meta\\s+${attr}="${nama.replace(/[:.]/g, '\\$&')}"\\s+content=")[^"]*(")`);
  return re.test(html) ? html.replace(re, `$1${esc(isi)}$2`) : html.replace('</head>', `<meta ${attr}="${nama}" content="${esc(isi)}">\n</head>`);
}
function bangun(templat, p, slug) {
  const url = `${SITE}/${slug}`, judulTab = `${p.nama} | Gloriam`;
  const gambar = /^https:\/\//.test(p.thumbnail || '') ? kecil(p.thumbnail) : `${SITE}/og-default.jpg`;
  let h = templat.replace('src="ftr-track.js"', 'src="/ftr-track.js"');   // alamat relatif akan rusak di /<slug>/
  h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(judulTab)}</title>`);
  h = h.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${esc(url)}$2`);
  /* kartu pratinjau: judul = nama produk, deskripsi = DESKRIPSI (sama di IG, WA, Telegram, dll). Deskripsi lama dibuang lalu ditulis ulang. */
  h = h.replace(/\s*<meta\s+(?:property="og:description"|name="twitter:description"|name="description")[^>]*>/g, '');
  for (const [attr, nama, isi] of [
    ['property', 'og:title', p.nama], ['property', 'og:image', gambar], ['property', 'og:image:alt', p.nama],
    ['property', 'og:url', url + '/'], ['property', 'og:type', 'product'],
    ['property', 'og:description', DESKRIPSI], ['name', 'description', ringkas(p, merek(templat))],
    ['name', 'twitter:title', p.nama], ['name', 'twitter:description', DESKRIPSI], ['name', 'twitter:image', gambar]
  ]) h = setMeta(h, attr, nama, isi);
  h = h.replace(/<meta property="og:image:(width|height)"[^>]*>\s*/g, '');     // ukuran gambar default tidak berlaku untuk gambar produk
  h = h.replace(`href="${esc(url)}"`, `href="${esc(url)}/"`);   // canonical pakai garis miring: tanpa itu GitHub Pages mengalihkan (301)
  h = h.replace('</head>', `<meta property="product:price:amount" content="${esc(String(p.harga || '').replace(/\D/g, ''))}">\n<meta property="product:price:currency" content="IDR">\n<script type="application/ld+json">${dataProduk(p, url + '/', gambar, merek(templat))}</script>\n</head>`);
  return h;
}

/* ---- untuk Google ---- */
const merek = html => html.match(/property="og:site_name" content="([^"]*)"/)[1];
const polos = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\\n|\s+/g, ' ').replace(/ {2,}/g, ' ').trim();
const ringkas = (p, toko) => {
  const s = `${p.nama.trim()} dari ${toko}, ${rupiah(p.harga)}.${p.warna ? ` Warna ${String(p.warna).split('/').join(', ')}.` : ''} ${polos(p.specs)}`.trim();
  return s.length > 160 ? s.slice(0, 157).replace(/\s+\S*$/, '') + '...' : s;
};
const STOK = { pre: 'PreOrder', ready: 'InStock', sold: 'SoldOut' };
const dataProduk = (p, url, image, toko) => JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', name: p.nama.trim(), image, url, description: ringkas(p, toko), brand: { '@type': 'Brand', name: toko },
  offers: { '@type': 'Offer', url, priceCurrency: 'IDR', price: Number(String(p.harga || '').replace(/\D/g, '')), availability: STOK[p.badge] && 'https://schema.org/' + STOK[p.badge] }
}).replace(/</g, '\\u003c');

/* Halaman menu (/katalog/, /tentang/, ...) harus punya file sendiri. Tanpa itu GitHub Pages menjawab 404 dan Google tidak mencatatnya.
   Judul dan deskripsinya diambil dari META di script.js. */
function halamanMenu(templat) {
  const meta = new Function(`return ${fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8').match(/const META = (\{[\s\S]*?\n\});/)[1]}`)();
  return Object.entries(meta).filter(([id]) => id !== 'home' && id !== 'pantau' && templat.includes(`class="page" id="${id}"`)).map(([id, m]) => {
    let h = templat.replace('src="ftr-track.js"', 'src="/ftr-track.js"').replace(/<title>[^<]*<\/title>/, () => `<title>${esc(m.title)}</title>`)
      .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${SITE}/${id}/$2`);
    for (const [attr, nama, isi] of [['name', 'description', m.desc], ['property', 'og:title', m.title], ['property', 'og:description', m.desc],
      ['property', 'og:url', `${SITE}/${id}/`], ['name', 'twitter:title', m.title], ['name', 'twitter:description', m.desc]]) h = setMeta(h, attr, nama, isi);
    return [id, h];
  });
}
const petaSitus = alamat => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...alamat.map(a => a + '/')].map(a => `    <url><loc>${SITE}/${a}</loc></url>`).join('\n')}
</urlset>
`;

async function main() {
  const templat = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const fixture = process.env.PRATINJAU_FIXTURE;
  const semua = (fixture ? JSON.parse(fs.readFileSync(fixture, 'utf8')) : [...await baca('produk'), ...await baca('aksesoris')])
    .filter(p => !earlyPrivat(earlyDari(p)))   // early pre-order privat: tanpa halaman dan tidak masuk sitemap
    .map(p => ({ ...p, harga: hargaSekarang(p) }));   // harga early pre-order selama masih berjalan
  const lama = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : [];
  const dibuat = [], dilewati = [];
  const tulis = (slug, isi) => {
    const dir = path.join(ROOT, slug), file = path.join(dir, 'index.html');
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== isi) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, isi); }
    dibuat.push(slug);
  };
  for (const [id, isi] of halamanMenu(templat)) tulis(id, isi);

  for (const p of semua) {
    const slug = p.nama ? slugify(p.nama) : '';
    if (!/^[a-z0-9]+(-+[a-z0-9]+)*$/.test(slug) || RESERVED.has(slug)) { dilewati.push(`${p.nama || p.id}: nama tidak aman dijadikan alamat`); continue; }
    if (dibuat.includes(slug)) { dilewati.push(`${p.nama}: alamat kembar`); continue; }
    const dir = path.join(ROOT, slug);
    if (fs.existsSync(dir) && !lama.includes(slug)) { dilewati.push(`${p.nama}: /${slug} sudah dipakai file lain`); continue; }
    tulis(slug, bangun(templat, p, slug));
  }
  for (const slug of lama) {          // produk yang sudah dihapus: bersihkan halamannya
    if (dibuat.includes(slug) || !/^[a-z0-9-]+$/.test(slug)) continue;
    const dir = path.join(ROOT, slug);
    if (fs.existsSync(dir) && fs.readdirSync(dir).join() === 'index.html') fs.rmSync(dir, { recursive: true });
  }
  fs.writeFileSync(MANIFEST, JSON.stringify(dibuat.sort(), null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), petaSitus(dibuat));
  console.log(`Halaman dibuat: ${dibuat.length}.` + (dilewati.length ? `\nDilewati:\n- ${dilewati.join('\n- ')}` : ''));
}
main().catch(e => { console.error('Gagal:', e.message); process.exit(1); });
