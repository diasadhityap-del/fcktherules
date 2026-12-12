# FTRS × KiriminAja — Sandbox UAT Record

**Tanggal:** 12 Desember 2026  
**Sistem:** Admin FuckTheRules → Shipping Sandbox Lab  
**Environment:** KiriminAja Developer Sandbox (tdev.kiriminaja.com)  
**Cloudflare Worker:** fucktherules-kiriminaja, deployed version 33  
**Repository:** diasadhityap-del/fcktherules  
**Batas keselamatan:** semua request pengiriman tetap di Sandbox; tidak ada order pelanggan Firestore yang disentuh dan Production tidak diaktifkan.

## Ringkasan keputusan

**Core shipping flow dan delivery webhook telah terbukti bekerja di Sandbox. UAT keseluruhan belum dapat ditandatangani lengkap** karena skenario retur, pembatalan, dan problem shipment belum berhasil dipicu secara langsung dari simulator, callback acknowledgement setelah perbaikan belum disimpan sebagai bukti screenshot terakhir, serta dokumen template UAT KiriminAja belum diisi/diunggah ulang.

Portal Developer KiriminAja menampilkan alur simulator standar: Create Order → Obtain AWB → Track → Finish. Alur itu telah diuji untuk pengiriman sampai tujuan. Pengujian retur/batal/problem untuk saat ini diuji pada level unit test Worker, bukan callback provider nyata.

## A. Bukti uji langsung di Sandbox

| ID | Skenario | Bukti aktual | Status |
|---|---|---|---|
| UAT-01 | Tes koneksi | Admin Sandbox menampilkan status koneksi Sandbox berhasil. | PASS |
| UAT-02 | Muat master data | 21 kurir, 6 grup layanan, 9 jadwal pickup. | PASS |
| UAT-03 | Pricing | SPX Economy / service type 3; simulator menampilkan biaya pengiriman Rp6.100 untuk order uji. | PASS |
| UAT-04 | Create shipment / pickup | Order FTRS-SBX-7057547772; pickup reference EPR-2111385248; satu paket eksperimen diterima Sandbox. | PASS |
| UAT-05 | AWB dan label | AWB MOCK-FTRS-SBX-7057547772; label PDF berhasil dibuka dan menampilkan QR/barcode, pengirim, penerima, layanan, serta detail paket. | PASS — mock Sandbox |
| UAT-06 | Tracking | Simulator menunjukkan status sampai tujuan. Admin menampilkan status paket diterima dengan kode 300 dan dua entri riwayat WEBHOOK setelah Worker v33. | PASS — browser evidence |
| UAT-07 | Callback registration | POST /api/mitra/set_callback menerima URL callback FTRS dan panel menampilkan teks callback berhasil diset. | PASS |
| UAT-08 | Callback delivery | Admin menerima shipped_packages untuk order FTRS-SBX-7057506595 dan dua event untuk FTRS-SBX-7057547772; diagnostik menunjukkan Authorization cocok dengan skema Bearer. | PASS — event diterima dan tersimpan |
| UAT-09 | Callback acknowledgement | Percobaan awal menampilkan success:false; Worker diperbaiki (Bearer parser dan success/error JSON envelope). Endpoint HTTP kini diuji otomatis untuk acknowledgement sukses, 401 tanpa/invalid Bearer, dan 400 JSON rusak. Bukti Callback response JSON dari simulator setelah perbaikan tetap perlu screenshot. | RETEST EVIDENCE PENDING |
| UAT-10 | Tracking + webhook merge | Worker menyatukan riwayat Tracking API dan event KV. Screenshot browser sebelumnya menampilkan 2 entri. Screenshot Admin terbaru setelah Worker v33 menunjukkan status penerima kode 300 dan dua entri WEBHOOK. Penggabungan sumber Tracking API + webhook belum dibuktikan ulang pada screenshot ini. | PASS — webhook v33; merge lintas sumber RETEST PENDING |
| UAT-11 | Integrasi Firestore order toko | Belum diaktifkan. Sandbox order ID tidak dipetakan otomatis ke order pelanggan. | NOT IN SCOPE / NOT RUN |

### Identitas order eksperimen

- Order ID utama: FTRS-SBX-7057547772
- Pickup reference: EPR-2111385248
- AWB: MOCK-FTRS-SBX-7057547772
- Kurir: SPX Economy
- Service type: 3
- Order simulator kedua: FTRS-SBX-7057506595
- AWB kedua: MOCK-FTRS-SBX-7057506595

Awalan MOCK- menandakan AWB simulasi. Nomor tersebut bukan resi kurir produksi.

## B. Cakupan callback yang diimplementasikan

| Callback method | Label UI | Kode normalisasi | Pengujian |
|---|---|---:|---|
| processed_packages | AWB diterbitkan | 105 | Unit test PASS |
| shipped_packages | Paket dijemput / diserahkan ke ekspedisi | 200 | Callback Sandbox langsung PASS |
| finished_packages | Paket diterima penerima | 300 | Callback Sandbox langsung PASS |
| returned_packages | Paket dalam proses retur | 400 | Unit test PASS; provider event belum dipicu |
| canceled_packages | Pengiriman dibatalkan | 900 | Unit test PASS; provider event belum dipicu |
| problem_packages | Masalah pengiriman | 500 | Unit test PASS; provider event belum dipicu |
| return_finished_packages | Retur selesai (legacy/deprecated) | 400 | Unit test PASS |

Kode status di atas adalah normalisasi internal berdasarkan method callback. Untuk status kurir terperinci, nilai dari Tracking API tetap dipertahankan sebagai data provider dan tidak disamakan tanpa mapping layanan kurir yang eksplisit.

## C. Uji otomatis Worker

Workflow GitHub Actions: https://github.com/diasadhityap-del/fcktherules/actions/runs/48958017482

**Hasil: 9 tests passed, 0 failed.**

Cakupan test:
1. Memetakan semua method lifecycle dan kode internal.
2. Menolak order ID di luar namespace FTRS-SBX-.
3. Menormalisasi beberapa item dalam satu payload.
4. Memprioritaskan timestamp event seperti finished_at daripada date.
5. Membuang callback retry yang sama walau waktu penerimaan berbeda.
6. Membuang callback retry ketika payload tidak menyediakan timestamp.
7. Mempertahankan perubahan reason pada event problem shipment sebagai update baru.
8. Memilih event terminal bila beberapa event memiliki timestamp yang sama.
9. Memilih event yang benar-benar lebih baru sebelum mempertimbangkan prioritas method.

Perintah lokal untuk mengulang test:

    cd kiriminaja-worker
    npm test

## D. Perbaikan Worker sampai versi 33

- Memperbaiki parsing header Authorization: Bearer ...
- Mengembalikan acknowledgement JSON success/error.
- Menyimpan diagnostik non-rahasia: header hadir/tidak, skema Bearer, kecocokan token, validitas JSON, method event, dan order ID Sandbox.
- Hanya menormalisasi order yang memakai namespace FTRS-SBX-.
- Menyimpan payload mentah dan timeline normalisasi pada KV EVENTS.
- Mendukung seluruh method lifecycle pada tabel B.
- Menggabungkan timeline webhook ke respons Tracking API.
- Memperbaiki kode historis finished_packages agar dibaca sebagai 300 meski entri lama sebelumnya tersimpan dengan kode yang salah.
- Memilih status terakhir berdasarkan waktu event; jika timestamp sama, method terminal menang atas status shipped.
- Menambah idempotensi untuk retry callback, termasuk payload tanpa timestamp.
- Mempertahankan perubahan reason pada event problem shipment sebagai update baru.

Binding versi aktif:
- EVENTS — KV namespace.
- KIRIMINAJA_API_KEY — secret text Sandbox.
- Tidak ada Production API Key yang dipasang pada Worker ini.

## E. Sisa verifikasi yang wajib sebelum UAT ditandatangani

1. Refresh Admin → Sandbox dan ulangi CEK TRACKING / AWB untuk FTRS-SBX-7057547772. Pastikan event finished_packages dibaca ulang dengan kode internal 300 dan status penerima.
2. Ulangi Simulate pada Developer Simulator setelah Worker v33, lalu simpan screenshot Callback response JSON yang menunjukkan acknowledgement berhasil.
3. Uji callback berulang untuk payload yang sama dan pastikan jumlah timeline tidak bertambah.
4. Minta/temukan alur simulator yang dapat memicu returned_packages, canceled_packages, dan problem_packages. Jangan mengarang callback provider dengan mengubah database secara manual.
5. Ambil screenshot dan raw JSON sebagai bukti untuk template UAT KiriminAja.
6. Upload ulang dokumen UAT pada portal Mitra API dan tunggu review KiriminAja.

## F. Batasan yang sengaja dipertahankan

- Tidak melakukan create shipment produksi.
- Tidak menyentuh order pelanggan di Firestore.
- Tidak mengubah status bayar atau status order toko.
- Tidak mengubah/menambahkan API Key Production.
- Tidak mengirim test fixture palsu ke callback provider.
- Callback URL adalah konfigurasi tunggal per akun; jangan diubah tanpa memahami dampaknya.

## Sign-off

**Status saat ini: CORE SANDBOX FLOW PASS / UAT FINAL PENDING.**

Pengujian langsung telah membuktikan koneksi/master data, pricing, create pickup, label PDF, tracking, callback registration, dan penerimaan event shipped_packages serta finished_packages. Enam belas uji otomatis Worker (sembilan unit dan tujuh HTTP integration) juga lulus. Pengujian provider langsung untuk retur, batal, problem shipment, retry callback nyata, dan bukti acknowledgement setelah perbaikan masih perlu dilengkapi sebelum menyatakan UAT lengkap atau meminta aktivasi Production.
