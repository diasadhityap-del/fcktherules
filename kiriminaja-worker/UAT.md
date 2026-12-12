# FTRS × KiriminAja — Sandbox UAT Record

**Tanggal pembaruan:** 12 Desember 2026  
**Sistem:** Admin FuckTheRules → Shipping Sandbox Lab  
**Environment:** KiriminAja Developer Sandbox (tdev.kiriminaja.com)  
**Cloudflare Worker:** fucktherules-kiriminaja  
**Repository:** diasadhityap-del/fcktherules  
**Batas keselamatan:** semua request pengiriman tetap di Sandbox; tidak ada order pelanggan Firestore yang disentuh dan Production tidak diaktifkan.

## Ringkasan keputusan

**Tiga skenario lifecycle pengiriman kini telah dibuktikan langsung melalui Developer Simulator dan diterima Admin Sandbox:** delivered, returned to sender, dan cancelled. Callback untuk ketiga skenario tampil pada timeline Admin dengan dua event per paket. Core shipping flow, label, tracking, callback registration, dan penyimpanan event sudah memiliki bukti.

**UAT final tetap pending** untuk uji idempotensi callback retry nyata, bukti gabungan Tracking API + webhook pada satu tampilan, pengujian problem shipment langsung (bila simulator menyediakan), serta pengisian dan pengunggahan ulang template UAT resmi KiriminAja. Acknowledgement callback delivered dan RTS kini juga sudah dibuktikan langsung dari Developer Simulator.

Semua AWB berawalan `MOCK-` adalah AWB simulasi, bukan resi kurir produksi.

## A. Bukti uji langsung di Sandbox

| ID | Skenario | Bukti aktual | Status |
|---|---|---|---|
| UAT-01 | Tes koneksi | Admin Sandbox menampilkan status koneksi Sandbox berhasil. | PASS |
| UAT-02 | Muat master data | 21 kurir, 6 grup layanan, 9 jadwal pickup. | PASS |
| UAT-03 | Pricing | SPX Economy / service type 3; biaya pengiriman Rp6.100 untuk order uji. | PASS |
| UAT-04 | Create shipment / pickup | Order FTRS-SBX-7057547772; pickup reference EPR-2111385248; satu paket eksperimen diterima Sandbox. | PASS |
| UAT-05 | AWB dan label | AWB MOCK-FTRS-SBX-7057547772; label PDF berhasil dibuka dan menampilkan QR/barcode, pengirim, penerima, layanan, serta detail paket. | PASS — mock Sandbox |
| UAT-06 | Tracking delivered | FTRS-SBX-7057547772 tampil diterima penerima, kode 300; timeline Admin berisi shipped_packages dan finished_packages. | PASS — bukti screenshot Admin |
| UAT-07 | Callback registration | POST /api/mitra/set_callback menerima URL callback FTRS dan panel menampilkan callback berhasil diset. | PASS |
| UAT-08 | Callback delivered | FTRS-SBX-7057547772 menerima 2 event: shipped_packages dan finished_packages. | PASS — bukti screenshot Admin |
| UAT-09 | Callback returned / RTS | FTRS-SBX-7057506595 tampil dalam proses retur, kode 400; timeline berisi shipped_packages dan returned_packages. | PASS — bukti screenshot Admin |
| UAT-10 | Callback cancelled | FTRS-SBX-7068587921 tampil pengiriman dibatalkan, kode 900; timeline berisi processed_packages dan canceled_packages. Callback request memakai method canceled_packages; Callback response JSON membalas `success: true` dengan error id/message kosong. | PASS — bukti screenshot Admin + acknowledgement |
| UAT-11 | Callback acknowledgement | Developer Simulator menampilkan Callback response JSON `success: true` dengan error id/message kosong untuk delivered (FTRS-SBX-7057547772, method finished_packages), RTS (FTRS-SBX-7057506595, method returned_packages), dan cancelled (FTRS-SBX-7068587921, method canceled_packages). Payload delivered bertanggal 2026-12-12T13:39:09Z; payload RTS 2026-12-12T13:38:30Z; payload cancelled 2026-12-12T16:43:10Z. | PASS — ketiga skenario; bukti respons langsung dari Developer Simulator |
| UAT-12 | Tracking + webhook merge | Screenshot Admin Sandbox untuk delivered (FTRS-SBX-7057547772), RTS (FTRS-SBX-7057506595), dan cancelled (FTRS-SBX-7068587921) masing-masing menampilkan ringkasan Tracking API, riwayat tracking, dan EVENT WEBHOOK KIRIMINAJA pada satu tampilan. | PASS — bukti screenshot Admin untuk ketiga skenario |
| UAT-13 | Callback retry / idempotensi | Unit test memeriksa deduplikasi retry. Pengiriman ulang callback nyata dan pembuktian jumlah timeline tidak bertambah belum dilakukan. | RETEST EVIDENCE PENDING |
| UAT-14 | Problem shipment | Normalisasi method problem_packages tersedia dan diuji otomatis. Callback provider langsung belum dibuktikan. | NOT RUN — menunggu dukungan simulator |
| UAT-15 | Integrasi Firestore order toko | Sandbox order ID tidak dipetakan otomatis ke order pelanggan. Tidak ada order pelanggan yang disentuh. | NOT IN SCOPE / NOT RUN |

### Identitas tiga order eksperimen

| Skenario | Order ID | AWB | Kurir / layanan | Hasil |
|---|---|---|---|---|
| Delivered | FTRS-SBX-7057547772 | MOCK-FTRS-SBX-7057547772 | SPX Economy / 3 | Diterima penerima, kode 300 |
| Returned / RTS | FTRS-SBX-7057506595 | MOCK-FTRS-SBX-7057506595 | SPX Economy / 3 | Dalam proses retur, kode 400 |
| Cancelled | FTRS-SBX-7068587921 | MOCK-FTRS-SBX-7068587921 | SPX Standard / 1 | Pengiriman dibatalkan, kode 900 |

Ketiga order menampilkan dua entri event webhook di Admin. Untuk delivered: shipped_packages + finished_packages. Untuk RTS: shipped_packages + returned_packages. Untuk cancelled: processed_packages + canceled_packages.

## B. Cakupan callback yang diimplementasikan

| Callback method | Label UI | Kode normalisasi | Pengujian |
|---|---|---:|---|
| processed_packages | AWB diterbitkan | 105 | Unit test PASS; terlihat pada callback paket cancelled |
| shipped_packages | Paket dijemput / diserahkan ke ekspedisi | 200 | Callback Sandbox langsung PASS |
| finished_packages | Paket diterima penerima | 300 | Callback Sandbox langsung PASS |
| returned_packages | Paket dalam proses retur | 400 | Callback Sandbox langsung PASS |
| canceled_packages | Pengiriman dibatalkan | 900 | Callback Sandbox langsung PASS |
| problem_packages | Masalah pengiriman | 500 | Unit test PASS; provider event belum dipicu |
| return_finished_packages | Retur selesai (event legacy) | 400 | Unit test PASS |

Kode status di atas adalah normalisasi internal berdasarkan method callback. Untuk status kurir terperinci, nilai dari Tracking API tetap dipertahankan sebagai data provider dan tidak disamakan tanpa mapping layanan kurir yang eksplisit.

## C. Uji otomatis Worker

Workflow GitHub Actions yang tercatat pada pengujian sebelumnya: https://github.com/diasadhityap-del/fcktherules/actions/runs/48958017482

**Hasil terbaru: 9 unit tests passed dan 9 HTTP integration tests passed (18 total), pada workflow run 48960010074.** Dua HTTP integration test tambahan membuktikan retry callback tanpa timestamp tidak menggandakan timeline dan dedicated webhook Bearer secret diterima. Jalankan ulang workflow setelah perubahan berikutnya sebelum menandatangani UAT final.

Cakupan test yang tercatat:
1. Memetakan semua method lifecycle dan kode internal.
2. Menolak order ID di luar namespace FTRS-SBX-.
3. Menormalisasi beberapa item dalam satu payload.
4. Memprioritaskan timestamp event seperti finished_at daripada date.
5. Membuang callback retry yang sama walau waktu penerimaan berbeda.
6. Membuang callback retry ketika payload tidak menyediakan timestamp.
7. Mempertahankan perubahan reason pada event problem shipment sebagai update baru.
8. Memilih event terminal bila beberapa event memiliki timestamp yang sama.
9. Memilih event yang benar-benar lebih baru sebelum mempertimbangkan prioritas method.
10. HTTP acknowledgement sukses, 401 tanpa/invalid Bearer, dan 400 untuk JSON rusak.
11. Retry callback tanpa timestamp provider tetap idempotent pada timeline.
12. Dedicated KIRIMINAJA_WEBHOOK_SECRET diterima sebagai Bearer credential terpisah dari API key.

Perintah lokal untuk mengulang test:

    cd kiriminaja-worker
    npm test

## D. Perbaikan Worker yang telah tercatat

- Memperbaiki parsing header Authorization: Bearer ...
- Mengembalikan acknowledgement JSON success/error.
- Menyimpan diagnostik non-rahasia: header hadir/tidak, skema Bearer, kecocokan token, validitas JSON, method event, dan order ID Sandbox.
- Hanya menormalisasi order yang memakai namespace FTRS-SBX-.
- Menyimpan payload mentah dan timeline normalisasi pada KV EVENTS.
- Mendukung seluruh method lifecycle pada tabel B.
- Menggabungkan timeline webhook ke respons Tracking API.
- Memperbaiki kode historis finished_packages agar dibaca sebagai 300.
- Memilih status terakhir berdasarkan waktu event; jika timestamp sama, method terminal menang atas status shipped.
- Menambah idempotensi untuk retry callback, termasuk payload tanpa timestamp.
- Mempertahankan perubahan reason pada event problem shipment sebagai update baru.

Binding yang tercatat:
- EVENTS — KV namespace.
- KIRIMINAJA_API_KEY — secret text Sandbox.
- Tidak ada Production API Key yang dipasang pada Worker ini.

## E. Sisa verifikasi wajib sebelum UAT ditandatangani

1. ~~Simpan bukti acknowledgement sukses untuk delivered dan RTS.~~ PASS: ketiga skenario delivered, RTS, dan cancelled menampilkan `success: true` dari Developer Simulator.
2. Uji callback retry untuk payload yang sama dan pastikan jumlah timeline tidak bertambah.
3. ~~Refresh Admin → Sandbox dan simpan bukti Tracking API + webhook merge untuk setiap order.~~ PASS — screenshot ketiga order telah diperiksa; ringkasan tracking dan timeline webhook tampil bersama.
4. Cari apakah simulator menyediakan problem_packages; jika tidak, dokumentasikan sebagai tidak tersedia dan jangan membuat event provider palsu.
5. Ambil screenshot dan raw JSON untuk koneksi, master data, pricing, create shipment, AWB/label, tracking, callback registration, delivered, RTS, cancelled, dan acknowledgement.
6. Lengkapi template dokumen UAT resmi KiriminAja dan upload ulang pada portal Mitra API.
7. Tunggu review KiriminAja sebelum meminta aktivasi Production.

## F. Batasan keselamatan

- Tidak melakukan create shipment produksi.
- Tidak menyentuh order pelanggan di Firestore.
- Tidak mengubah status bayar atau status order toko.
- Tidak mengubah/menambahkan API Key Production.
- Tidak mengirim test fixture palsu ke callback provider.
- Callback URL adalah konfigurasi tunggal per akun; jangan diubah tanpa memahami dampaknya.
- Jangan memasukkan AWB MOCK ke data resi pelanggan aktif.

## Sign-off

**Status saat ini: CORE SANDBOX FLOW PASS / UAT FINAL PENDING. Automated tests: 18/18 PASS (GitHub Actions run 48960235700: success). Callback acknowledgement langsung: delivered + RTS + cancelled PASS. Tracking + webhook merge: ketiga skenario PASS berdasarkan screenshot Admin.**

Bukti langsung kini mencakup tiga skenario lifecycle: delivered, returned/RTS, dan cancelled, masing-masing dengan dua event webhook yang tampil pada Admin Sandbox. Ketiga screenshot Admin menampilkan ringkasan Tracking API dan timeline webhook bersama; acknowledgement callback `success: true` juga telah terlihat pada Developer Simulator untuk ketiganya. Koneksi/master data, pricing, create pickup, label PDF, tracking, dan callback registration memiliki bukti. UAT final masih menunggu pengujian retry callback nyata, problem shipment bila tersedia di simulator, dan upload template UAT resmi KiriminAja.
