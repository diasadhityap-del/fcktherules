/* Inti pembuat katalog Meta (Facebook/Instagram). TANPA akses jaringan, jadi bisa dipakai di Node dan di browser.
   File ini ada di dua repo dan isinya HARUS sama:
   - web utama : tools/katalog-meta-inti.mjs  (link otomatis /katalog-meta.csv)
   - admin     : katalog-meta.js              (tombol unduh sheet) */
const SITE = 'https://fucktherules.my.id';
const BRAND = 'FVCKTHERULES';
export const KOLOM = ['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'additional_image_link', 'brand', 'item_group_id', 'color', 'size', 'gender', 'age_group'];

/* Produk yang sudah terlanjur masuk katalog lewat file manual: pakai ID yang sama supaya tidak dobel. JANGAN diubah. */
const ID_LAMA = { McJHKQRjDLxthfMe9d1e: { awalan: 'SC2', grup: 'SWEET-CHAOS-B2' } };

const slugify = t => String(t).toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').trim();   // sama dengan script.js
const stokId = (pid, w, s) => `${pid}__${String(w ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}__${String(s ?? '').trim().toUpperCase()}`;
const angka = v => Number(String(v ?? '').replace(/\D/g, '') || 0);
const pecah = t => [...new Set(String(t || '').split('/').map(x => x.trim()).filter(Boolean))];
const kode = t => String(t).trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
const jpg = (u, atur) => /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/v\d/.test(u)
  ? u.replace('/image/upload/', `/image/upload/${atur}/`).replace(/\.(png|webp|gif)$/i, '.jpg') : u;

/* Meta minta teks polos, tanpa HTML dan tanpa link. */
function deskripsi(p, po) {
  const bersih = String(p.specs || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&')
    .split('\n').map(b => b.trim()).filter(b => b && !/fucktherules\.my\.id|https?:\/\//i.test(b))
    .join(' ').replace(/fuck\s+the\s+rules/gi, BRAND);
  const dp = String(p.dpAllowed) === 'yes' && p.dpMode === 'nominal' && angka(p.dpValue) ? ` Bisa DP mulai Rp${angka(p.dpValue).toLocaleString('id-ID')}.` : '';
  return (bersih || `${p.nama} dari ${BRAND}.${po ? ' Pre-order.' : ''}${dp}`).slice(0, 5000);
}

/* produk: dokumen "produk"/"aksesoris" (aksesoris diberi acc:true). stok: { idVarian: qty }.
   Hasil: { baris, masalah }. "masalah" terisi = produk ini tidak bisa masuk katalog. */
export function barisProduk(p, stok = {}) {
  const nama = String(p.nama || '').trim(), slug = slugify(nama), harga = angka(p.harga), masalah = [];
  if (!slug) masalah.push('nama kosong');
  if (!harga) masalah.push('harga kosong');
  if (!/^https:\/\//.test(p.thumbnail || '')) masalah.push('foto utama kosong');
  const warna = p.acc ? [''] : pecah(p.warna), ukuran = p.acc ? [''] : pecah(p.stok);
  if (!warna.length) masalah.push('warna kosong');
  const dilacak = Object.keys(stok).some(k => k.startsWith(p.id + '__'));
  /* ukuran di produk READY dihapus sendiri oleh admin saat habis, jadi varian juga diambil dari data stok */
  const urut = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
  const semuaUkuran = p.acc ? [''] : [...new Set([...ukuran, ...(dilacak ? urut.filter(s => warna.some(w => stokId(p.id, w, s) in stok)) : [])])];
  if (!semuaUkuran.length) masalah.push('ukuran kosong');
  if (masalah.length) return { baris: [], masalah };

  const po = p.badge === 'pre', tutup = p.badge === 'sold' || !!p.poClosed, lama = ID_LAMA[p.id];
  const jenis = p.acc || /kaos|t-?shirt|long\s*sle/i.test(nama) ? '' : ' T-Shirt';
  const galeri = (Array.isArray(p.details) ? p.details : []).filter(u => /^https:\/\/[^\s,;|]+$/.test(u)).slice(0, 10).map(u => jpg(u, 'b_white/f_jpg'));
  const baris = [];
  for (const w of warna) for (const s of semuaUkuran) {
    /* aturan stok sama dengan web: Pre Order tidak dibatasi kecuali ada data stok */
    const habis = tutup || (dilacak ? !(Number(stok[stokId(p.id, p.acc ? '-' : w, p.acc ? '-' : s)]) > 0) : false);
    baris.push({
      id: [lama ? lama.awalan : p.id, kode(w), kode(s)].filter(Boolean).join('-'),
      title: `${nama}${jenis}${w ? ' ' + w : ''}${po ? ' (Pre-Order)' : ''}`,
      description: deskripsi(p, po),
      availability: habis ? 'out of stock' : 'in stock',
      condition: 'new',
      price: `${harga}.00 IDR`,
      link: `${SITE}/${slug}`,
      image_link: jpg(p.thumbnail, 'c_limit,w_1200,b_white,f_jpg,q_auto:eco'),
      additional_image_link: galeri.join(','),
      brand: BRAND,
      item_group_id: lama ? lama.grup : p.id,
      color: w, size: s, gender: 'unisex', age_group: 'adult'
    });
  }
  return { baris, masalah };
}

const sel = v => /[",\n\r]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
export const keCSV = baris => [KOLOM, ...baris.map(b => KOLOM.map(k => b[k] ?? ''))].map(r => r.map(sel).join(',')).join('\n') + '\n';
