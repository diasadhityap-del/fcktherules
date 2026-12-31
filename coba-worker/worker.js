/* "Coba di badanmu" lewat foto: foto pembeli + foto kaos masuk, gambar pembeli memakai kaos itu keluar.
   Foto hanya lewat di memori: tidak ditulis ke database, log, atau penyimpanan lain. Yang dicatat (D1) cuma angka pemakaian per hari.
   Berhenti sebelum jatah gratis harian Workers AI (10.000 neuron) habis, jadi tidak menimbulkan biaya. */
const GAMBAR = '@cf/black-forest-labs/flux-2-klein-4b', LIHAT = '@cf/google/gemma-4-26b-a4b-it';
const BIAYA_GAMBAR = 115, BIAYA_LIHAT = 15, BATAS = 9000;
// foto produk FucktheRules dan Gloriam. ASAL di pengaturan Worker juga memuat alamat kedua toko
const KAOS = ['dfbxrouwf', 'dpkmdjfbt'].map(x => `https://res.cloudinary.com/${x}/image/upload/`);

const SABLON = 'Keep the printed graphic identical to image 1: same lettering, same colours, same size relative to the shirt, same position on the chest. Natural fabric folds and shading that match the light of the scene.';
const TETAP = 'Keep the face, hair, expression, body shape, pose, hands, phone, background, framing and lighting of image 0 exactly unchanged.';
const PERINTAH = {
    biasa: `Virtual try-on photo edit. Replace the top worn by the person in image 0 with the exact t-shirt shown in image 1. ${SABLON} Oversized boxy fit. Keep skirt and trousers as they are. ${TETAP}`,
    jaket: `Virtual try-on photo edit. The person in image 0 wears an open jacket or hoodie. Keep that jacket with its long sleeves exactly as it is and replace only the shirt under it with the exact t-shirt shown in image 1. ${SABLON} ${TETAP}`,
    tertutup: `Virtual try-on photo edit. The person in image 0 wears a headscarf and modest clothing with fully covered arms. Add the exact t-shirt shown in image 1 on top of the clothing they already wear, like a loose oversized layer. The original long sleeves stay fully visible, in their original colour, from the t-shirt sleeve down to the wrist, on both arms, with no bare skin. The headscarf keeps its colour, plain fabric and length, covers neck and shoulders, and its front end is swept over one shoulder so that the graphic on the chest of the t-shirt is visible. No graphic on the headscarf. The skirt or trousers stay as they are. ${SABLON} ${TETAP}`,
    tertutup2: `Virtual try-on photo edit. Dress the person in image 0 in the exact t-shirt shown in image 1. ${SABLON} Oversized boxy fit. Never show more skin than in image 0: the arms are covered in image 0, so a long sleeve undershirt in the original sleeve colour stays visible from the t-shirt sleeve down to the wrist. Keep the headscarf with the same length, drape and colour, lying over the t-shirt. Keep skirt and trousers as they are. ${TETAP}`
};
const TANYA_FOTO = 'Look at this photo. Answer with JSON only, no other text: {"people": number of people clearly in the foreground, "upper_body": true if the shoulders and chest of the main person are visible, "headscarf": true if the main person wears a hijab or headscarf, "scarf_over_chest": true if that headscarf hangs down over the middle of the chest so that it would hide a print on a shirt, "open_jacket": true if the main person wears an open jacket, hoodie or shirt over another shirt, "indecent": true if there is nudity or underwear, "small_child": true if the main person looks younger than about 13, "face_box": [ymin, xmin, ymax, xmax] of the face of the main person, scaled 0 to 1000}';
const PANJANG = p => p === 'tertutup' || p === 'tertutup2'
    ? `Virtual try-on photo edit. Dress the person in image 0 in the exact long sleeve t-shirt shown in image 1, with sleeves down to the wrists and no bare arms. ${SABLON} Oversized boxy fit. Keep the headscarf with the same length, drape and colour. Keep skirt and trousers as they are. ${TETAP}`
    : PERINTAH[p].replaceAll('t-shirt', 'long sleeve t-shirt') + ' The sleeves of that t-shirt reach down to the wrists.';

const json = (o, s, k) => new Response(JSON.stringify(o), { status: s, headers: { ...k, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const base64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };

const batasi = (janji, ms) => Promise.race([janji, new Promise((_, no) => setTimeout(() => no(new Error('lama')), ms))]);
async function lihat(env, foto, tanya, ulang = 1) {
    try {
        const r = await batasi(env.AI.run(LIHAT, { max_tokens: 160, temperature: 0, chat_template_kwargs: { enable_thinking: false }, messages: [{ role: 'user', content: [{ type: 'text', text: tanya }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + base64(foto) } }] }] }), 7000);
        const t = r?.choices?.[0]?.message?.content ?? r?.response ?? '';
        return typeof t === 'object' ? t : JSON.parse(String(t).match(/\{[\s\S]*\}/)[0]);
    } catch (e) { return ulang ? lihat(env, foto, tanya, ulang - 1) : { gagal: String(e && e.message || e).slice(0, 200) }; }
}
async function pakaikan(env, perintah, foto, kaos, lebar, tinggi) {
    const m = new FormData();
    m.append('prompt', perintah); m.append('width', String(lebar)); m.append('height', String(tinggi));
    m.append('input_image_0', new Blob([foto], { type: 'image/jpeg' }), 'foto.jpg'); m.append('input_image_1', new Blob([kaos], { type: 'image/jpeg' }), 'kaos.jpg');
    const b = new Response(m), r = await env.AI.run(GAMBAR, { multipart: { body: b.body, contentType: b.headers.get('content-type') } });
    return Uint8Array.from(atob(r.image), c => c.charCodeAt(0));
}

export default {
    async fetch(req, env) {
        const u = new URL(req.url), asal = req.headers.get('origin') || '', boleh = (env.ASAL || '').split(',').includes(asal);
        const k = boleh ? { 'access-control-allow-origin': asal, 'vary': 'origin', 'access-control-expose-headers': 'x-jalan,x-wajah' } : { 'vary': 'origin' };
        if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...k, 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400' } });
        const kunci = env.KUNCI && u.searchParams.get('k') === env.KUNCI, hari = new Date().toISOString().slice(0, 10);
        // halaman uji untuk pemilik, diambil dari cabang di GitHub
        const berkas = env.UJI && req.method === 'GET' && (u.pathname === '/' ? 'uji.html' : (u.pathname.match(/^\/([a-z-]+\.(?:js|css))$/) || [])[1]);
        if (berkas) {
            if (berkas === 'uji.html' && !kunci) return new Response('Halaman uji ini butuh tautan lengkap.', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
            const r = await fetch(`https://raw.githubusercontent.com/diasadhityap-del/fcktherules/${env.UJI}/coba-foto/${berkas}`);
            return new Response(r.body, { status: r.status, headers: { 'content-type': `text/${berkas.endsWith('.js') ? 'javascript' : berkas.split('.')[1]}; charset=utf-8`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' } });
        }
        // jatah dipesan dulu sebelum AI dipanggil, jadi banyak pembeli sekaligus pun tidak bisa melewati batas
        const pesan = async n => !!(await env.DB.prepare('INSERT INTO pakai (hari, neuron) VALUES (?1, ?2) ON CONFLICT (hari) DO UPDATE SET neuron = neuron + ?2 WHERE neuron + ?2 <= ?3 RETURNING neuron').bind(hari, n, BATAS).first());
        const kembalikan = n => env.DB.prepare('UPDATE pakai SET neuron = neuron - ?2 WHERE hari = ?1').bind(hari, n).run();
        if (u.pathname === '/sisa') { const r = await env.DB.prepare('SELECT neuron FROM pakai WHERE hari = ?1').bind(hari).first(), t = r ? r.neuron : 0; return json(kunci ? { terpakai: t, batas: BATAS } : { ada: t + BIAYA_GAMBAR + BIAYA_LIHAT <= BATAS }, 200, k); }
        if (req.method !== 'POST' || u.pathname !== '/coba') return json({ kode: 'tidak_ada' }, 404, k);
        if (!kunci && !(boleh && env.BUKA === 'ya')) return json({ kode: 'ditutup' }, 403, k);
        if (!kunci && env.LAJU && !(await env.LAJU.limit({ key: req.headers.get('cf-connecting-ip') || '-' })).success) return json({ kode: 'terlalu_cepat' }, 429, k);
        if (Number(req.headers.get('content-length') || 9e9) > 1.5e6) return json({ kode: 'terlalu_besar' }, 413, k);

        const mulai = Date.now(), f = await req.formData().catch(() => null), berkasFoto = f && f.get('foto'), alamat = String(f && f.get('kaos') || ''), panjang = f && f.get('panjang') === '1', warna = String(f && f.get('warna') || '');
        if (!berkasFoto || typeof berkasFoto === 'string' || !KAOS.some(x => alamat.startsWith(x))) return json({ kode: 'data_kurang' }, 400, k);
        if (!await pesan(BIAYA_LIHAT + BIAYA_GAMBAR)) return json({ kode: 'habis' }, 429, k);

        const foto = new Uint8Array(await berkasFoto.arrayBuffer());
        const [g, isi] = await Promise.all([fetch(alamat, { cf: { cacheTtl: 86400, cacheEverything: true } }), lihat(env, foto, TANYA_FOTO)]);
        const tolak = isi.gagal ? 'ai_gagal' : isi.indecent || isi.small_child ? 'tidak_cocok' : isi.people === 0 ? 'tidak_ada_orang' : isi.upper_body === false ? 'kurang_terlihat' : isi.headscarf && isi.scarf_over_chest ? 'jilbab_panjang' : '';
        if (!g.ok || tolak) { await kembalikan(BIAYA_GAMBAR); return json({ kode: tolak || 'kaos_gagal', rinci: kunci ? isi : undefined }, tolak && !isi.gagal ? 422 : 502, k); }
        const kaos = await g.arrayBuffer(), tertutup = !!isi.headscarf, urutan = tertutup ? ['tertutup', 'tertutup2'] : isi.open_jacket ? ['jaket', 'biasa'] : ['biasa', 'biasa'];
        // warna hanya dikirim kalau toko tidak punya foto kaos warna itu; hanya huruf yang diterima
        const catatan = /^[a-z][a-z -]{2,24}$/i.test(warna) ? ` The fabric colour of the t-shirt is ${warna}, not the colour in image 1.` : '';
        let hasil = null, galat = '', jalan = '';
        for (const p of urutan) {
            if (jalan && !await pesan(BIAYA_GAMBAR)) break;
            try { hasil = await pakaikan(env, (panjang ? PANJANG(p) : PERINTAH[p]) + catatan, foto, kaos, 768, 1024); jalan += p; break; } catch (e) { galat = String(e && e.message || e).slice(0, 160); jalan += p + '-gagal '; }
        }
        if (!hasil) return json({ kode: 'ai_gagal', rinci: kunci ? galat : undefined }, 502, k);
        const w = Array.isArray(isi.face_box) && isi.face_box.length === 4 ? isi.face_box.map(Number) : [];
        return new Response(hasil, { headers: { ...k, 'content-type': 'image/jpeg', 'cache-control': 'no-store', 'x-jalan': (tertutup ? 'tertutup ' : '') + jalan + (kunci ? ' ' + JSON.stringify(isi) + ' ' + (Date.now() - mulai) : ''), 'x-wajah': w.every(Number.isFinite) ? w.join(',') : '' } });
    }
};
