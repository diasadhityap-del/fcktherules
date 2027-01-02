/* Menulis /katalog-meta.csv: daftar produk untuk katalog Meta (Facebook/Instagram).
   Pasang sekali di Commerce Manager > Sumber Data sebagai feed terjadwal: https://gloriam.id/katalog-meta.csv
   Isinya: semua Pre Order dan Ready. Produk yang pernah masuk lalu SOLD/ditutup tetap ditulis sebagai "out of stock".
   Kalau gagal membaca data, file lama TIDAK disentuh (supaya katalog tidak mendadak kosong).
   Dijalankan oleh .github/workflows/pratinjau-produk.yml. */
import fs from 'node:fs';
import path from 'node:path';
import { barisProduk, keCSV } from './katalog-meta-inti.mjs';
import { earlyDari, earlyJalan } from '../payment-worker/early.js';

const PROJECT = 'fvcktherules-store';
const API_KEY = 'AIzaSyCVL_C4opQiKC6fNG_Rw4l-519rQZICH58';   // kunci web publik (sama dengan firebase.js), bukan rahasia
const SITE = 'https://gloriam.id';
const FILE = path.join(process.cwd(), 'katalog-meta.csv');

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
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${koleksi}?pageSize=300&key=${API_KEY}${token ? '&pageToken=' + encodeURIComponent(token) : ''}`, { headers: { Referer: SITE + '/', Origin: SITE } });
    if (!r.ok) throw new Error(`${koleksi}: HTTP ${r.status}`);
    const j = await r.json();
    for (const d of j.documents || []) hasil.push({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, x]) => [k, nilai(x)])) });
    token = j.nextPageToken || '';
  } while (token);
  return hasil;
}

async function main() {
  const uji = process.env.KATALOG_FIXTURE ? JSON.parse(fs.readFileSync(process.env.KATALOG_FIXTURE, 'utf8')) : null;
  const produk = uji ? uji.produk : await baca('produk');
  const aksesoris = (uji ? uji.aksesoris : await baca('aksesoris')).map(a => ({ ...a, acc: true }));
  const stok = Object.fromEntries((uji ? uji.stok : await baca('stok')).map(s => [s.id, Number(s.qty) || 0]));
  const semua = [...produk, ...aksesoris];
  if (!semua.length) throw new Error('tidak ada produk terbaca');

  const lama = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '';
  const idLama = new Set(lama.split('\n').map(b => b.split(',')[0]));
  const hasil = [], catatan = [];
  for (const p of semua) {
    if (earlyJalan(earlyDari(p))) continue;   // early pre-order hanya di web, belum masuk katalog Instagram
    const { baris, masalah } = barisProduk(p, stok);
    const aktif = (p.badge === 'pre' || p.badge === 'ready') && !p.poClosed;
    if (masalah.length) { if (aktif) catatan.push(`${p.nama || p.id}: ${masalah.join(', ')}`); continue; }
    hasil.push(...baris.filter(b => aktif || idLama.has(b.id)));
  }
  const isi = keCSV(hasil);
  if (isi !== lama) fs.writeFileSync(FILE, isi);
  console.log(`Katalog Meta: ${hasil.length} varian.` + (catatan.length ? `\nBelum bisa masuk:\n- ${catatan.join('\n- ')}` : ''));
}
main().catch(e => { console.error('Katalog Meta gagal, file lama dipertahankan:', e.message); process.exit(1); });
