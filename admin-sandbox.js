/* Isolated FTRS shipping experiment lab. Never reads or mutates customer orders. */
export function initSandbox(deps = {}) {
  const root = document.getElementById('sandboxRoot');
  if (!root) return { show() {}, refresh() {} };
  const API = 'https://fucktherules-kiriminaja.gooletok.workers.dev';
  const $ = s => root.querySelector((s.startsWith('#') || s.startsWith('[')) ? s : '#' + s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rp = v => 'Rp' + Math.round(Number(v || 0)).toLocaleString('id-ID');
  const n = v => Number.isFinite(Number(v)) ? Number(v) : 0;
  const yes = v => v === true || v === 1 || ['true','1','yes'].includes(String(v).toLowerCase());
  const state = {started:false,couriers:[],groups:[],schedules:[],addresses:[],rates:[],selected:null,history:[],lastExperiment:null};
  const histKey = 'ftrs_sandbox_lab_history_v1';
  const experimentKey = 'ftrs_sandbox_lab_last_experiment_v1';
  const callbackKey = 'ftrs_sandbox_callback_registration_v1';
  let callbackRegistration = null;
  try { callbackRegistration = JSON.parse(localStorage.getItem(callbackKey) || 'null'); } catch {}
  try { state.history = JSON.parse(localStorage.getItem(histKey) || '[]').slice(0,25); } catch {}
  try { state.lastExperiment = JSON.parse(localStorage.getItem(experimentKey) || 'null'); } catch {}

  root.innerHTML =
  '<style>' +
  '.sbx{display:grid;gap:14px;color:var(--ink)}.sbx-hero{background:#111;color:#fff;border:2px solid #111;border-radius:20px;padding:18px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.sbx-hero h2{font:700 34px var(--font-fun);margin:0 0 7px;text-transform:lowercase}.sbx-hero p{font:18px/1.4 var(--font-fun);margin:0;color:#eee}.sbx-badge{display:inline-block;padding:6px 10px;border:2px solid #111;border-radius:999px;background:#9aefc1;color:#111;font:800 11px var(--font-ui)}.sbx-card{background:#fff;border:2px solid #111;border-radius:18px;padding:15px;box-shadow:0 4px 0 #111;min-width:0}.sbx-card h3{font:700 24px var(--font-fun);text-transform:lowercase;margin:0 0 5px}.sbx-card p{font:17px/1.35 var(--font-fun);color:#555;margin:0 0 12px}.sbx-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}.sbx-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.sbx-field{display:flex;flex-direction:column;gap:5px;min-width:0}.sbx-field label{font:800 11px var(--font-ui);letter-spacing:.06em;text-transform:uppercase}.sbx-field input,.sbx-field select,.sbx-field textarea{width:100%;min-width:0;border:2px solid #171717;border-radius:10px;padding:10px;background:#fff;color:#111;font:14px var(--font-ui)}.sbx-field textarea{min-height:72px;resize:vertical}.sbx-row{display:flex;align-items:end;gap:8px;flex-wrap:wrap}.sbx-btn{border:2px solid #111;border-radius:999px;padding:10px 14px;background:#fff;color:#111;font:800 12px var(--font-ui);cursor:pointer;box-shadow:0 3px 0 #111}.sbx-btn.primary{background:#62e3a3}.sbx-btn.dark{background:#111;color:#fff}.sbx-btn:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}.sbx-status{padding:11px;border:2px dashed #999;border-radius:11px;background:#fafafa;font:12px/1.5 var(--font-ui);white-space:pre-wrap;overflow-wrap:anywhere}.sbx-status.ok{border-color:#13844e;background:#edfcf4}.sbx-status.bad{border-color:#b72b2b;background:#fff0f0}.sbx-payment-actions{display:flex;flex-direction:column;align-items:stretch;gap:10px;margin-top:12px;clear:both;position:static;width:100%;}.sbx-payment-actions .sbx-btn{display:flex;position:static;float:none;align-items:center;justify-content:center;box-sizing:border-box;width:fit-content;max-width:100%;white-space:normal;line-height:1.35;text-align:center;margin:0;}.sbx-payment-actions .sbx-details{display:block;position:static;float:none;width:100%;max-width:100%;margin:0;box-sizing:border-box;}.sbx-payment-actions .sbx-details pre{max-width:100%;box-sizing:border-box;overflow-wrap:anywhere;}.sbx-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:10px}.sbx-kpi{background:#f1f1f1;border-radius:11px;padding:9px}.sbx-kpi b{font:800 21px var(--font-ui);display:block;overflow-wrap:anywhere}.sbx-kpi span{font:800 9px var(--font-ui);color:#666;letter-spacing:.05em}.sbx-tags{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0}.sbx-tag{background:#eee;border-radius:999px;padding:4px 7px;font:800 10px var(--font-ui)}.sbx-tag.y{background:#cef5dc}.sbx-tag.n{background:#ffe0e0}.sbx-rate{border:1.5px solid #ccc;border-radius:12px;padding:12px;margin:8px 0}.sbx-rate.selected{border:2px solid #111;background:#effcf5}.sbx-ratehead{display:flex;justify-content:space-between;gap:9px}.sbx-ratehead strong{font:800 16px var(--font-ui)}.sbx-price{font:800 18px var(--font-ui);white-space:nowrap}.sbx-small{font:11px/1.45 var(--font-ui);color:#666;overflow-wrap:anywhere}.sbx-note{background:#f2f2f2;border-left:4px solid #111;border-radius:0 9px 9px 0;padding:9px 11px;font:12px/1.5 var(--font-ui)}.sbx-details{margin-top:8px;font:12px var(--font-ui)}.sbx-details summary{cursor:pointer;font-weight:800}.sbx-details pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#111;color:#d8f5e0;padding:11px;border-radius:9px;max-height:320px;overflow:auto}.sbx-history{display:grid;gap:7px}.sbx-timeline{display:grid;gap:7px;margin-top:10px}.sbx-timeline-row{border:1px solid #ddd;border-left:4px solid #111;border-radius:8px;padding:9px;display:grid;gap:4px;font:12px/1.4 var(--font-ui)}.sbx-timeline-row span{font-size:10px;color:#666}.sbx-hrow{display:flex;justify-content:space-between;gap:8px;border:1px solid #ddd;border-radius:9px;padding:9px;font:11px var(--font-ui)}.sbx-check{display:flex;align-items:center;gap:8px;font:700 12px var(--font-ui);margin:10px 0}.sbx-check input{width:18px;height:18px;accent-color:#111}@media(max-width:760px){.sbx-grid{grid-template-columns:1fr}.sbx-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.sbx-two{grid-template-columns:1fr 1fr}.sbx-hero h2{font-size:29px}.sbx-card{padding:12px}.sbx-field input,.sbx-field select{font-size:16px}}' +
  '</style>' +
  '<div class="sbx">' +
  '<section class="sbx-hero"><div><h2>shipping sandbox lab</h2><p>Ruang eksperimen KiriminAja terpisah dari tab Kirim.<br>Coverage, kurir, tarif, COD, pickup / drop-off, dan payload.</p></div><span class="sbx-badge">SANDBOX ONLY · NO CUSTOMER ORDERS</span></section>' +
  '<section class="sbx-card"><div class="sbx-row" style="justify-content:space-between"><div><h3>01 · koneksi & master data</h3><p>Ambil daftar kurir, grup layanan, dan jadwal dari API.</p></div><div class="sbx-row"><button class="sbx-btn" data-sbx="health">TES KONEKSI</button><button class="sbx-btn primary" data-sbx="master">MUAT MASTER DATA</button></div></div><div id="sbxHealth" class="sbx-status">Belum diperiksa.</div><div class="sbx-kpis"><div class="sbx-kpi"><b id="sbxCourierCount">—</b><span>KURIR AKTIF</span></div><div class="sbx-kpi"><b id="sbxGroupCount">—</b><span>GRUP LAYANAN</span></div><div class="sbx-kpi"><b id="sbxScheduleCount">—</b><span>JADWAL PICKUP</span></div><div class="sbx-kpi"><b id="sbxRateCount">—</b><span>HASIL TARIF</span></div></div><div class="sbx-two" style="margin-top:10px"><div><b class="sbx-small">DAFTAR KURIR</b><div id="sbxCouriers" class="sbx-small">Belum dimuat.</div></div><div><b class="sbx-small">GRUP LAYANAN</b><div id="sbxGroups" class="sbx-small">Belum dimuat.</div></div></div><div id="sbxMasterRaw"></div></section>' +
  '<section class="sbx-grid"><div class="sbx-card"><h3>02 · area asal / pickup</h3><p>Default alamat FTRS. ID wilayah dapat diubah untuk eksperimen rute.</p><div class="sbx-field"><label>Nama pengirim</label><input id="sbxSenderName" value="FUCK THE RULES"></div><div class="sbx-field" style="margin-top:8px"><label>Alamat asal</label><textarea id="sbxSenderAddress">Klancingan, Widodomartani, Ngemplak, Sleman, DI Yogyakarta 55584</textarea></div><div class="sbx-two" style="margin-top:8px"><div class="sbx-field"><label>HP pickup</label><select id="sbxSenderPhone"><option>081910421976</option><option>085725706337</option></select></div><div class="sbx-field"><label>Kode pos</label><input id="sbxSenderZip" value="55584"></div><div class="sbx-field"><label>ID kecamatan asal</label><input id="sbxOriginDistrict" type="number" value="5789"></div><div class="sbx-field"><label>ID kelurahan asal</label><input id="sbxOriginSubdistrict" type="number" value="31561"></div><div class="sbx-field"><label>Latitude</label><input id="sbxOriginLat" type="number" step="any" value="-7.6859254"></div><div class="sbx-field"><label>Longitude</label><input id="sbxOriginLng" type="number" step="any" value="110.4438384"></div></div><div class="sbx-note" style="margin-top:10px">Tarif tidak otomatis membuktikan pickup tersedia. Simpan hasil pricing dan respons create secara terpisah untuk membandingkan cakupan.</div></div>' +
  '<div class="sbx-card"><h3>03 · area tujuan</h3><p>Cari alamat dari Address API, lalu gunakan ID wilayah untuk pricing.</p><div class="sbx-row"><div class="sbx-field"><label>Cari alamat / desa / kota</label><input id="sbxAddressQuery" placeholder="Mis. Ngemplak Sleman"></div><button class="sbx-btn primary" data-sbx="address">CARI ALAMAT</button></div><div id="sbxAddressResults" class="sbx-small" style="margin-top:9px">Belum ada hasil.</div><div class="sbx-note" style="margin-top:10px">Coverage directory: lookup wilayah dengan ID kabupaten, kecamatan, dan kelurahan (API resmi).</div><div class="sbx-row" style="margin-top:8px"><div class="sbx-field"><label>ID kabupaten</label><input id="sbxCityId" type="number" value="419"></div><button class="sbx-btn" data-sbx="districts">LOAD KECAMATAN</button></div><div id="sbxDistrictResult" style="margin-top:8px"></div><div class="sbx-row" style="margin-top:8px"><button class="sbx-btn" data-sbx="subdistricts">LOAD KELURAHAN</button></div><div id="sbxSubdistrictResult" style="margin-top:8px"></div><div style="height:1px;background:#ddd;margin:12px 0"></div><div class="sbx-two"><div class="sbx-field"><label>Nama penerima uji</label><input id="sbxRecipientName" placeholder="Nama untuk data uji"></div><div class="sbx-field"><label>HP penerima uji</label><input id="sbxRecipientPhone" inputmode="tel" placeholder="Nomor tes yang diizinkan"></div><div class="sbx-field"><label>Alamat lengkap tujuan</label><textarea id="sbxRecipientAddress" placeholder="Alamat penerima uji"></textarea></div><div class="sbx-field"><label>Kode pos tujuan</label><input id="sbxRecipientZip" placeholder="5 digit"></div><div class="sbx-field"><label>ID kecamatan tujuan</label><input id="sbxDestDistrict" type="number" placeholder="Dari hasil address"></div><div class="sbx-field"><label>ID kelurahan tujuan</label><input id="sbxDestSubdistrict" type="number" placeholder="Dari hasil address"></div><div class="sbx-field"><label>Latitude tujuan</label><input id="sbxDestLat" type="number" step="any" placeholder="Opsional"></div><div class="sbx-field"><label>Longitude tujuan</label><input id="sbxDestLng" type="number" step="any" placeholder="Opsional"></div></div><div class="sbx-small" style="margin-top:8px">Tidak ada order pelanggan yang diimpor ke tab Sandbox.</div></div></section>' +
  '<section class="sbx-card"><h3>04 · parameter paket & tarif</h3><p>Uji kombinasi rute, berat, nilai barang, dimensi, kurir, dan asuransi.</p><div class="sbx-two"><div class="sbx-field"><label>Berat aktual (gram)</label><input id="sbxWeight" type="number" value="500" min="1"></div><div class="sbx-field"><label>Nilai barang (Rp)</label><input id="sbxItemValue" type="number" value="149900" min="1000"></div><div class="sbx-field"><label>Lebar (cm)</label><input id="sbxWidth" type="number" value="34" min="1"></div><div class="sbx-field"><label>Panjang (cm)</label><input id="sbxLength" type="number" value="29" min="1"></div><div class="sbx-field"><label>Tinggi (cm)</label><input id="sbxHeight" type="number" value="3" min="1"></div><div class="sbx-field"><label>Filter kurir</label><select id="sbxCourierFilter"><option value="">Semua kurir</option></select></div><div class="sbx-field"><label>Grup layanan</label><select id="sbxGroupFilter"><option value="">Semua grup</option></select></div><div class="sbx-field"><label>Asuransi</label><select id="sbxInsurance"><option value="0">Nonaktif</option><option value="1">Aktif</option></select></div></div><div class="sbx-kpis"><div class="sbx-kpi"><b id="sbxVolumetric">493</b><span>VOLUMETRIK (G)</span></div><div class="sbx-kpi"><b id="sbxBillable">500</b><span>ESTIMASI TAGIH (G)</span></div><div class="sbx-kpi"><b id="sbxOriginRoute">5789/31561</b><span>ID ASAL</span></div><div class="sbx-kpi"><b id="sbxDestinationRoute">—</b><span>ID TUJUAN</span></div></div><div class="sbx-row" style="margin-top:12px"><button class="sbx-btn primary" data-sbx="pricing">CEK TARIF</button><button class="sbx-btn" data-sbx="clear-rates">RESET HASIL</button></div><div id="sbxPricingStatus" class="sbx-status" style="margin-top:10px">Belum ada request pricing.</div><div id="sbxRates" style="margin-top:10px"></div><div id="sbxPricingRaw"></div></section>' +
  '<section class="sbx-grid"><div class="sbx-card"><h3>05 · detail layanan & jadwal</h3><p>Ambil service detail dan jadwal pickup resmi.</p><div class="sbx-row"><div class="sbx-field"><label>Kode kurir</label><select id="sbxServiceCourier"><option value="">Pilih kurir</option></select></div><button class="sbx-btn" data-sbx="services">DETAIL LAYANAN</button></div><div id="sbxServices" class="sbx-status" style="margin-top:9px">Pilih kurir.</div><div style="margin-top:12px"><button class="sbx-btn" data-sbx="schedules">CEK JADWAL PICKUP</button></div><div id="sbxSchedules" class="sbx-status" style="margin-top:9px">Belum dimuat.</div></div><div class="sbx-card"><h3>06 · kalkulasi COD</h3><p>Preview COD memakai nilai fee dari hasil pricing.</p><div id="sbxCodPreview" class="sbx-status">Pilih satu layanan dari hasil tarif.</div><div class="sbx-note" style="margin-top:9px">Perkiraan: nilai barang + ongkir + asuransi + setting.cod_fee_amount. COD hanya dipakai jika response memberi cod: true.</div><div class="sbx-small">Pemeriksaan saldo tersedia terpisah dari kalkulasi COD dan tidak membutuhkan pilihan layanan.</div></div></section>' +
  '<section class="sbx-card"><h3>06B · saldo akun Sandbox</h3><p>Ini hanya membaca saldo/credit akun. Saldo ini bukan bukti pembayaran Non-COD; status pembayaran diperiksa memakai pickup number / payment ID.</p><div class="sbx-row"><button class="sbx-btn primary" data-sbx="credit-balance">CEK SALDO SANDBOX</button></div><div id="sbxCreditBalance" class="sbx-status" style="margin-top:9px">Saldo belum diperiksa. Pemeriksaan ini hanya membaca saldo dan tidak membuat shipment.</div></section>' +
  '<section class="sbx-card"><h3>07 · create shipment eksperimen</h3><p>Gunakan penerima uji manual. Backend menghitung ulang tarif sebelum create dan tidak membaca order toko.</p><div class="sbx-two"><div class="sbx-field"><label>Metode pengiriman</label><select id="sbxMethod"><option value="pickup">Pick Up</option><option value="dropoff">Drop Off</option></select></div><div class="sbx-field"><label>Pembayaran</label><select id="sbxPayment"><option value="cod">COD (jika didukung)</option><option value="non_cod">Non-COD</option><option value="credit">KA Credit (potong saldo saat tombol ditekan)</option></select></div></div><div class="sbx-field" style="margin-top:10px"><label>Jadwal pengiriman · default tercepat tersedia</label><select id="sbxCreateSchedule"><option value="">Muat jadwal aktif terlebih dahulu</option></select><div class="sbx-small">Otomatis memilih slot aktif tercepat. Kamu tetap bisa mengganti tanggal dan jam.</div></div><div id="sbxCreatePreview" class="sbx-status" style="margin-top:10px">Pilih tarif terlebih dahulu.</div><label class="sbx-check"><input id="sbxTestDataConsent" type="checkbox"> Saya memastikan penerima di atas adalah data uji yang diizinkan, bukan order pelanggan aktif.</label><button class="sbx-btn primary" data-sbx="create" disabled>KONFIRMASI &amp; BUAT PAKET UJI</button><div class="sbx-small" style="margin-top:7px">Satu tombol mengirim satu paket ke Sandbox. Tidak ada sinkronisasi ke order toko.</div><div id="sbxCreateResult" class="sbx-status" style="margin-top:10px">Belum ada create shipment.</div><div style="height:1px;background:#ddd;margin:14px 0"></div><h3>07B · follow-up request</h3><p>AWB dapat diterbitkan setelah request diterima. Cek dengan order ID; cetak label hanya setelah AWB tersedia.</p><div class="sbx-two"><div class="sbx-field"><label>Order ID eksperimen</label><input id="sbxFollowupOrderId" placeholder="FTRS-SBX-..."></div><div class="sbx-field"><label>AWB (terisi dari tracking)</label><input id="sbxFollowupAwb" placeholder="Menunggu AWB"></div></div><div class="sbx-field" style="margin-top:9px"><label>Pickup number / Payment ID</label><input id="sbxFollowupPaymentRef" placeholder="XID-... atau Payment ID"></div><div class="sbx-row" style="margin-top:9px"><button class="sbx-btn primary" data-sbx="track">CEK TRACKING / AWB</button><button class="sbx-btn" data-sbx="print-awb" disabled>CETAK LABEL PDF</button><button class="sbx-btn" data-sbx="webhook-events">CEK EVENT WEBHOOK</button><button class="sbx-btn primary" data-sbx="set-callback">DAFTARKAN CALLBACK SANDBOX</button><button class="sbx-btn primary" data-sbx="payment-check" disabled>CEK STATUS QRIS</button></div><div id="sbxPaymentResult" class="sbx-status" style="margin-top:10px">Belum ada nomor pembayaran Non-COD.</div><div id="sbxFollowupResult" class="sbx-status" style="margin-top:10px">Belum ada pemeriksaan tracking.</div><div id="sbxWebhookResult" class="sbx-status" style="margin-top:10px">Belum ada event webhook yang dibaca.</div><div id="sbxCallbackResult" class="sbx-status" style="margin-top:10px">Panel ini tidak membaca status callback akun secara langsung. Konfirmasi pendaftaran akan muncul setelah aksi daftar dijalankan dari browser ini.</div></section>' +
  '<section class="sbx-grid"><div class="sbx-card"><h3>08 · catatan riset API</h3><div class="sbx-note"><b>Coverage:</b> mapping wilayah KiriminAja menyatukan area mitra, tetapi layanan mengikuti cakupan masing-masing kurir.</div><div class="sbx-note" style="margin-top:7px"><b>Pricing:</b> hasil membawa service, service_type, cost, cod, drop, dan setting.cod_fee_amount. Gunakan cost yang sama saat create.</div><div class="sbx-note" style="margin-top:7px"><b>Drop-off:</b> drop pada pricing memberi informasi dukungan drop-off. Pada payload create, drop=false berarti pickup.</div><div class="sbx-note" style="margin-top:7px"><b>Schedule:</b> request_pickup tetap mensyaratkan field schedule tingkat pengiriman; pilihan Drop Off diatur melalui package.drop=true, bukan dengan menghapus schedule.</div><div class="sbx-note" style="margin-top:7px"><b>Pickup:</b> jadwal berasal dari /api/mitra/v2/schedules. Tarif bukan jaminan kurir menerima pickup di origin.</div><div class="sbx-row" style="margin-top:10px"><a class="sbx-btn" href="https://developer.kiriminaja.com/" target="_blank" rel="noopener">DEVELOPER REFERENCE ↗</a><a class="sbx-btn" href="https://github.com/kiriminaja/docs" target="_blank" rel="noopener">API DOCS ↗</a></div></div><div class="sbx-card"><div class="sbx-row" style="justify-content:space-between"><div><h3>09 · riwayat eksperimen</h3><p>Disimpan lokal pada browser ini.</p></div><button class="sbx-btn" data-sbx="clear-history">HAPUS</button></div><div id="sbxHistory" class="sbx-history"></div></div></section>' +
  '<section class="sbx-card"><h3>10 · template UAT KiriminAja</h3><p>Pilih satu skenario. Berat, dimensi, metode pembayaran, dan asuransi akan terisi otomatis. Bagian ini hanya menyiapkan form—paket baru dibuat setelah kamu menekan tombol create di atas.</p><div class="sbx-note"><b>Kelompok A:</b> berat aktual 3.000 g · dimensi 10×10×10 cm.<br><b>Kelompok B:</b> berat aktual 1.000 g · dimensi 30×30×30 cm.</div><div class="sbx-two" style="margin-top:10px"><button class="sbx-btn" data-sbx="uat-preset" data-preset="4">POIN 4 · NON-COD · 3 KG</button><button class="sbx-btn" data-sbx="uat-preset" data-preset="5">POIN 5 · NON-COD + ASURANSI · 3 KG</button><button class="sbx-btn" data-sbx="uat-preset" data-preset="6">POIN 6 · NON-COD · 1 KG</button><button class="sbx-btn" data-sbx="uat-preset" data-preset="7">POIN 7 · NON-COD + ASURANSI · 1 KG</button><button class="sbx-btn" data-sbx="uat-preset" data-preset="8">POIN 8 · COD · 3 KG</button><button class="sbx-btn" data-sbx="uat-preset" data-preset="9">POIN 9 · COD + ASURANSI · 3 KG</button><button class="sbx-btn" data-sbx="uat-preset" data-preset="10">POIN 10 · COD · 1 KG</button><button class="sbx-btn" data-sbx="uat-preset" data-preset="11">POIN 11 · COD + ASURANSI · 1 KG</button></div><div id="sbxUatPresetStatus" class="sbx-status" style="margin-top:10px">Belum ada template dipilih. Pilih salah satu poin di atas.</div><div class="sbx-small">Setelah memilih template, kembali ke bagian 04 untuk cek tarif lalu bagian 07 untuk membuat paket. Pilihan kurir, penerima uji, jadwal, dan persetujuan data uji tetap harus diperiksa.</div></section>' +
  '</div>';

  async function applyUatPreset(point){
    const p=Number(point);const volumetric=p===6||p===7||p===10||p===11;const cod=p>=8;const insured=[5,7,9,11].includes(p);
    const values={sbxWeight:volumetric?1000:3000,sbxWidth:volumetric?30:10,sbxLength:volumetric?30:10,sbxHeight:volumetric?30:10,sbxPayment:cod?'cod':'non_cod',sbxInsurance:insured?'1':'0',sbxRecipientName:'Dias Adhitya Purnama Putra',sbxRecipientPhone:'081910421976',sbxRecipientAddress:'Wedomartani, Ngemplak, Sleman, DI Yogyakarta 55584',sbxRecipientZip:'55584',sbxAddressQuery:'Wedomartani Ngemplak Sleman 55584',sbxSenderPhone:'081910421976'};
    for(const [id,value] of Object.entries(values)){const el=$(id);if(el)el.value=String(value);}
    state.selected=null;state.rates=[];const rates=$('sbxRates');if(rates)rates.innerHTML='';const raw=$('sbxPricingRaw');if(raw)raw.innerHTML='';const count=$('sbxRateCount');if(count)count.textContent='0';
    status('sbxPricingStatus','Template UAT poin '+p+' diterapkan. Silakan cek tarif untuk kombinasi baru.','ok');
    status('sbxUatPresetStatus','POIN '+p+' SIAP · penerima Dias Adhitya Purnama Putra · Wedomartani, Ngemplak, Sleman 55584 · '+(cod?'COD':'NON-COD')+' · '+(volumetric?'1.000 g / 30×30×30 cm':'3.000 g / 10×10×10 cm')+' · Asuransi '+(insured?'aktif':'nonaktif')+'. Mencari ID wilayah resmi…','ok');
    updateMetrics();
    try{await searchAddress();const i=state.addresses.findIndex(x=>/wedomartani/i.test(String(x.full_address||x.label||''))&&/ngemplak/i.test(String(x.full_address||x.label||'')));if(i>=0){const select=$('sbxAddressSelect');if(select)select.value=String(i);chooseAddress(i);status('sbxUatPresetStatus','POIN '+p+' SIAP · identitas penerima dan alamat terisi; ID wilayah tujuan diambil dari Address API. Silakan cek tarif.','ok');}else{status('sbxUatPresetStatus','Data penerima terisi. Address API belum mengembalikan kecocokan Wedomartani; pilih hasil alamat secara manual sebelum cek tarif.','bad');}}catch(e){status('sbxUatPresetStatus','Data penerima terisi, tetapi lookup ID wilayah gagal: '+e.message,'bad');}
    $('sbxWeight')?.scrollIntoView({behavior:'smooth',block:'center'});
  }

  async function api(path,method,body) {
    const token=typeof deps.getAdminToken==='function'?await deps.getAdminToken():'';
    const headers={'Accept':'application/json'}; if(token)headers.Authorization='Bearer '+token;
    if(body!==undefined&&body!==null)headers['Content-Type']='application/json';
    const res=await fetch(API+path,{method:method||'GET',headers,body:body==null?undefined:JSON.stringify(body)});
    const raw=await res.text();let data;try{data=JSON.parse(raw)}catch{data={raw}};
    if(!res.ok||data.ok===false||data.status===false){const err=new Error(data.error||data.text||data.message||raw||('HTTP '+res.status));err.data=data;err.status=res.status;throw err;}
    return data;
  }
  function toast(m,bad){if(deps.toast)deps.toast(m,bad);}
  function status(id,text,kind){const el=$(id);if(el){el.className='sbx-status'+(kind?' '+kind:'');el.textContent=text;}}
  function addHistory(row){state.history.unshift({at:new Date().toISOString(),...row});state.history=state.history.slice(0,25);try{localStorage.setItem(histKey,JSON.stringify(state.history));}catch{}renderHistory();}
  function renderHistory(){const box=$('sbxHistory');if(!box)return;if(!state.history.length){box.innerHTML='<div class="sbx-small">Belum ada eksperimen.</div>';return;}box.innerHTML=state.history.map(x=>'<div class="sbx-hrow"><div><b>'+esc(x.title||x.type)+'</b><br><span>'+esc(new Date(x.at).toLocaleString('id-ID'))+'</span></div><b>'+esc(x.result||'-')+'</b></div>').join('');}
  function packageParams(){const w=n($('sbxWidth').value),l=n($('sbxLength').value),h=n($('sbxHeight').value),weight=n($('sbxWeight').value),vol=Math.ceil(w*l*h/6);return{origin:n($('sbxOriginDistrict').value),originSub:n($('sbxOriginSubdistrict').value),destination:n($('sbxDestDistrict').value),destinationSub:n($('sbxDestSubdistrict').value),weight,itemValue:n($('sbxItemValue').value),width:w,length:l,height:h,volumetric:vol,billable:Math.max(weight,vol),insurance:n($('sbxInsurance').value)};}
  function rateInfo(r){return{cod:yes(r.cod),drop:yes(r.drop),fee:n(r.setting?.cod_fee_amount??r.cod_fee_amount),insurance:n(r.insurance),forceInsurance:yes(r.force_insurance)};}
  function updateMetrics(){const p=packageParams();$('sbxVolumetric').textContent=p.volumetric;$('sbxBillable').textContent=p.billable;$('sbxOriginRoute').textContent=p.origin+'/'+p.originSub;$('sbxDestinationRoute').textContent=p.destination+'/'+p.destinationSub;renderSelected();}
  function renderSelected(){
    const box=$('sbxCodPreview'),button=$('[data-sbx="create"]');if(!state.selected){box.textContent='Pilih satu layanan dari hasil tarif.';box.className='sbx-status';if(button)button.disabled=true;return;}
    const r=state.selected,p=packageParams(),d=rateInfo(r),ins=(p.insurance||d.forceInsurance)?d.insurance:0,cod=p.itemValue+n(r.cost)+ins+d.fee,payment=$('sbxPayment').value;
    if(button)button.textContent=payment==='credit'?'BAYAR ONGKIR & BUAT PAKET (KA CREDIT)':payment==='non_cod'?'BUAT PAKET NON-COD (QRIS)':'BUAT PAKET COD';
    box.className='sbx-status'+(d.cod?' ok':'');box.textContent=(r.service_name||r.service)+' · '+r.service_type+'\nOngkir: '+rp(r.cost)+'\nNilai barang: '+rp(p.itemValue)+'\nAsuransi: '+rp(ins)+'\nFee COD: '+(d.cod?rp(d.fee):'Non-COD')+'\nTotal COD: '+(d.cod?rp(cod):'Tidak tersedia')+'\nCOD didukung: '+(d.cod?'Ya':'Tidak')+'\nDrop-off didukung: '+(d.drop?'Ya':'Tidak')+'\nPickup: tetap harus dibuktikan melalui create test.';
    const receiver=$('sbxRecipientName').value.trim()&&$('sbxRecipientPhone').value.trim()&&$('sbxRecipientAddress').value.trim()&&$('sbxRecipientZip').value.trim();
    const schedule=String($('sbxCreateSchedule')?.value||'').trim();
    if(button)button.disabled=!(receiver&&p.destination&&p.destinationSub&&schedule&&$('sbxTestDataConsent').checked&&(payment!=='cod'||d.cod)&&(payment!=='credit'||true));
    $('sbxCreatePreview').textContent='Layanan: '+(r.service_name||r.service)+' / '+r.service_type+'\nMetode: '+$('sbxMethod').value+'\nPembayaran: '+payment+'\nJadwal: '+(schedule||'Belum tersedia')+'\nOngkir: '+rp(r.cost)+'\nAsuransi: '+rp(ins)+'\nEstimasi COD: '+(payment==='cod'&&d.cod?rp(cod):'—');
  }
  function renderRates(){
    const box=$('sbxRates');$('sbxRateCount').textContent=state.rates.length;
    if(!state.rates.length){box.innerHTML='<div class="sbx-small">Tidak ada hasil.</div>';renderSelected();return;}
    const group=$('sbxGroupFilter').value;
    box.innerHTML=state.rates.filter(r=>!group||String(r.group||'')===group).map(r=>{
      const i=state.rates.indexOf(r),d=rateInfo(r),active=state.selected===r;
      return '<div class="sbx-rate '+(active?'selected':'')+'"><div class="sbx-ratehead"><div><strong>'+esc(r.service_name||r.service)+'</strong><div class="sbx-small">'+esc(r.service)+' · '+esc(r.service_type)+' · ETA '+esc(r.etd||'-')+'</div></div><div class="sbx-price">'+rp(r.cost)+'</div></div><div class="sbx-tags"><span class="sbx-tag '+(d.cod?'y':'n')+'">COD '+(d.cod?'YA':'TIDAK')+'</span><span class="sbx-tag '+(d.drop?'y':'n')+'">DROP-OFF '+(d.drop?'YA':'TIDAK')+'</span><span class="sbx-tag">'+esc(r.group||'tanpa grup')+'</span>'+(d.forceInsurance?'<span class="sbx-tag y">ASURANSI WAJIB</span>':'')+(d.cod?'<span class="sbx-tag">FEE '+rp(d.fee)+'</span>':'')+'</div><div class="sbx-row"><button class="sbx-btn '+(active?'dark':'')+'" data-sbx="select-rate" data-index="'+i+'">'+(active?'TERPILIH ✓':'PILIH LAYANAN')+'</button><button class="sbx-btn" data-sbx="services" data-code="'+esc(r.service)+'">DETAIL KURIR</button><button class="sbx-btn" data-sbx="raw-rate" data-index="'+i+'">JSON</button></div></div>';
    }).join('');renderSelected();
  }
  async function checkHealth(){status('sbxHealth','Memeriksa Worker…');try{const d=await api('/health');status('sbxHealth','Worker: '+d.worker+'\nEnvironment: '+String(d.environment).toUpperCase()+'\nAPI key configured: '+(d.apiKeyConfigured?'Ya':'Tidak')+'\nKV: '+(d.storageConfigured?'Ya':'Tidak'),d.apiKeyConfigured&&d.environment==='sandbox'?'ok':'bad');addHistory({type:'health',title:'Tes koneksi',result:String(d.environment).toUpperCase()});}catch(e){status('sbxHealth',e.message,'bad');}}
  function scheduleOptionLabel(slot){
    const raw=String(slot?.clock||'').trim();
    const iso=raw.includes('T')?raw:raw.replace(' ','T');
    const zoned=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso)?iso:iso+'+07:00';
    const date=new Date(zoned);
    if(!Number.isFinite(date.getTime()))return raw+' · tersedia';
    const day=new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(date);
    const start=new Intl.DateTimeFormat('id-ID',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Jakarta'}).format(date);
    const end=(String(slot?.until||'').match(/\d{2}:\d{2}/)||[])[0]||'';
    return day+' · '+start+(end?'–'+end:'')+' WIB';
  }
  function renderScheduleOptions(preferred=""){
    const el=$('sbxCreateSchedule');if(!el)return;
    const now=Date.now()/1000;
    const active=state.schedules.filter(x=>x&&!["true","1"].includes(String(x.libur).toLowerCase())&&n(x.expired)>now&&String(x.clock||"").trim().length>=10)
      .sort((a,b)=>String(a.clock).trim().localeCompare(String(b.clock).trim())||n(a.expired)-n(b.expired));
    const chosen=active.find(x=>String(x.clock).trim()===preferred)||active[0]||null;
    el.innerHTML=active.length?active.map(x=>{const v=String(x.clock).trim();return '<option value="'+esc(v)+'"'+(chosen&&String(chosen.clock).trim()===v?' selected':'')+'>'+esc(scheduleOptionLabel(x))+'</option>'}).join(''):'<option value="">Tidak ada jadwal aktif — periksa ulang</option>';
    el.disabled=!active.length;return chosen?String(chosen.clock).trim():'';
  }
  async function loadMaster(){
    status('sbxHealth','Memuat master data…');
    try{
      const v=await Promise.all([api('/api/couriers','POST',{}),api('/api/courier-groups','POST',{}),api('/api/schedules','POST',{})]);
      state.couriers=Array.isArray(v[0].datas)?v[0].datas:[];state.groups=Array.isArray(v[1].datas)?v[1].datas:[];state.schedules=Array.isArray(v[2].schedules)?v[2].schedules:[];renderScheduleOptions();renderSelected();
      $('sbxCourierCount').textContent=state.couriers.length;$('sbxGroupCount').textContent=state.groups.length;$('sbxScheduleCount').textContent=state.schedules.filter(x=>!x.libur&&n(x.expired)>Date.now()/1000).length;
      $('sbxCouriers').innerHTML=state.couriers.map(x=>'<span class="sbx-tag">'+esc(x.name)+' · '+esc(x.code)+'</span>').join(' ');
      $('sbxGroups').innerHTML=state.groups.map(x=>'<span class="sbx-tag">'+esc(x.name)+' · '+esc(x.code)+'</span>').join(' ');
      $('sbxCourierFilter').innerHTML='<option value="">Semua kurir</option>'+state.couriers.map(x=>'<option value="'+esc(x.code)+'">'+esc(x.name)+' ('+esc(x.code)+')</option>').join('');
      $('sbxServiceCourier').innerHTML='<option value="">Pilih kurir</option>'+state.couriers.map(x=>'<option value="'+esc(x.code)+'">'+esc(x.name)+' ('+esc(x.code)+')</option>').join('');
      $('sbxGroupFilter').innerHTML='<option value="">Semua grup</option>'+state.groups.map(x=>'<option value="'+esc(x.code)+'">'+esc(x.name)+'</option>').join('');
      status('sbxSchedules',state.schedules.map(x=>x.clock+' sampai '+(x.until||'-')+' · '+(x.libur?'LIBUR':'tersedia')).join('\n')||'Tidak ada jadwal.','ok');
      status('sbxHealth','Master data dimuat.\nKurir: '+state.couriers.length+'\nGrup: '+state.groups.length+'\nJadwal: '+state.schedules.length,'ok');
      $('sbxMasterRaw').innerHTML='<details class="sbx-details"><summary>JSON master data</summary><pre>'+esc(JSON.stringify({couriers:v[0],groups:v[1],schedules:v[2]},null,2))+'</pre></details>';
      addHistory({type:'master',title:'Muat master data',result:state.couriers.length+' kurir'});
    }catch(e){status('sbxHealth',e.message,'bad');}
  }
  async function searchAddress(){
    const q=$('sbxAddressQuery').value.trim();if(q.length<3)return toast('Cari alamat minimal 3 karakter.',true);
    $('sbxAddressResults').textContent='Mencari…';
    try{
      const d=await api('/api/addresses?search='+encodeURIComponent(q));state.addresses=Array.isArray(d.data)?d.data:[];
      $('sbxAddressResults').innerHTML='<div class="sbx-field"><label>Hasil Address API</label><select id="sbxAddressSelect"><option value="">Pilih alamat</option>'+state.addresses.map((x,i)=>'<option value="'+i+'">'+esc(x.full_address||x.label||('Alamat '+(i+1)))+'</option>').join('')+'</select></div>';
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>JSON address lookup</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details>';
      addHistory({type:'address',title:'Address lookup '+q,result:state.addresses.length+' hasil'});
    }catch(e){$('sbxAddressResults').textContent=e.message;}
  }
  function chooseAddress(i){
    const x=state.addresses[n(i)];if(!x)return;const full=String(x.full_address||x.label||''),zip=full.match(/\b\d{5}\b/);
    $('sbxRecipientAddress').value=full;$('sbxRecipientZip').value=x.zipcode||x.postal_code||(zip?zip[0]:'');
    $('sbxDestDistrict').value=x.district_id||x.kecamatan_id||'';$('sbxDestSubdistrict').value=x.subdistrict_id||x.kelurahan_id||'';
    $('sbxDestLat').value=x.latitude||x.lat||'';$('sbxDestLng').value=x.longitude||x.long||x.lng||'';updateMetrics();
  }
  async function loadDistricts(){
    const city=n($('sbxCityId').value);
    if(!city)return toast('Isi ID kabupaten terlebih dahulu.',true);
    $('sbxDistrictResult').textContent='Memuat kecamatan…';
    try{
      const d=await api('/api/districts','POST',{kabupaten_id:city});
      const rows=Array.isArray(d.datas)?d.datas:Array.isArray(d.data)?d.data:[];
      $('sbxDistrictResult').innerHTML='<div class="sbx-field"><label>Daftar kecamatan</label><select id="sbxDistrictChoice"><option value="">Pilih kecamatan</option>'+rows.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.kecamatan_name||x.name)+' · '+esc(x.id)+'</option>').join('')+'</select></div>';
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>JSON kecamatan</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details>';
      addHistory({type:'coverage',title:'Coverage district '+city,result:rows.length+' kecamatan'});
    }catch(e){$('sbxDistrictResult').textContent=e.message;}
  }
  async function loadSubdistricts(){
    const id=n($('sbxDistrictChoice')?.value||$('sbxDestDistrict').value);
    if(!id)return toast('Pilih atau isi ID kecamatan terlebih dahulu.',true);
    $('sbxSubdistrictResult').textContent='Memuat kelurahan…';
    try{
      const d=await api('/api/subdistricts','POST',{kecamatan_id:id});
      const rows=Array.isArray(d.results)?d.results:Array.isArray(d.datas)?d.datas:[];
      $('sbxSubdistrictResult').innerHTML='<div class="sbx-field"><label>Daftar kelurahan</label><select id="sbxSubdistrictChoice"><option value="">Pilih kelurahan</option>'+rows.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.kelurahan_name||x.name)+' · '+esc(x.id)+'</option>').join('')+'</select></div>';
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>JSON kelurahan</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details>';
      addHistory({type:'coverage',title:'Coverage subdistrict '+id,result:rows.length+' kelurahan'});
    }catch(e){$('sbxSubdistrictResult').textContent=e.message;}
  }
  async function pricing(){
    const p=packageParams(),filter=$('sbxCourierFilter').value;
    if(!p.origin||!p.originSub||!p.destination||!p.destinationSub)return toast('ID kecamatan dan kelurahan asal/tujuan wajib lengkap.',true);
    const body={origin:p.origin,subdistrict_origin:p.originSub,destination:p.destination,subdistrict_destination:p.destinationSub,weight:p.weight,item_value:p.itemValue,width:p.width,length:p.length,height:p.height,insurance:p.insurance,courier:filter?[filter]:[]};
    status('sbxPricingStatus','Meminta shipping_price…');$('sbxRates').innerHTML='';state.rates=[];state.selected=null;renderSelected();
    try{
      const d=await api('/api/pricing','POST',body);state.rates=Array.isArray(d.results)?d.results:Array.isArray(d.datas)?d.datas:Array.isArray(d.data)?d.data:[];
      renderRates();const x=d.details||{};
      status('sbxPricingStatus','Status: '+d.status+'\nHasil: '+state.rates.length+'\nRute: '+(x.origin_district_id||p.origin)+'/'+(x.origin_subdistrict_id||p.originSub)+' → '+(x.destination_district_id||p.destination)+'/'+(x.destination_subdistrict_id||p.destinationSub)+'\nBerat: '+p.weight+' g · volumetrik: '+p.volumetric+' g\nKurir: '+(filter||'semua')+'\n'+(d.text||''),state.rates.length?'ok':'bad');
      $('sbxPricingRaw').innerHTML='<details class="sbx-details" open><summary>JSON pricing mentah</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details>';
      addHistory({type:'pricing',title:'Pricing '+(filter||'semua kurir'),result:state.rates.length+' tarif'});
    }catch(e){status('sbxPricingStatus',e.message,'bad');addHistory({type:'pricing',title:'Pricing gagal',result:e.message});}
  }
  function selectRate(i){state.selected=state.rates[n(i)]||null;renderRates();toast(state.selected?(state.selected.service_name||state.selected.service)+' dipilih':'Tarif tidak ditemukan',!state.selected);}
  async function services(code){code=code||$('sbxServiceCourier').value;if(!code)return toast('Pilih kode kurir.',true);try{const d=await api('/api/courier-services','POST',{courier_code:code});$('sbxServices').innerHTML='<pre style="white-space:pre-wrap;overflow-wrap:anywhere;background:#111;color:#d8f5df;padding:10px;border-radius:9px">'+esc(JSON.stringify(d,null,2))+'</pre>';addHistory({type:'service',title:'Detail '+code,result:'berhasil'});}catch(e){$('sbxServices').textContent=e.message;}}
  async function schedules(){status('sbxSchedules','Meminta jadwal…');try{const d=await api('/api/schedules','POST',{});state.schedules=Array.isArray(d.schedules)?d.schedules:[];renderScheduleOptions($('sbxCreateSchedule')?.value||'');renderSelected();$('sbxScheduleCount').textContent=state.schedules.filter(x=>!x.libur&&n(x.expired)>Date.now()/1000).length;status('sbxSchedules',JSON.stringify(d,null,2),'ok');$('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>JSON jadwal</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details>';addHistory({type:'schedule',title:'Jadwal pickup',result:state.schedules.length+' slot'});}catch(e){status('sbxSchedules',e.message,'bad');}}
  async function checkCreditBalance(){
    status('sbxCreditBalance','Memeriksa saldo akun Sandbox KiriminAja…');
    try{
      const data=await api('/api/sandbox/credit-balance','POST',{});
      const balance=data?.results?.balance??data?.result?.balance??data?.data?.balance??data?.balance;
      if(balance!==undefined&&balance!==null&&Number.isFinite(Number(balance))){
        status('sbxCreditBalance','Saldo akun Sandbox: '+rp(balance)+'\nPeriksa kecukupan saldo sebelum trigger KA Credit. Saldo hanya dipotong setelah tombol create ditekan dan KiriminAja menerima request.','ok');
      }else{
        status('sbxCreditBalance','Respons saldo diterima, tetapi format balance belum dikenali. Periksa JSON diagnostik di bawah.','ok');
        $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>Respons credit balance</summary><pre>'+esc(JSON.stringify(data,null,2))+'</pre></details>';
      }
      addHistory({type:'balance',title:'Saldo KiriminAja Sandbox',result:balance!==undefined&&balance!==null?rp(balance):'response diterima'});
    }catch(e){
      status('sbxCreditBalance',e.message+'\nBelum ada shipment yang dibuat. Hubungi PIC KiriminAja bila endpoint saldo Sandbox tidak tersedia.','bad');
      addHistory({type:'balance',title:'Pemeriksaan saldo gagal',result:e.message.slice(0,80)});
    }
  }
  function renderPaymentPanel(){
    const btn=$('[data-sbx="payment-check"]'),box=$('sbxPaymentResult'),x=state.lastExperiment||{};
    const manualRef=String($('sbxFollowupPaymentRef')?.value||'').trim();
    const paymentId=String(x.paymentId||manualRef||x.pickupNumber||'').trim();
    if($('sbxFollowupPaymentRef')&&!$('sbxFollowupPaymentRef').value&&x.pickupNumber)$('sbxFollowupPaymentRef').value=x.pickupNumber;
    if(btn)btn.disabled=!paymentId||(x.paymentMode!=='non_cod'&&!manualRef)||x.createFailed===true;
    if(!box)return;
    const lines=[];
    if(x.paymentId)lines.push('Payment ID: '+x.paymentId);
    if(x.pickupNumber)lines.push('Pickup number: '+x.pickupNumber);
    if(!x.paymentId&&x.pickupNumber)lines.push('Pemeriksaan akan mencoba pickup number sebagai referensi pembayaran.');
    if(x.createFailed)lines.push('Create terakhir gagal. Tidak ada transaksi pembayaran untuk order ini.');
    if(x.creating)lines.push('Create sedang diproses. Belum ada ID pembayaran.');
    if(x.paymentStatus)lines.push('Status: '+x.paymentStatus);
    if(x.paymentStatusCode!==undefined&&x.paymentStatusCode!==null&&String(x.paymentStatusCode)!=='')lines.push('Status code: '+x.paymentStatusCode+' ('+(String(x.paymentStatusCode)==='9'?'belum dibayar':String(x.paymentStatusCode)==='0'?'sudah dibayar':'status provider belum dipetakan')+')');
    if(Number.isFinite(Number(x.paymentAmount))&&Number(x.paymentAmount)>0)lines.push('Nominal: '+rp(x.paymentAmount));
    if(x.paidAt)lines.push('Paid at: '+x.paidAt);
    if(!lines.length)lines.push('Belum ada Payment ID dari create Non-COD yang berhasil.');
    box.className='sbx-status'+(String(x.paymentStatusCode)==='0'||x.paidAt?' ok':'');
    box.textContent=lines.join('\n');
    const qrUrl=String(x.qrUrl||'').trim();
    const qrContent=String(x.qrContent||'').trim();
    const looksPlaceholder=v=>!v||/(some-random|placeholder|dummy|example|not available|null|undefined)/i.test(v);
    const actions=document.createElement('div');
    actions.className='sbx-payment-actions';
    let hasValidQr=false;
    if(!looksPlaceholder(qrUrl)&&/^https:\/\//i.test(qrUrl)){
      try{
        const u=new URL(qrUrl);
        if(u.protocol==='https:'&&u.hostname.includes('.')){
          const a=document.createElement('a');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.className='sbx-btn primary';a.textContent='BUKA QR PEMBAYARAN ↗';actions.appendChild(a);hasValidQr=true;
        }
      }catch{}
    }
    if(!looksPlaceholder(qrContent)&&(/^(000201|https:\/\/)/i.test(qrContent))){
      const qrWrap=document.createElement('div');qrWrap.style.cssText='display:flex;flex-direction:column;align-items:flex-start;gap:8px;width:100%;padding:12px;border:1px solid #ddd;border-radius:12px;background:#fff;box-sizing:border-box';
      const qrTitle=document.createElement('b');qrTitle.textContent='QRIS PEMBAYARAN';qrWrap.appendChild(qrTitle);
      const qrTarget=document.createElement('div');qrTarget.style.cssText='width:240px;max-width:100%;min-height:240px;display:grid;place-items:center;background:#fff';qrWrap.appendChild(qrTarget);
      const qrHint=document.createElement('div');qrHint.className='sbx-small';qrHint.textContent='Scan QR ini dari aplikasi pembayaran. Pastikan nominal sesuai sebelum konfirmasi.';qrWrap.appendChild(qrHint);
      actions.appendChild(qrWrap);hasValidQr=true;
      const details=document.createElement('details');details.className='sbx-details';
      const summary=document.createElement('summary');summary.textContent='Lihat payload QR (cadangan)';details.appendChild(summary);
      const pre=document.createElement('pre');pre.textContent=qrContent;details.appendChild(pre);actions.appendChild(details);
      const renderQr=()=>{
        if(typeof window.QRCode==='function'){
          qrTarget.innerHTML='';
          new window.QRCode(qrTarget,{text:qrContent,width:240,height:240,colorDark:'#111111',colorLight:'#ffffff',correctLevel:window.QRCode.CorrectLevel.M});
        }else{
          qrTarget.textContent='Generator QR belum termuat. Gunakan payload cadangan di bawah atau muat ulang lalu cek pembayaran lagi.';
          qrTarget.style.cssText+=';font:12px/1.4 var(--font-ui);color:#666;text-align:center;padding:12px';
        }
      };
      if(typeof window.QRCode==='function')renderQr();
      else{
        let loader=document.querySelector('script[data-ftrs-qrcode]');
        if(!loader){loader=document.createElement('script');loader.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';loader.async=true;loader.dataset.ftrsQrcode='1';document.head.appendChild(loader);}
        loader.addEventListener('load',renderQr,{once:true});
        loader.addEventListener('error',renderQr,{once:true});
      }
    }
    if(hasValidQr)box.appendChild(actions);
    else if(qrUrl||qrContent){
      const note=document.createElement('div');note.className='sbx-small';note.style.marginTop='10px';
      note.textContent='QR pembayaran belum diberikan dalam format yang valid oleh provider. Tombol pembayaran disembunyikan agar tidak membuka tautan placeholder.';
      box.appendChild(note);
    }
  }
  async function checkPaymentStatus(){
    const x=state.lastExperiment||{},manualRef=String($('sbxFollowupPaymentRef')?.value||'').trim(),paymentId=String(x.paymentId||manualRef||x.pickupNumber||'').trim();
    if(!paymentId||(x.paymentMode!=='non_cod'&&!manualRef)||x.createFailed===true)return toast('Masukkan Pickup number atau Payment ID dari create Non-COD.',true);
    status('sbxPaymentResult','Memeriksa status pembayaran ke KiriminAja…');
    try{
      const response=await api('/api/sandbox/payment','POST',{payment_id:paymentId});
      const payment=response.data||response.result||{};
      const code=payment.status_code===undefined||payment.status_code===null?'':String(payment.status_code);
      const packages=Array.isArray(payment.packages)?payment.packages:[];
      const packageWithAwb=packages.find(p=>p&&p.awb)||null;
      state.lastExperiment={...x,paymentMode:'non_cod',paymentId:x.paymentId||'',pickupNumber:x.pickupNumber||(paymentId.startsWith('XID-')?paymentId:''),paymentLookupRef:paymentId,paymentStatus:String(payment.status||((code==='0')?'paid':(code==='9')?'unpaid':'')),paymentStatusCode:code,paymentAmount:payment.amount??null,paidAt:payment.paid_at||null,qrContent:payment.qr_content||x.qrContent||'',awb:String(packageWithAwb?.awb||x.awb||'').trim(),paymentCheckedAt:new Date().toISOString()};
      try{localStorage.setItem(experimentKey,JSON.stringify(state.lastExperiment));}catch{}
      if(state.lastExperiment.awb){$('sbxFollowupAwb').value=state.lastExperiment.awb;$('[data-sbx="print-awb"]').disabled=false;}
      renderPaymentPanel();
      const paid=code==='0'||Boolean(payment.paid_at);
      status('sbxFollowupResult',paid?'Pembayaran terkonfirmasi. Cek Tracking / AWB untuk mengambil nomor resi.':'Pembayaran belum terkonfirmasi. Selesaikan QR/payment terlebih dahulu; AWB belum bisa diasumsikan terbit.',paid?'ok':'');
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>Respons payment mentah</summary><pre>'+esc(JSON.stringify(response,null,2))+'</pre></details>';
      addHistory({type:'payment',title:'Status pembayaran '+paymentId,result:paid?'PAID':'UNPAID / PENDING'});
    }catch(e){
      status('sbxPaymentResult',e.message+'\nPayment ID: '+paymentId,'bad');
      addHistory({type:'payment',title:'Cek pembayaran gagal',result:e.message.slice(0,80)});
    }
  }
  async function createShipment(){
    const r=state.selected;if(!r)return toast('Pilih tarif terlebih dahulu.',true);const p=packageParams(),method=$('sbxMethod').value,payment=$('sbxPayment').value,d=rateInfo(r),schedule=String($('sbxCreateSchedule')?.value||'').trim();
    if(!schedule)return toast('Muat jadwal aktif dan pilih jadwal pengiriman.',true);if(payment==='cod'&&!d.cod)return toast('Tarif ini tidak mendukung COD.',true);if(!$('sbxTestDataConsent').checked)return toast('Konfirmasi data penerima uji.',true);
    const id='FTRS-SBX-'+Date.now().toString().slice(-10);
    const body={order_id:id,courier_code:r.service,service_type:r.service_type,method,payment_mode:payment,schedule,insurance:$('sbxInsurance').value==='1',
      sender:{name:$('sbxSenderName').value.trim(),phone:$('sbxSenderPhone').value,address:$('sbxSenderAddress').value.trim(),zipcode:$('sbxSenderZip').value,kecamatan_id:p.origin,kelurahan_id:p.originSub,latitude:n($('sbxOriginLat').value),longitude:n($('sbxOriginLng').value)},
      recipient:{name:$('sbxRecipientName').value.trim(),phone:$('sbxRecipientPhone').value.trim(),address:$('sbxRecipientAddress').value.trim(),zipcode:$('sbxRecipientZip').value,district_id:p.destination,subdistrict_id:p.destinationSub,latitude:n($('sbxDestLat').value),longitude:n($('sbxDestLng').value)},
      package:{item_name:'Paket Uji FTRS',item_value:p.itemValue,weight:p.weight,width:p.width,length:p.length,height:p.height,qty:1}};
    const fee=n(r.setting?.cod_fee_amount??r.cod_fee_amount),ins=(p.insurance||d.forceInsurance)?n(r.insurance):0,amount=payment==='cod'?p.itemValue+n(r.cost)+ins+fee:0;
    if(!confirm('Kirim satu paket ke KiriminAja SANDBOX?\n'+(r.service_name||r.service)+' '+r.service_type+'\nMetode: '+method+'\nJadwal: '+schedule+'\nPembayaran: '+payment+'\nOngkir: '+rp(r.cost)+'\nAsuransi: '+rp(ins)+'\nCOD: '+(payment==='cod'?rp(amount):'Non-COD')+'\nID: '+id+'\n\nGunakan hanya data penerima uji yang diizinkan.'))return;
    const btn=$('[data-sbx="create"]');btn.disabled=true;
    state.lastExperiment={orderId:id,paymentMode:payment,creating:true,createdAt:new Date().toISOString(),courier:r.service_name||r.service,serviceType:r.service_type};
    try{localStorage.setItem(experimentKey,JSON.stringify(state.lastExperiment));}catch{}
    $('sbxFollowupOrderId').value=id;$('sbxFollowupAwb').value='';$('[data-sbx="print-awb"]').disabled=true;renderPaymentPanel();
    status('sbxFollowupResult','Create sedang diproses untuk '+id+'. Follow-up eksperimen sebelumnya sudah dipisahkan.');
    status('sbxCreateResult',payment==='credit'?'Trigger KA Credit dikonfirmasi. Memeriksa saldo lalu mengirim request_pickup dengan payment_method=credit…':'Mengirim request_pickup v6.2 ke KiriminAja Sandbox…');
    try{
      const d=await api('/api/sandbox/create','POST',body),m=d.experiment||{},packageResult=Array.isArray(d.details)?d.details[0]:(d.data?.details?.[0]||{}),awb=String(packageResult.awb||d.awb||'').trim(),paymentData=d.data||{},pickupNumber=String(d.pickup_number||paymentData.pickup_number||'').trim(),paymentId=String(d.payment_id||paymentData.payment_id||'').trim(),qrUrl=String(d.qr_url||paymentData.qr_url||'').trim(),paymentStatus=String(d.payment_status||paymentData.payment_status||'').trim();
      state.lastExperiment={orderId:id,pickupNumber,paymentId,paymentMode:payment,qrUrl,paymentStatus,awb,courier:m.courier_name||m.courier||r.service,serviceType:m.service_type||r.service_type,createdAt:new Date().toISOString()};
      try{localStorage.setItem(experimentKey,JSON.stringify(state.lastExperiment));}catch{}
      $('sbxFollowupOrderId').value=id;$('sbxFollowupAwb').value=awb;
      $('[data-sbx="print-awb"]').disabled=!awb;
      renderPaymentPanel();
      status('sbxCreateResult','PICKUP REQUEST DITERIMA ✓\nOrder ID: '+id+'\nKurir: '+(m.courier_name||m.courier||r.service)+' · '+(m.service_type||r.service_type)+'\nOngkir: '+rp(m.shipping_cost||r.cost)+'\nCOD: '+rp(m.cod||0)+'\nPickup number: '+(pickupNumber||'tidak diberikan')+'\nAWB: '+(awb?(/^MOCK-/i.test(awb)?'MOCK · SANDBOX ONLY — '+awb:awb):'BELUM TERBIT — cek tracking setelah diproses'),'ok');
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>Respons create mentah</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details>';
      status('sbxFollowupResult','Request pickup sudah diterima.\nPickup number: '+(pickupNumber||'—')+'\nNon-COD payment: '+(payment==='non_cod'?(paymentStatus||'menunggu status QRIS'):'tidak diperlukan')+'\nAWB: '+(awb||'menunggu pembayaran / event processed_packages / Tracking API.'));
      addHistory({type:'create',title:'Create '+(m.courier_name||r.service),result:(pickupNumber||id)+' · '+(awb?'AWB '+awb:'AWB pending')});toast('PICKUP REQUEST DITERIMA ✓');
    }catch(e){
      const payload={http_status:e.status||null,step:e.data?.step||null,error:e.message,provider_detail:e.data?.detail||null,diagnostic:e.data?.diagnostic||null,experiment:e.data?.experiment||null};
      const lines=[e.message];
      if(e.status)lines.push('HTTP aplikasi: '+e.status);
      if(e.data?.diagnostic?.upstream_http_status!==undefined)lines.push('HTTP KiriminAja: '+e.data.diagnostic.upstream_http_status);
      if(e.data?.step)lines.push('TAHAP: '+e.data.step);
      if(e.data?.detail)lines.push('DETAIL PROVIDER: '+JSON.stringify(e.data.detail,null,2));
      if(e.data?.diagnostic)lines.push('DIAGNOSTIK REQUEST: '+JSON.stringify(e.data.diagnostic,null,2));
      if(e.data?.experiment)lines.push('RINGKASAN EKSPERIMEN: '+JSON.stringify(e.data.experiment,null,2));
      state.lastExperiment={orderId:id,paymentMode:payment,createFailed:true,error:e.message,createdAt:new Date().toISOString(),courier:r.service_name||r.service,serviceType:r.service_type};
      try{localStorage.setItem(experimentKey,JSON.stringify(state.lastExperiment));}catch{}
      $('sbxFollowupOrderId').value=id;$('sbxFollowupAwb').value='';$('[data-sbx="print-awb"]').disabled=true;renderPaymentPanel();
      status('sbxFollowupResult','Create gagal untuk '+id+'. KiriminAja tidak menerima paket ini, jadi tracking/AWB dan pembayaran belum tersedia. Nomor eksperimen sebelumnya tidak dipakai.');
      status('sbxCreateResult',lines.join('\\n'),'bad');
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>Diagnostik create gagal (tanpa token / alamat / nomor telepon)</summary><pre>'+esc(JSON.stringify(payload,null,2))+'</pre></details>';
      addHistory({type:'create',title:'Create gagal',result:(e.data?.diagnostic?.upstream_text||e.message).slice(0,100)});
      toast('CREATE SANDBOX GAGAL',true);
    }
    finally{btn.disabled=false;renderSelected();}
  }

  async function trackExperiment(){
    const orderId=String($('sbxFollowupOrderId').value||'').trim();
    if(!/^FTRS-SBX-[A-Za-z0-9_-]{4,24}$/.test(orderId))return toast('Order ID Sandbox tidak valid.',true);
    if(state.lastExperiment?.createFailed===true&&state.lastExperiment.orderId===orderId)return toast('Create order ini gagal; KiriminAja tidak mencatat paketnya. Tidak ada tracking/AWB untuk diperiksa.',true);
    status('sbxFollowupResult','Meminta Tracking API berdasarkan order ID…');
    try{
      const data=await api('/api/sandbox/track','POST',{order_id:orderId});
      const detail=(data.details&&typeof data.details==='object'?data.details:data.data?.details&&typeof data.data.details==='object'?data.data.details:{});
      const previous=state.lastExperiment?.orderId===orderId?state.lastExperiment:{};
      const awb=String(detail.awb||data.awb||previous.awb||'').trim();
      const isMock=/^MOCK-/i.test(awb);
      const pickupNumber=previous.pickupNumber||'';
      const histories=Array.isArray(data.histories)?data.histories:Array.isArray(data.data?.histories)?data.data.histories:[];
      const webhookLatest=data.webhook_latest||null;
      const statusText=String(webhookLatest?.status||data.text||detail.status||(detail.delivered===true?'Paket telah diterima':detail.refunded===true?'Paket dikembalikan':'Belum ada keterangan status'));
      const statusCode=webhookLatest?.status_code??detail.status_code??data.status_code??'-';
      const delivered=webhookLatest?.method==='finished_packages'||detail.delivered===true;
      const refunded=['returned_packages','return_finished_packages'].includes(webhookLatest?.method)||detail.refunded===true;
      const shippedAt=detail.shipped_at||histories.find(h=>h.method==='shipped_packages')?.created_at||'-';
      const deliveredAt=detail.delivered_at||(webhookLatest?.method==='finished_packages'?webhookLatest.created_at:'-');
      const returnedAt=detail.refunded_at||(['returned_packages','return_finished_packages'].includes(webhookLatest?.method)?webhookLatest.created_at:'-');
      state.lastExperiment={...previous,orderId,pickupNumber,awb,courier:detail.service||previous.courier||'',serviceType:detail.service_name||previous.serviceType||'',status:statusText,statusCode,delivered,refunded,trackedAt:new Date().toISOString()};
      try{localStorage.setItem(experimentKey,JSON.stringify(state.lastExperiment));}catch{}
      $('sbxFollowupAwb').value=awb;
      $('[data-sbx="print-awb"]').disabled=!awb;
      const flag=delivered?'TERKIRIM':refunded?'RETUR':isMock?'AWB MOCK · SANDBOX':'STATUS DARI KIRIMINAJA';
      const mockNote=isMock?'<div class="sbx-note" style="margin-top:8px;border-left-color:#c18a00"><b>AWB SIMULASI.</b> Nomor berawalan MOCK- hanya untuk pengujian Sandbox, bukan resi kurir produksi.</div>':'';
      const timeline=histories.length?'<div class="sbx-timeline">'+histories.map(h=>'<div class="sbx-timeline-row"><b>'+esc(h.status||'Status tidak tersedia')+'</b><span>'+esc(h.created_at||'-')+' · Kode '+esc(h.status_code??'-')+(h.source==='webhook'?' · WEBHOOK':' · TRACKING API')+'</span></div>').join('')+'</div>':'<div class="sbx-small" style="margin-top:8px">Belum ada riwayat status dari Tracking API maupun webhook.</div>';
      const box=$('sbxFollowupResult');box.className='sbx-status ok';
      box.innerHTML='<b>'+esc(flag)+'</b>\nOrder ID: '+esc(orderId)+'\nAWB: '+esc(awb||'BELUM DITERBITKAN / BELUM DIKEMBALIKAN')+'\nKurir: '+esc(detail.service||'-')+' · '+esc(detail.service_name||'-')+'\nStatus: '+esc(statusText)+'\nKode status: '+esc(statusCode)+'\nDikirim: '+esc(shippedAt)+'\nDiterima: '+esc(deliveredAt)+'\nRetur: '+esc(returnedAt)+'\nRiwayat: '+histories.length+' entri'+mockNote+timeline;
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>Respons tracking mentah</summary><pre>'+esc(JSON.stringify(data,null,2))+'</pre></details>';
      addHistory({type:'tracking',title:'Tracking '+orderId,result:awb?(isMock?'MOCK AWB':'AWB '+awb):(histories.length+' riwayat')});
    }catch(e){
      const detail=e.data?.details||e.data?.detail||null;
      status('sbxFollowupResult',e.message+(detail?'\nDETAIL: '+JSON.stringify(detail):''),'bad');
      addHistory({type:'tracking',title:'Tracking '+orderId,result:'gagal · '+e.message.slice(0,70)});
    }
  }
  async function registerSandboxCallback(){
    const url='https://fucktherules-kiriminaja.gooletok.workers.dev/kiriminaja/webhook';
    const ok=confirm('Daftarkan URL callback ini ke akun KIRIMINAJA SANDBOX?\\n\\n'+url+'\\n\\nPerhatian: KiriminAja hanya mengizinkan satu callback. Jika Sandbox sudah memiliki callback lain, URL ini dapat menggantikannya. Production tidak akan diubah.');
    if(!ok)return;
    status('sbxCallbackResult','Mendaftarkan callback ke KiriminAja Sandbox…');
    try{
      const data=await api('/api/sandbox/set-callback','POST',{url});
      const ok= data.status===true || data.ok===true;
      if(ok){callbackRegistration={registeredAt:new Date().toISOString(),url};try{localStorage.setItem(callbackKey,JSON.stringify(callbackRegistration));}catch{}}
      status('sbxCallbackResult',(data.text||data.message||JSON.stringify(data,null,2))+'\\nURL: '+url,ok?'ok':'bad');
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>Respons pendaftaran callback mentah</summary><pre>'+esc(JSON.stringify(data,null,2))+'</pre></details>';
      addHistory({type:'callback',title:'Daftar callback Sandbox',result:ok?'berhasil':'respons diterima'});
      if(!ok)toast('Respons callback perlu diperiksa.',true);
    }catch(e){
      status('sbxCallbackResult',e.message,'bad');
      addHistory({type:'callback',title:'Daftar callback Sandbox',result:'gagal · '+e.message.slice(0,70)});
    }
  }
  async function checkWebhookEvents(){
    const orderId=String($('sbxFollowupOrderId').value||'').trim();
    if(!/^FTRS-SBX-[A-Za-z0-9_-]{4,24}$/.test(orderId))return toast('Order ID Sandbox tidak valid.',true);
    status('sbxWebhookResult','Memeriksa riwayat event dan percobaan callback terakhir…');
    try{
      const data=await api('/api/sandbox/events','POST',{order_id:orderId});
      const rows=Array.isArray(data.histories)?data.histories:[];
      const attempt=data.last_attempt||null;
      const box=$('sbxWebhookResult');
      box.className='sbx-status'+(rows.length?' ok':'');
      const diagnostics=attempt
        ? '\n\nDIAGNOSTIK CALLBACK TERAKHIR\nWaktu: '+esc(attempt.received_at||'-')+'\nEvent: '+esc(attempt.event_method||'-')+'\nAuthorization: '+(attempt.authorization_matches_configured_token?'COCOK':attempt.authorization_present?'TIDAK COCOK':'TIDAK DIKIRIM')+'\nHeader: '+esc(attempt.authorization_scheme||'-')+'\nPayload JSON: '+(attempt.payload_valid?'valid':'tidak valid')+'\nItem: '+esc(attempt.event_items??0)
        : '\n\nBelum ada request callback yang mencapai Worker untuk order ini.';
      if(!rows.length){
        box.textContent='Belum ada event webhook tersimpan untuk order ini.'+diagnostics;
      }else{
        box.innerHTML='<b>EVENT WEBHOOK KIRIMINAJA · '+rows.length+' ENTRI</b><div class="sbx-timeline">'+rows.slice().reverse().map(h=>'<div class="sbx-timeline-row"><b>'+esc(h.status||h.method||'Status tidak tersedia')+'</b><span>'+esc(h.created_at||'-')+' · '+esc(h.method||'-')+(h.awb?' · AWB '+esc(h.awb):'')+'</span></div>').join('')+'</div>';
        if(attempt)box.innerHTML+='<div class="sbx-note" style="margin-top:8px"><b>Authorization:</b> '+(attempt.authorization_matches_configured_token?'COCOK':'TIDAK COCOK')+' · '+esc(attempt.authorization_scheme||'-')+'</div>';
      }
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>Respons event dan diagnostik webhook</summary><pre>'+esc(JSON.stringify(data,null,2))+'</pre></details>';
      addHistory({type:'webhook',title:'Webhook '+orderId,result:rows.length+' event'+(attempt?' · auth '+(attempt.authorization_matches_configured_token?'ok':'gagal'):'')});
    }catch(e){
      status('sbxWebhookResult',e.message,'bad');
      addHistory({type:'webhook',title:'Webhook '+orderId,result:'gagal · '+e.message.slice(0,70)});
    }
  }
  async function printExperimentAwb(){
    const awb=String($('sbxFollowupAwb').value||'').trim();
    if(!awb)return toast('AWB belum tersedia. Cek tracking terlebih dahulu.',true);
    status('sbxFollowupResult','Meminta PDF label dari KiriminAja…');
    try{
      const data=await api('/api/sandbox/print-awb','POST',{awb});
      const url=data.data?.url||data.url||data.result?.url||data.data?.data?.url||'';
      let safe='';
      try{const parsed=new URL(url);if(parsed.protocol==='https:')safe=parsed.href;}catch{}
      const box=$('sbxFollowupResult');
      box.className='sbx-status ok';
      box.textContent='Permintaan cetak label berhasil.\nAWB: '+awb+'\nRespons: '+(data.text||'PDF diminta');
      if(safe)box.innerHTML+=' <a class="sbx-btn primary" href="'+esc(safe)+'" target="_blank" rel="noopener">BUKA LABEL PDF ↗</a>';
      $('sbxMasterRaw').innerHTML='<details class="sbx-details" open><summary>Respons print AWB mentah</summary><pre>'+esc(JSON.stringify(data,null,2))+'</pre></details>';
      addHistory({type:'print',title:'Print AWB '+awb,result:safe?'PDF URL tersedia':'respons diterima'});
    }catch(e){status('sbxFollowupResult',e.message,'bad');addHistory({type:'print',title:'Print AWB '+awb,result:'gagal · '+e.message.slice(0,70)});}
  }
  root.addEventListener('click',async e=>{
    const b=e.target.closest('[data-sbx]');if(!b)return;const a=b.dataset.sbx;
    try{
      if(a==='uat-preset')await applyUatPreset(b.dataset.preset);else if(a==='health')await checkHealth();else if(a==='credit-balance')await checkCreditBalance();else if(a==='master')await loadMaster();else if(a==='address')await searchAddress();else if(a==='districts')await loadDistricts();else if(a==='subdistricts')await loadSubdistricts();else if(a==='pricing')await pricing();
      else if(a==='select-rate')selectRate(b.dataset.index);else if(a==='services')await services(b.dataset.code);else if(a==='schedules')await schedules();else if(a==='create')await createShipment();else if(a==='payment-check')await checkPaymentStatus();else if(a==='track')await trackExperiment();else if(a==='print-awb')await printExperimentAwb();else if(a==='webhook-events')await checkWebhookEvents();else if(a==='set-callback')await registerSandboxCallback();
      else if(a==='raw-rate'){const r=state.rates[n(b.dataset.index)];$('sbxPricingRaw').innerHTML='<details class="sbx-details" open><summary>JSON layanan</summary><pre>'+esc(JSON.stringify(r,null,2))+'</pre></details>';}
      else if(a==='clear-rates'){state.rates=[];state.selected=null;$('sbxRates').innerHTML='';$('sbxPricingRaw').innerHTML='';$('sbxRateCount').textContent='0';status('sbxPricingStatus','Hasil direset.');renderSelected();}
      else if(a==='clear-history'){state.history=[];try{localStorage.removeItem(histKey);}catch{}renderHistory();}
    }catch(err){toast(err.message||String(err),true);}
  });
  root.addEventListener('change',e=>{
    const id=e.target.id;
    if(id==='sbxCreateSchedule')renderSelected();
    else if(id==='sbxAddressSelect')chooseAddress(e.target.value);
    else if(id==='sbxDistrictChoice'){$('sbxDestDistrict').value=e.target.value;state.selected=null;updateMetrics();}
    else if(id==='sbxSubdistrictChoice'){$('sbxDestSubdistrict').value=e.target.value;state.selected=null;updateMetrics();}
    else if(id==='sbxGroupFilter')renderRates();
    else if(['sbxWeight','sbxItemValue','sbxWidth','sbxLength','sbxHeight','sbxInsurance','sbxOriginDistrict','sbxOriginSubdistrict','sbxDestDistrict','sbxDestSubdistrict'].includes(id)){state.selected=null;updateMetrics();}
    else if(['sbxPayment','sbxMethod','sbxRecipientName','sbxRecipientPhone','sbxRecipientAddress','sbxRecipientZip'].includes(id))renderSelected();
    else if(id==='sbxTestDataConsent')renderSelected();else if(id==='sbxCourierFilter'){state.selected=null;renderSelected();}
  });
  function renderHistory(){const box=$('sbxHistory');if(!box)return;if(!state.history.length){box.innerHTML='<div class="sbx-small">Belum ada eksperimen.</div>';return;}box.innerHTML=state.history.map(x=>'<div class="sbx-hrow"><div><b>'+esc(x.title||x.type)+'</b><br><span>'+esc(new Date(x.at).toLocaleString('id-ID'))+'</span></div><b>'+esc(x.result||'-')+'</b></div>').join('');}
  function updateMetrics(){const p=packageParams();$('sbxVolumetric').textContent=p.volumetric;$('sbxBillable').textContent=p.billable;$('sbxOriginRoute').textContent=p.origin+'/'+p.originSub;$('sbxDestinationRoute').textContent=p.destination+'/'+p.destinationSub;renderSelected();}
  renderHistory();renderPaymentPanel();updateMetrics();
  if(callbackRegistration?.registeredAt){
    status('sbxCallbackResult','Pendaftaran callback Sandbox pernah dikonfirmasi dari browser ini pada '+new Date(callbackRegistration.registeredAt).toLocaleString('id-ID')+'\\nURL: '+(callbackRegistration.url||'https://fucktherules-kiriminaja.gooletok.workers.dev/kiriminaja/webhook')+'\\nCatatan: ini catatan lokal browser, bukan pembacaan status callback terkini dari KiriminAja.','ok');
  }
  if(state.lastExperiment){$('sbxFollowupOrderId').value=state.lastExperiment.orderId||'';$('sbxFollowupAwb').value=state.lastExperiment.awb||'';$('[data-sbx="print-awb"]').disabled=!(state.lastExperiment.awb);status('sbxFollowupResult',state.lastExperiment.createFailed?'Create terakhir gagal untuk '+(state.lastExperiment.orderId||'-')+'. Paket tidak tercatat di KiriminAja; tracking/AWB tidak tersedia.':state.lastExperiment.creating?'Create masih diproses untuk '+(state.lastExperiment.orderId||'-')+'.':'Eksperimen terakhir: '+(state.lastExperiment.orderId||'-')+'\nPickup number: '+(state.lastExperiment.pickupNumber||'—')+'\nAWB: '+(state.lastExperiment.awb||'Menunggu AWB. Tekan CEK TRACKING / AWB untuk memeriksa status terbaru.'));}
  function show(){if(state.started)return;state.started=true;checkHealth();loadMaster();}
  return {show,refresh:show};
}