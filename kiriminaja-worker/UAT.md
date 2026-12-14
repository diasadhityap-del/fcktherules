# FTRS × KiriminAja — Sandbox UAT Record

**Tanggal pembaruan:** 12 Desember 2026 (revisi Non-COD payment flow)  
**Sistem:** Admin FuckTheRules → Shipping Sandbox Lab  
**Environment:** KiriminAja Developer Sandbox (tdev.kiriminaja.com)  
**Cloudflare Worker:** fucktherules-kiriminaja  
**Repository:** diasadhityap-del/fcktherules  
**Batas keselamatan:** semua request pengiriman tetap di Sandbox; tidak ada order pelanggan Firestore yang disentuh dan Production tidak diaktifkan.

## Ringkasan keputusan

**Tiga skenario lifecycle pengiriman telah dibuktikan langsung melalui Developer Simulator dan diterima Admin Sandbox:** delivered, returned to sender, dan cancelled. Callback untuk ketiga skenario tampil pada timeline Admin dengan dua event per paket. Pada 12 Desember 2026, create **SPX Economy / Drop Off / COD** juga berhasil: order FTRS-SBX-7090069201 mendapat pickup number XID-7538683311 dan AWB simulasi MOCK-FTRS-SBX-7090069201; Tracking API menyatakan Menunggu Pickup (kode 105).

**UAT final tetap pending.** Jalur create Sandbox untuk SPX COD Drop Off kini terbukti berhasil, tetapi SPX Non-COD dan J&T EZ Non-COD sebelumnya masih gagal pada tahap create. Keberhasilan COD belum membuktikan jalur Non-COD berfungsi. AWB MOCK adalah data simulasi, bukan resi kurir produksi. Sisa lain: retry callback nyata, problem shipment langsung bila simulator menyediakan, dan pengisian/pengunggahan template UAT resmi.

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
| UAT-13 | Callback retry / idempotensi | Unit + HTTP integration test membuktikan callback identik yang dikirim dua kali mendapat HTTP 200 dan hanya menyimpan satu row timeline, termasuk payload tanpa timestamp. Redelivery nyata dari Developer Simulator masih belum dibuktikan. | AUTOMATED PASS / PROVIDER RETEST PENDING |
| UAT-14 | Problem shipment | Unit + HTTP integration test membuktikan handler menerima problem_packages dan menyimpan perubahan reason sebagai update baru. Callback problem_packages nyata dari Developer Simulator belum dibuktikan. | AUTOMATED PASS / PROVIDER EVENT PENDING |
| UAT-15 | Integrasi Firestore order toko | Sandbox order ID tidak dipetakan otomatis ke order pelanggan. Tidak ada order pelanggan yang disentuh. | NOT IN SCOPE / NOT RUN |
| UAT-16 | Create J&T EZ Non-COD Drop Off | Pricing J&T EZ tersedia dan drop-off didukung; pricing menunjukkan `force_insurance:true` dan nominal asuransi Rp300. Create Sandbox terakhir ditolak pada tahap create dengan `status:false`, `text: Terjadi Kesalahan dalam pembayaran paket`; saldo Sandbox terbaca Rp500.000. Worker kini memakai endpoint/payload sesuai SDK resmi, `package_type_id:1`, dan menerapkan asuransi wajib dari pricing. Retest provider masih diperlukan. | BLOCKED — RETEST REQUIRED |
| UAT-17 | Create SPX Economy Drop Off COD | 12 Desember 2026: create diterima untuk order `FTRS-SBX-7090069201`; pickup number `XID-7538683311`; AWB simulasi `MOCK-FTRS-SBX-7090069201`; ongkir Rp6.100; nilai COD Rp161.502; `drop:true`; tracking `Menunggu Pickup`, kode 105; webhook `processed_packages` diterima. Respons/panel menampilkan `payment_status: paid`; status ini dicatat sebagaimana dikembalikan provider, tetapi tidak membuktikan COD sudah ditagih dari penerima karena paket masih menunggu pickup. | PASS — SANDBOX MOCK |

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

**Hasil terbaru yang diverifikasi: 27/27 tests passed, 0 failed, pada GitHub Actions workflow run 49100055139 (13 Desember 2026).** Dua HTTP integration test sebelumnya membuktikan retry callback tanpa timestamp tidak menggandakan timeline dan dedicated webhook Bearer secret diterima. Test tambahan mengunci endpoint request pickup resmi v6.1, package_type_id 1, perilaku asuransi wajib, serta bentuk payload resmi: platform_name `mitra`, schedule top-level, koordinat hanya di level sender dan hanya jika valid, tanpa destination_latitude/longitude yang tidak didefinisikan oleh SDK.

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
- Memperbaiki request pickup agar menggunakan endpoint SDK resmi `POST /api/mitra/v6.1/request_pickup` (SDK PHP KiriminAja dan Node SDK).
- Memperbaiki `package_type_id` menjadi `1`, sesuai model PackageData SDK PHP KiriminAja yang menyatakan hanya ID `1` didukung saat ini.
- Mengikuti `force_insurance` dari hasil pricing; jika kurir mewajibkan asuransi, `insurance_amount` mengikuti nominal dari provider meskipun pilihan asuransi opsional di form tidak diaktifkan. Jika nominal wajib tidak tersedia, create dihentikan sebelum request.
- Membatasi nama pengirim/penerima dan alamat sesuai panjang field SDK; diagnostik create tidak menampilkan nomor telepon atau alamat uji.
- Menyusun payload request_pickup melalui helper teruji: `platform_name: mitra`, `schedule` top-level, koordinat opsional hanya pada sender, serta tidak mengirim destination latitude/longitude yang tidak didefinisikan pada model paket SDK.
- Mengganti kotak error Admin agar menampilkan HTTP aplikasi, HTTP provider, tahap, detail provider, diagnostik request non-PII, dan ringkasan eksperimen dalam JSON terformat.
- Menambahkan diagnostik create failure: HTTP upstream, endpoint, quote pricing, jadwal, metode pembayaran, dan field teknis paket yang relevan.
- Memperbaiki kode historis finished_packages agar dibaca sebagai 300.
- Memilih status terakhir berdasarkan waktu event; jika timestamp sama, method terminal menang atas status shipped.
- Menambah idempotensi untuk retry callback, termasuk payload tanpa timestamp.
- Mempertahankan perubahan reason pada event problem shipment sebagai update baru.

Binding yang tercatat:
- EVENTS — KV namespace.
- KIRIMINAJA_API_KEY — secret text Sandbox.
- Tidak ada Production API Key yang dipasang pada Worker ini.

Deploy Worker terakhir: 12 Desember 2026 11:45:04 UTC, deployment `ad61f82c-f2a8-4ef0-93b3-ea9a8aa6a250`, versi `9d9af3fa-6b0b-4289-99a8-42440b3f2688` aktif 100%. Konfigurasi KV `EVENTS` dan secret `KIRIMINAJA_API_KEY` tetap terpasang.

## E. Sisa verifikasi wajib sebelum UAT ditandatangani

1. ~~Simpan bukti acknowledgement sukses untuk delivered dan RTS.~~ PASS: ketiga skenario delivered, RTS, dan cancelled menampilkan `success: true` dari Developer Simulator.
2. ~~Uji idempotensi callback identik melalui HTTP handler Worker.~~ PASS — automated integration test mengirim callback identik dua kali (termasuk tanpa timestamp), kedua respons HTTP 200 dan timeline tetap satu row. Sisa: minta Developer Simulator melakukan redelivery nyata bila fitur tersedia; jangan menyamakan test otomatis dengan redelivery provider.
3. ~~Refresh Admin → Sandbox dan simpan bukti Tracking API + webhook merge untuk setiap order.~~ PASS — screenshot ketiga order telah diperiksa; ringkasan tracking dan timeline webhook tampil bersama.
4. ~~Verifikasi handler problem_packages melalui automated test.~~ PASS — perubahan reason tersimpan sebagai update terpisah. Sisa: cek apakah Developer Simulator menyediakan pemicu problem_packages; jika tidak, tandai provider event NOT AVAILABLE dan jangan membuat callback provider palsu.
5. Ambil screenshot dan raw JSON untuk koneksi, master data, pricing, create shipment, AWB/label, tracking, callback registration, delivered, RTS, cancelled, dan acknowledgement.
6. Lengkapi template dokumen UAT resmi KiriminAja dan upload ulang pada portal Mitra API.
7. Retest satu kali create J&T EZ Non-COD Drop Off menggunakan Worker terbaru; simpan Order ID/AWB atau detail error lengkap. Jangan mengulang create berkali-kali.
8. Tunggu review KiriminAja sebelum meminta aktivasi Production.

## F. Batasan keselamatan

- Tidak melakukan create shipment produksi.
- Tidak menyentuh order pelanggan di Firestore.
- Tidak mengubah status bayar atau status order toko.
- Tidak mengubah/menambahkan API Key Production.
- Tidak mengirim test fixture palsu ke callback provider.
- Callback URL adalah konfigurasi tunggal per akun; jangan diubah tanpa memahami dampaknya.
- Jangan memasukkan AWB MOCK ke data resi pelanggan aktif.

## Sign-off

**Status saat ini: CORE SANDBOX FLOW PASS / UAT FINAL PENDING. Automated tests: 27/27 PASS (GitHub Actions run 49100055139: success, 13 Desember 2026). Worker endpoint/payload request pickup telah diselaraskan dengan SDK resmi, `package_type_id` 1, `platform_name: mitra`, field payload yang sesuai model, dan aturan asuransi wajib telah diterapkan serta dideploy; create J&T EZ Non-COD masih menunggu retest provider. Callback acknowledgement langsung: delivered + RTS + cancelled PASS. Tracking + webhook merge: ketiga skenario PASS berdasarkan screenshot Admin.**

Bukti langsung kini mencakup tiga skenario lifecycle: delivered, returned/RTS, dan cancelled, masing-masing dengan dua event webhook yang tampil pada Admin Sandbox. Ketiga screenshot Admin menampilkan ringkasan Tracking API dan timeline webhook bersama; acknowledgement callback `success: true` juga telah terlihat pada Developer Simulator untuk ketiganya. Koneksi/master data, pricing, create pickup, label PDF, tracking, dan callback registration memiliki bukti. UAT final masih menunggu pengujian retry callback nyata, problem shipment bila tersedia di simulator, dan upload template UAT resmi KiriminAja.


## G. Referensi kontrak resmi API KiriminAja

- PHP SDK `ShippingRepository.php`: request pickup menggunakan `api/mitra/v6.1/request_pickup` — https://github.com/kiriminaja/php/blob/main/src/Repositories/ShippingRepository.php
- PHP SDK `PackageData.php`: `package_type_id` wajib dan hanya ID `1` yang didukung saat ini; `cod=0` untuk Non-COD — https://github.com/kiriminaja/php/blob/main/src/Models/PackageData.php
- Node SDK `src/types/order.ts`: skema paket dan payload request pickup, termasuk `drop` dan `schedule` — https://github.com/kiriminaja/node/blob/main/src/types/order.ts

Catatan: kesesuaian payload dengan SDK resmi memperbaiki implementasi, tetapi tidak menggantikan bukti create provider Sandbox yang sukses. UAT-16 hanya boleh menjadi PASS setelah retest nyata berhasil.


## H. Revisi payload dan cache Admin (12 Desember 2026)

- `admin.html` sekarang memuat `admin.js?v=20261212-sandbox-payload-fix1`.
- `admin.js` memuat `admin-sandbox.js?v=20261212-sandbox-payload-fix1`.
- GitHub Pages build untuk revisi cache terakhir: run `48970242866`, status success.
- Admin menangkap kegagalan create dan menampilkan `HTTP aplikasi`, `HTTP KiriminAja`, `TAHAP`, detail provider, diagnostik request non-PII, serta ringkasan eksperimen.
- Uji provider berikutnya tetap diperlukan untuk menentukan apakah request J&T EZ Non-COD berhasil setelah penyelarasan payload. Jangan tandai UAT-16 PASS sebelum create provider berhasil dan Order ID/pickup number/AWB tersedia.

## I. Revisi Non-COD payment & payload wilayah (12 Desember 2026)

**Perubahan yang sudah dipush dan dideploy:**
- Worker kini mengirim `kelurahan_id` pengirim dan mempertahankan `destination_kelurahan_id` penerima pada payload `request_pickup`, sesuai field wilayah pada dokumentasi order KiriminAja.
- Diagnostik create membedakan daftar field paket internal dari `sent_keys`, yaitu field paket yang benar-benar lolos sanitizer dan dikirim.
- Endpoint Sandbox-only baru: `POST /api/sandbox/payment`, meneruskan `{ payment_id }` ke `POST /api/mitra/v2/get_payment` setelah admin terverifikasi. Endpoint dikunci jika Worker berada di Production.
- Admin Sandbox menampilkan panel status pembayaran Non-COD; menyimpan pickup number/payment ID, QR URL dari respons create, lalu memeriksa `status_code` pembayaran (9 = unpaid, 0 = paid), nominal, dan paid_at. Tombol pemeriksaan hanya aktif untuk eksperimen Non-COD yang memiliki payment ID.
- Label saldo diperjelas: credit balance bukan bukti bahwa pembayaran shipment Non-COD telah dilakukan.
- Admin cache key: `20261212-sandbox-noncod-payment3` pada `admin.html` dan import module `admin.js`.
- Worker source commit: `5be3474348526c6d7ae61cd47d9ccb7692d6e4f7`; test fixture final commit: `653054100eb73a06603e81b268d54b253dd5d415`.
- GitHub Actions run `48973933755`, run number 35: **26/26 tests PASS**.
- Cloudflare Worker deployment: `c05debe6-0199-442b-8dea-eabf1c992078`; version `70cb7057-46af-4a04-ac32-2fff3e6b2121`, traffic 100%, dibuat 2026-12-12T12:26:49Z.
- Binding yang diverifikasi tetap ada: KV `EVENTS` dan secret `KIRIMINAJA_API_KEY`. Tidak ada nilai secret yang dibaca atau diubah.

**Temuan kontrak pembayaran:** dokumentasi v6.1 menggambarkan Non-COD yang berhasil dibuat sebagai `status:true`, dengan `payment_status: "unpaid"`, `qr_url`, `pickup_number`, dan AWB dapat masih `null`. Pemeriksaan pembayaran dilakukan terpisah dengan `POST /api/mitra/v2/get_payment` memakai `payment_id`; status code `9` = unpaid dan `0` = paid. Karena respons create terakhir masih `status:false` / `FAILED`, belum ada payment ID yang bisa diperiksa. Saldo credit balance Rp2.000.000 bukan bukti pembayaran shipment.

**Status UAT-16: BLOCKED — RETEST PROVIDER REQUIRED.** Perbaikan field wilayah telah dideploy, tetapi belum ada retest create Non-COD setelah deployment ini. Jangan menganggap Non-COD sudah berfungsi sebelum provider mengembalikan request yang diterima dan payment ID/QR atau respons pembayaran yang valid. Jika tetap `FAILED`, minta KiriminAja memeriksa aktivasi jalur Non-COD/payment gateway untuk akun Sandbox serta validasi pada request_pickup; jangan mengulang create berkali-kali.

Referensi:
- Create Express v6.1: https://github.com/kiriminaja/docs/blob/main/docs/9.deprecated/1.express.md
- Payment / get_payment: https://github.com/kiriminaja/docs/blob/main/docs/7.payment/1.index.md
- Node SDK getPayment: https://github.com/kiriminaja/node/blob/main/src/services/payment/get-payment.ts

## J. Pilihan jadwal pickup Admin Sandbox (12 Desember 2026)

- Admin memuat daftar jadwal dari endpoint Sandbox `/api/schedules` saat master data dibuka.
- Slot aktif diurutkan berdasarkan nilai `clock` (tanggal/jam pickup), bukan waktu `expired`; `expired` tetap dipakai untuk menyaring slot yang sudah kedaluwarsa.
- Pilihan default otomatis adalah slot aktif paling awal. Admin dapat menggantinya melalui dropdown.
- Label dropdown menampilkan hari, tanggal, jam mulai, dan jam akhir dalam zona waktu Asia/Jakarta.
- Saat jadwal diperbarui, pilihan manual dipertahankan bila masih aktif. Jika sudah tidak tersedia, UI kembali memilih slot aktif paling awal.
- Tombol create tetap nonaktif ketika tidak ada slot aktif; Worker memeriksa ulang jadwal pilihan terhadap respons API terbaru sebelum mengirim request ke KiriminAja.
- Validasi otomatis: GitHub Actions run `48990126548` — **26/26 tests passed, 0 failed**, termasuk pengujian bahwa slot pickup terawal tetap dipilih meskipun nilai `expired` slot lain lebih kecil.
- Cache Admin diperbarui ke `20261212-sandbox-schedule-select2`.

## K. Eksperimen kompatibilitas J&T EZ tanpa `items` opsional (12 Desember 2026)

- Temuan: create J&T EZ Non-COD tetap mengembalikan `status:false`, `text: FAILED` pada `request_pickup` baik untuk Pick Up (`drop:false`) maupun Drop Off (`drop:true`). Pricing J&T EZ tetap berhasil dan menandai `drop:true`.
- SDK resmi PHP dan Node menyebut `items` bersifat opsional; `item_value` tetap wajib. Karena itu Worker Sandbox kini memiliki eksperimen kompatibilitas: khusus courier `jnt`, field `packages[0].items` dihilangkan. Field inti seperti `item_name`, `item_value`, dimensi, `shipping_cost`, `service`, `service_type`, `insurance_amount`, `cod`, dan `package_type_id` tetap dikirim.
- Kurir selain J&T tidak berubah dan tetap mengirim `items` seperti sebelumnya.
- Diagnostik kegagalan kini mencatat `items_included` agar request aktual dapat diverifikasi tanpa membocorkan token, alamat, atau nomor telepon.
- Unit test baru memastikan mode `omitItems:true` menghilangkan hanya `items`, sementara `item_name` dan `item_value` tetap ada.
- **Status: CI PASS + DEPLOYED TO SANDBOX.** GitHub Actions run `48991672224` completed successfully: 27/27 tests passed. Cloudflare deployment `4f9ff3f7-6e01-4121-a4e3-ff8353a011cc` is active at 100%; KV `EVENTS` and secret binding `KIRIMINAJA_API_KEY` were preserved and re-verified. Setelah workflow lulus, deploy Worker Sandbox lalu lakukan satu create J&T EZ Non-COD Drop Off dengan ID eksperimen baru. Jika masih `FAILED`, jangan mengulang variasi payload; eskalasi ke KiriminAja dengan dua hasil create (Pick Up dan Drop Off) dan minta pemeriksaan aktivasi layanan J&T EZ serta modul pembayaran Non-COD pada akun Sandbox.


## L. Create SPX Economy Drop Off COD berhasil (12 Desember 2026)

**Bukti terbaru dari Admin Sandbox:**
- Order ID: `FTRS-SBX-7090069201`
- Kurir / layanan: SPX Economy / service type `3`
- Metode: Drop Off (`drop:true`)
- Pembayaran: COD
- Jadwal: Minggu, 13 Desember 2026 pukul 08.00 WIB
- Ongkir: Rp6.100
- Nilai COD yang dihitung: Rp161.502 (nilai barang Rp149.900 + ongkir Rp6.100 + asuransi Rp300 + fee COD Rp5.202)
- Pickup number: `XID-7538683311`
- AWB: `MOCK-FTRS-SBX-7090069201` — AWB simulasi Sandbox
- Tracking API: teks provider `Menunggu Pickup`, status code 105; `drop:true`; estimasi 1–2 hari.
- Webhook diterima dan digabung ke histori tracking: `processed_packages`, status internal `AWB diterbitkan`, kode 105, event time `2026-12-12T22:41:12Z`.
- Respons create/panel menampilkan `payment_status: paid`. Catat sebagai status pembayaran yang diberikan respons provider; jangan menyebutnya COD telah dibayar penerima karena paket belum delivered dan belum ada event penyelesaian COD.
- **Mismatch status yang perlu dikonfirmasi:** request menggunakan `drop:true`, tetapi Tracking API mengembalikan teks `Menunggu Pickup`. Panduan Dashboard KiriminAja membedakan `Menunggu Pickup` (kurir menjemput) dari `Menunggu Drop-Off` (paket perlu diserahkan ke agen). Karena itu, status ini belum membuktikan paket sudah diserahkan ke agen; konfirmasi arti status 105 untuk Drop Off Sandbox ke KiriminAja.

**Analisis hasil:** request create dasar, pemilihan tarif, penerimaan order COD, perhitungan COD, penerbitan AWB simulasi, tracking, dan penerimaan webhook berhasil untuk SPX Economy dengan flag Drop Off. Ini membuktikan endpoint create dapat menerima jalur COD Drop Off di akun Sandbox. Namun, karena teks tracking masih `Menunggu Pickup` meski `drop:true`, handover fisik ke agen belum terbukti. Ini belum membuktikan Non-COD: percobaan SPX Non-COD dan J&T EZ Non-COD sebelumnya tetap gagal dengan `status:false` / `FAILED`. Uji berikutnya harus fokus pada perbedaan alur pembayaran Non-COD serta klarifikasi status Drop Off, bukan mengutak-atik ulang jadwal atau mengulang variasi payload secara acak.

**Batasan:** tidak ada order pelanggan, Production API key, atau shipment produksi yang digunakan. AWB berawalan `MOCK-` hanya boleh dipakai untuk UAT Sandbox.


### Catatan referensi status COD dan Drop Off

- Help Center KiriminAja membedakan status `Menunggu Pickup` (menunggu kurir menjemput paket) dan `Menunggu Drop-Off` (paket perlu diserahkan ke agen). Karena response Sandbox pada order ini menyebut `Menunggu Pickup` meski `drop:true`, status tersebut dicatat apa adanya dan perlu diklarifikasi ke provider: https://help.kiriminaja.com/article/panduan-riwayat-paket-reguler-di-dashboard-baru
- Status `payment_status: paid` dari respons create tidak boleh dipakai sebagai bukti penerima telah membayar COD atau dana sudah dicairkan. KiriminAja memisahkan tracking pengiriman dari saldo/penyelesaian dana COD: https://kiriminaja.com/blog/strategi-mengelola-penjualan-cod


## M. Audit lanjutan callback dan status UAT (13 Desember 2026)

Audit ulang source `webhook.http.test.mjs` dan `webhook.test.mjs` menemukan bahwa pengujian HTTP retry sebenarnya sudah tersedia di repository, tetapi ringkasan UAT bagian E belum mencerminkan bukti otomatis tersebut.

### UAT-13 — Callback retry / idempotensi

- `webhook.http.test.mjs` memiliki test **"repeated identical provider callback does not duplicate timeline rows"**: callback yang sama dikirim dua kali melalui HTTP handler Worker; kedua request mendapat HTTP 200 dan timeline tetap berisi satu row.
- Test **"HTTP callback retry without provider timestamp stays idempotent"**: callback tanpa timestamp dikirim dua kali; kedua acknowledgement sukses dan timeline tetap satu row dengan `event_time:null`.
- `webhook.test.mjs` juga memeriksa deduplikasi tanpa timestamp dan signature yang tidak bergantung pada waktu penerimaan.
- Kesimpulan: **automated HTTP integration test PASS** untuk idempotensi timeline. Ini bukan bukti provider Developer Simulator melakukan redelivery nyata; redelivery dari provider tetap belum dibuktikan.

### UAT-14 — Problem shipment

- Normalisasi `problem_packages` dan status internal 500 diuji di `webhook.test.mjs`.
- HTTP test mengirim dua update problem dengan alasan berbeda dan memastikan keduanya tersimpan sebagai dua update.
- Kesimpulan: **unit + HTTP handler test PASS** untuk pemrosesan payload problem. Callback problem yang benar-benar dikirim oleh Developer Simulator/provider tetap belum tersedia buktinya. Jangan membuat event palsu untuk menggantikan bukti provider.

### Tindakan UAT tersisa (non Non-COD)

1. Jika Developer Simulator menyediakan fitur resend/retry callback, lakukan redelivery atas event Sandbox yang sama dan simpan screenshot request + acknowledgement. Jika tidak tersedia, tandai provider redelivery sebagai tidak dapat diuji pada simulator; lampirkan hasil automated HTTP test sebagai bukti implementasi.
2. Periksa menu/skenario problem shipment di Developer Simulator. Jika tidak tersedia, dokumentasikan sebagai keterbatasan simulator dan lampirkan automated tests.
3. Konfirmasi ke KiriminAja arti status tracking 105 `Menunggu Pickup` untuk shipment yang dibuat dengan `drop:true`; status tersebut belum membuktikan paket sudah diserahkan ke agen.
4. Kumpulkan bukti visual dan raw JSON yang benar-benar tersedia: health, master data, pricing, create COD, pickup number/AWB mock, label, tracking, callback registration, delivered, RTS, cancelled, dan callback acknowledgement.
5. Minta template/form UAT resmi terbaru, lengkapi hasil PASS/BLOCKED/NOT AVAILABLE, lalu unggah ke portal Mitra API. Jangan meminta aktivasi Production sebelum review UAT disetujui.

### Permintaan pemeriksaan Non-COD ke KiriminAja

Create Non-COD tetap dicatat **BLOCKED / provider investigation required**, bukan dinyatakan gagal karena satu field payload tertentu. Eksperimen SPX Non-COD dan J&T EZ Non-COD ditolak pada tahap `request_pickup` dengan respons provider `status:false` / `FAILED` atau pesan kesalahan pembayaran. Pricing berhasil, sementara COD SPX Economy berhasil dibuat. Belum ada `payment_id` atau `qr_url` dari respons create yang gagal, sehingga endpoint `get_payment` belum dapat dipakai.

Mohon tim KiriminAja memeriksa log request berdasarkan timestamp, order ID eksperimen, courier/service, dan akun Sandbox; mengonfirmasi apakah fitur Non-COD/payment gateway aktif untuk akun Sandbox; serta menjelaskan validasi atau field yang menyebabkan `request_pickup` ditolak. Mohon juga konfirmasi apakah ada prasyarat saldo/credit atau aktivasi merchant khusus untuk membuat transaksi Non-COD di Sandbox.

Jangan kirim API key, Bearer token, nomor HP, atau alamat lengkap dalam tiket/email. Lampirkan hanya order ID eksperimen, waktu request, HTTP status, response provider, courier/service, metode pembayaran, serta diagnostik non-PII.

**Status sign-off setelah audit:** automated callback retry/idempotensi dan pemrosesan problem payload telah memiliki automated HTTP/unit evidence. Redelivery provider langsung dan problem callback langsung masih bergantung pada dukungan Developer Simulator. Klarifikasi Drop Off dan upload/review dokumen UAT resmi masih terbuka. Non-COD tetap BLOCKED dan memerlukan investigasi KiriminAja.


## N. Retest UAT dari Admin Sandbox — 15 Desember 2026

Bukti screenshot terbaru dari Admin Sandbox dan Developer Simulator menambah hasil berikut. Data ini memperbarui status Non-COD generik dan COD; tidak menghapus temuan J&T EZ khusus pada bagian K.

| ID | Skenario | Bukti aktual terbaru | Status |
|---|---|---|---|
| UAT-18 | Create Non-COD dengan KA Credit — SPX Standard / Pick Up | Order `FTRS-SBX-7267655570`; pickup number `EPR-4089594888`; AWB `MOCK-FTRS-SBX-7267655570`; SPX Standard / service type 1; berat 1.000 g; dimensi 30×30×30 cm; nilai barang Rp149.900; ongkir Rp35.000; asuransi Rp300; jadwal 15 Desember 2026 08:00 WIB. Panel Admin memeriksa pickup number sebagai referensi pembayaran dan menampilkan status `paid`. Status tracking yang terlihat: Created dan Processing; Shipped/Completed masih pending pada screenshot. | PASS — create + payment status Sandbox; lifecycle belum selesai |
| UAT-19 | Create COD tanpa asuransi — SPX Standard / Pick Up | Order `FTRS-SBX-7267720752`; AWB `MOCK-FTRS-SBX-7267720752`; SPX Standard / service type 1; berat 1.000 g; dimensi 30×30×30 cm; nilai barang Rp149.900; ongkir Rp35.000; asuransi Rp0; estimasi COD Rp191.034. Tracking memperlihatkan Created dan Processing, kemudian AWB diterbitkan (kode 105). | PASS — create COD + AWB mock |
| UAT-20 | Create COD dengan asuransi — SPX Standard / Pick Up | Order `FTRS-SBX-7267783204`; pickup number `EPR-9604851230`; AWB `MOCK-FTRS-SBX-7267783204`; SPX Standard / service type 1; berat 1.000 g; dimensi 30×30×30 cm; nilai barang Rp149.900; ongkir Rp35.000; asuransi Rp300; estimasi COD Rp191.344. | PASS — create COD + asuransi + AWB mock |
| UAT-21 | Webhook event ingestion untuk order baru | Setelah tombol **Cek Event Webhook** dijalankan, order `FTRS-SBX-7267720752` menampilkan 1 event `processed_packages` / AWB diterbitkan, kode 105; otorisasi tercatat `COCOK · bearer`. Order `FTRS-SBX-7267783204` menampilkan event `processed_packages` (105), `shipped_packages` (200), dan `finished_packages` (300). | PASS — callback diterima dan dibaca setelah refresh manual |
| UAT-22 | Tracking lifecycle delivered | Order `FTRS-SBX-7267783204` pada Developer Simulator menampilkan Created, Processing, Shipped, dan Completed; waktu delivered 15 Desember 2026 00:08:07 UTC pada screenshot; Admin menampilkan status Paket diterima penerima, kode 300, dengan riwayat 3 entri. | PASS — simulasi lifecycle Sandbox |
| UAT-23 | Callback registration / webhook display | Admin menampilkan tombol pendaftaran callback Sandbox dan panel status. Bukti event baru menunjukkan bearer cocok. Teks panel menyatakan status pendaftaran callback akun tidak dibaca langsung dan konfirmasi pendaftaran muncul setelah aksi daftar dijalankan dari browser. | PASS untuk autentikasi event; status callback registration akun perlu bukti aksi pendaftaran terpisah |

### Koreksi interpretasi hasil terbaru

1. Non-COD dengan KA Credit untuk SPX Standard kini **terbukti diterima** oleh Sandbox dan pemeriksaan status pembayaran menampilkan `paid`. Ini menutup gap Non-COD generik yang sebelumnya pending, tetapi tidak otomatis menutup kasus **J&T EZ Non-COD Drop Off** (UAT-16); layanan dan metode itu tetap memerlukan retest khusus.
2. Status `paid` pada order Non-COD adalah status pembayaran shipment yang ditampilkan panel setelah pemeriksaan pickup number. Jangan menyamakannya dengan status pembayaran COD dari penerima.
3. Status Delivered / kode 300 pada order `FTRS-SBX-7267783204` berasal dari Developer Simulator. Itu membuktikan pemrosesan status dan webhook di Sandbox, bukan pengiriman fisik.
4. AWB `MOCK-` seluruhnya adalah nomor simulasi. Tidak boleh ditempelkan pada paket pelanggan atau diklaim sebagai resi kurir aktif.
5. Panel `Belum ada event webhook yang dibaca` sebelum tombol **Cek Event Webhook** ditekan bukan kegagalan callback. Tombol tersebut menjalankan pembacaan event yang sudah diterima Worker; setelah ditekan, event muncul di panel.
6. Label PDF untuk order-order baru pada tabel ini belum disertai screenshot label pada bukti yang diterima di sesi ini. UAT Label untuk skenario baru jangan ditandai PASS hanya berdasarkan AWB; gunakan bukti label PDF dan checklist field di bagian 4 dokumen resmi.

### Status UAT yang diperbarui

- Authentication / akses Admin dan webhook Bearer: PASS.
- Coverage / master data dan pricing: PASS (bukti sebelumnya).
- Create Non-COD dengan KA Credit (SPX Standard): PASS — bukti baru UAT-18.
- Create COD tanpa asuransi: PASS — bukti baru UAT-19.
- Create COD dengan asuransi: PASS — bukti baru UAT-20.
- AWB mock dan Tracking API: PASS untuk order yang ditampilkan; bukan AWB produksi.
- Webhook processed/shipped/finished: PASS setelah event dibaca melalui tombol Cek Event Webhook.
- Callback retry nyata oleh provider: belum terbukti; automated HTTP idempotency test tetap menjadi bukti terpisah.
- Problem shipment callback langsung dari provider: belum terbukti; automated test handler PASS.
- J&T EZ Non-COD Drop Off: masih BLOCKED / RETEST REQUIRED.
- Label pengiriman: bukti PDF lama tercatat PASS; label untuk order retest terbaru belum diverifikasi.
- Cancel / RTS: PASS berdasarkan bukti Sandbox sebelumnya.
- Production: tetap tidak diaktifkan.

**Keputusan:** CORE SANDBOX UAT kini memiliki bukti create Non-COD KA Credit, COD, COD + insurance, AWB mock, tracking, webhook ingestion, dan lifecycle delivered. UAT final untuk pengajuan MitraAPI belum boleh dinyatakan lengkap sampai evidence label terbaru dan dokumen UAT resmi dilengkapi, status callback registration akun dikonfirmasi, serta kasus J&T EZ Non-COD diberi hasil retest atau dinyatakan tidak tersedia/ditangani KiriminAja.
