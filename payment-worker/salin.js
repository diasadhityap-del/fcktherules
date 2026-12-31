/* Penggabungan toko: menyalin seluruh isi database Gloriam lama (gloriam-store) ke database toko ini, dengan ID dokumen yang sama.
   Hanya menyalin. Database lama tidak pernah diubah, dan dokumen yang sudah ada di sini tidak pernah ditimpa.
   Jalan pertama menyalin semuanya. Sesudah itu hanya dokumen yang dibuat setelah salinan terakhir (pesanan dari halaman web lama
   yang masih terbuka), supaya yang sengaja dihapus admin tidak muncul lagi. Catatannya di settings/salinGloriam, yang bisa dibaca umum, jadi isinya hanya jumlah total. */
const CATATAN = 'settings/salinGloriam', PER_BACA = 300;   // batas Firestore 500 tulisan sekali kirim

const angka = v => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const teks = f => f && (f.stringValue ?? f.integerValue ?? f.doubleValue);
const str = v => ({ stringValue: v }), int = v => ({ integerValue: String(v) });

/* Pesanan web Gloriam yang paling lama bentuknya lain: status 'approved', total di `harga`, DP di `dp`, tanpa ID pesanan.
   Diterjemahkan ke bentuk toko ini. Isi aslinya disimpan di `asli`, dan `lama: true` membuat admin tidak menganggapnya belum dikirim. */
export function rapikanPesanan(f) {
  const r = { ...f, asalToko: str('gloriam') }, asli = {};
  const ubah = (k, v) => { if (f[k]) asli[k] = f[k]; r[k] = v; };
  if (!f.createdAt || !f.createdAt.stringValue) ubah('createdAt', str(f.createdAt && f.createdAt.timestampValue ? new Date(f.createdAt.timestampValue).toISOString() : new Date(0).toISOString()));
  if (!teks(f.totalAkhir) && !teks(f.hargaKaos) && f.harga) ubah('totalAkhir', int(angka(teks(f.harga))));
  if (!teks(f.orderNo) && !teks(f.kodePelunasan)) {
    r.lama = { booleanValue: true };
    if (!f.isPO || !('booleanValue' in f.isPO)) ubah('isPO', { booleanValue: false });
  }
  if (teks(f.status) === 'approved') {
    const total = angka(teks(r.totalAkhir)) || angka(teks(r.hargaKaos)), dp = angka(teks(f.dp)), cicil = teks(f.tipeBayar) === 'dp' && dp > 0 && dp < total;
    ubah('status', str(cicil ? 'dp' : 'lunas'));
    if (cicil) { ubah('dpNominal', int(dp)); ubah('sisaBayar', int(total - dp)); }
  }
  if (Object.keys(asli).length) r.asli = { mapValue: { fields: asli } };
  return r;
}

/* api = fungsi Firestore dari worker.js. asal = env database Gloriam lama, env = database toko ini. */
export async function salinGloriam(asal, env, { fsFetch, fsBase, fsName, getDocRaw, commit, wUpdate }) {
  const catatan = (await getDocRaw(env, CATATAN))?.data, sejak = catatan ? Date.parse(catatan.sampai) : 0;
  const mulai = new Date(Date.now() - 60000).toISOString();   // mundur semenit: dokumen yang lahir saat menyalin ikut putaran berikutnya
  const jumlah = { disalin: 0, sudahAda: 0, gagal: 0 }, rinci = {}, sudahAda = [];
  let terakhir = null;
  for (;;) {
    // tanpa collectionId = semua koleksi dan subkoleksi, jadi tidak ada yang perlu disebut satu per satu
    const hasil = await fsFetch(asal, 'POST', `${fsBase(asal)}:runQuery`, { structuredQuery: {
      from: [{ allDescendants: true }], orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }], limit: PER_BACA,
      ...(terakhir ? { startAt: { values: [{ referenceValue: terakhir }], before: false } } : {})
    } });
    const dok = (hasil || []).filter(x => x.document).map(x => x.document);
    if (!dok.length) break;
    terakhir = dok[dok.length - 1].name;
    const baru = dok.filter(d => Date.parse(d.createTime) > sejak);
    if (baru.length) {
      const jalur = baru.map(d => d.name.split('/documents/')[1]);
      const r = await fsFetch(env, 'POST', `${fsBase(env)}:batchWrite`, { writes: baru.map((d, i) => ({
        update: { name: fsName(env, jalur[i]), fields: /^orders\/[^/]+$/.test(jalur[i]) ? rapikanPesanan(d.fields || {}) : d.fields || {} }, currentDocument: { exists: false }
      })) });
      r.status.forEach((s, i) => {
        const kol = jalur[i].split('/').filter((_, n) => n % 2 === 0).join('/');
        if (!s.code) { jumlah.disalin++; rinci[kol] = (rinci[kol] || 0) + 1; }
        else if (s.code === 6 || s.code === 9) { jumlah.sudahAda++; sudahAda.push(jalur[i]); }   // ALREADY_EXISTS, FAILED_PRECONDITION
        else { jumlah.gagal++; console.error('Salin Gloriam gagal:', kol, s.code); }
      });
    }
    if (dok.length < PER_BACA) break;
  }
  console.log('Salin Gloriam:', JSON.stringify({ ...jumlah, rinci }));   // hanya jumlah, tanpa data pelanggan
  // Ada yang gagal: batas waktu tidak dimajukan, putaran berikutnya mencoba lagi. Yang sudah masuk tidak dobel.
  if (!jumlah.gagal && (!catatan || jumlah.disalin)) await commit(env, [wUpdate(env, CATATAN, { sampai: mulai, ...(catatan ? {} : { ...jumlah, bentrok: sudahAda.filter(j => /^(settings|produk|aksesoris|stok|galeri|banners)\//.test(j)) }) })]);
  return jumlah;
}
