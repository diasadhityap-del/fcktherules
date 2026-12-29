/* "Coba di badanmu" lewat foto: foto pembeli + foto kaos masuk, gambar pembeli memakai kaos itu keluar.
   Foto hanya lewat di memori: tidak ditulis ke KV, log, atau penyimpanan lain. Yang dicatat cuma angka pemakaian per hari.
   Berhenti sebelum jatah gratis harian Workers AI (10.000 neuron) habis, jadi tidak menimbulkan biaya. */
const GAMBAR = '@cf/black-forest-labs/flux-2-klein-4b', LIHAT = '@cf/google/gemma-4-26b-a4b-it';
const BIAYA_GAMBAR = 115, BIAYA_LIHAT = 15, BATAS = 9000;
const KAOS = 'https://res.cloudinary.com/dfbxrouwf/image/upload/';

const SABLON = 'Keep the printed graphic identical to image 1: same lettering, same colours, same size relative to the shirt, same position on the chest. Natural fabric folds and shading that match the light of the scene.';
const TETAP = 'Keep the face, hair, expression, body shape, pose, hands, phone, background, framing and lighting of image 0 exactly unchanged.';
const PERINTAH = {
    biasa: `Virtual try-on photo edit. Replace the top worn by the person in image 0 with the exact t-shirt shown in image 1. ${SABLON} Oversized boxy fit. Keep skirt and trousers as they are. ${TETAP}`,
    jaket: `Virtual try-on photo edit. The person in image 0 wears an open jacket or hoodie. Keep that jacket with its long sleeves exactly as it is and replace only the shirt under it with the exact t-shirt shown in image 1. ${SABLON} ${TETAP}`,
    tertutup: `Virtual try-on photo edit. The person in image 0 wears a headscarf and modest clothing with fully covered arms. Add the exact t-shirt shown in image 1 on top of the clothing they already wear, like a loose oversized layer. The original long sleeves stay fully visible, in their original colour, from the t-shirt sleeve down to the wrist, on both arms, with no bare skin. The headscarf keeps its colour, plain fabric and length, covers neck and shoulders, and its front end is swept over one shoulder so that the graphic on the chest of the t-shirt is visible. No graphic on the headscarf. The skirt or trousers stay as they are. ${SABLON} ${TETAP}`,
    tertutup2: `Virtual try-on photo edit. Dress the person in image 0 in the exact t-shirt shown in image 1. ${SABLON} Oversized boxy fit. Never show more skin than in image 0: the arms are covered in image 0, so a long sleeve undershirt in the original sleeve colour stays visible from the t-shirt sleeve down to the wrist. Keep the headscarf with the same length, drape and colour, lying over the t-shirt. Keep skirt and trousers as they are. ${TETAP}`
};
const TANYA_FOTO = 'Look at this photo. Answer with JSON only, no other text: {"people": number of people clearly in the foreground, "upper_body": true if the shoulders and chest of the main person are visible, "headscarf": true if the main person wears a hijab or headscarf, "open_jacket": true if the main person wears an open jacket, hoodie or shirt over another shirt, "indecent": true if there is nudity or underwear, "small_child": true if the main person looks younger than about 13}';
const TANYA_LENGAN = 'Look at the main person in this photo. Is any bare skin visible on the forearms, elbows or upper arms (hands and wrists do not count)? Answer with JSON only: {"bare": true or false}';

const json = (o, s, k) => new Response(JSON.stringify(o), { status: s, headers: { ...k, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const base64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };

async function lihat(env, foto, tanya) {
    try {
        const r = await env.AI.run(LIHAT, { max_tokens: 160, temperature: 0, chat_template_kwargs: { enable_thinking: false }, messages: [{ role: 'user', content: [{ type: 'text', text: tanya }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + base64(foto) } }] }] });
        const t = r?.choices?.[0]?.message?.content ?? r?.response ?? '';
        return typeof t === 'object' ? t : JSON.parse(String(t).match(/\{[\s\S]*\}/)[0]);
    } catch (e) { return { gagal: String(e && e.message || e).slice(0, 200) }; }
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
        const k = boleh ? { 'access-control-allow-origin': asal, 'vary': 'origin', 'access-control-expose-headers': 'x-jalan,x-ms' } : { 'vary': 'origin' };
        if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...k, 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400' } });
        const berkas = env.UJI && req.method === 'GET' && { '/': ['coba-foto/uji.html', 'text/html'], '/coba-foto.js': ['coba-foto/coba-foto.js', 'text/javascript'], '/gabung.js': ['coba-foto/gabung.js', 'text/javascript'], '/coba-foto.css': ['coba-foto/coba-foto.css', 'text/css'] }[u.pathname];
        const kunci = env.KUNCI && u.searchParams.get('k') === env.KUNCI;
        if (berkas) {   // halaman uji untuk pemilik, diambil dari cabang di GitHub
            if (u.pathname === '/' && !kunci) return new Response('Halaman uji ini butuh tautan lengkap.', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
            const r = await fetch(`https://raw.githubusercontent.com/diasadhityap-del/fcktherules/${env.UJI}/${berkas[0]}`);
            return new Response(r.body, { status: r.status, headers: { 'content-type': berkas[1] + '; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' } });
        }
        const hari = 'neuron:' + new Date().toISOString().slice(0, 10);
        if (u.pathname === '/sisa' && kunci) return json({ terpakai: Number(await env.KV.get(hari)) || 0, batas: BATAS }, 200, k);
        if (req.method !== 'POST' || u.pathname !== '/coba') return json({ kode: 'tidak_ada' }, 404, k);
        if (!kunci && !(boleh && env.BUKA === 'ya')) return json({ kode: 'ditutup' }, 403, k);
        if (Number(req.headers.get('content-length') || 9e9) > 1.5e6) return json({ kode: 'terlalu_besar' }, 413, k);

        const mulai = Date.now(), f = await req.formData().catch(() => null), berkasFoto = f && f.get('foto'), alamat = String(f && f.get('kaos') || '');
        if (!berkasFoto || typeof berkasFoto === 'string' || !alamat.startsWith(KAOS)) return json({ kode: 'data_kurang' }, 400, k);
        const terpakai = Number(await env.KV.get(hari)) || 0;
        if (terpakai + 2 * BIAYA_GAMBAR + 3 * BIAYA_LIHAT > BATAS) return json({ kode: 'habis' }, 429, k);
        let biaya = 0, jalan = '';
        const catat = () => env.KV.put(hari, String(terpakai + biaya), { expirationTtl: 172800 });

        const foto = new Uint8Array(await berkasFoto.arrayBuffer());
        const [g, isi] = await Promise.all([fetch(alamat, { cf: { cacheTtl: 86400, cacheEverything: true } }), lihat(env, foto, TANYA_FOTO)]);
        biaya += BIAYA_LIHAT;
        const tolak = isi.indecent || isi.small_child ? 'tidak_cocok' : isi.people === 0 ? 'tidak_ada_orang' : isi.upper_body === false ? 'kurang_terlihat' : '';
        if (!g.ok || tolak) { await catat(); return json({ kode: tolak || 'kaos_gagal' }, tolak ? 422 : 502, k); }
        const kaos = await g.arrayBuffer(), tertutup = !!isi.headscarf, urutan = tertutup ? ['tertutup', 'tertutup2'] : isi.open_jacket ? ['jaket', 'biasa'] : ['biasa', 'biasa'];
        let hasil = null, galat = '';
        for (const p of urutan) {
            biaya += BIAYA_GAMBAR;
            try { hasil = await pakaikan(env, PERINTAH[p], foto, kaos, 768, 1024); jalan += p + ' '; } catch (e) { galat = String(e && e.message || e).slice(0, 160); jalan += p + '-gagal '; continue; }
            if (!tertutup) break;
            // foto berhijab: lengan yang tertutup tidak boleh jadi terbuka
            const l = await lihat(env, hasil, TANYA_LENGAN); biaya += BIAYA_LIHAT;
            if (l.bare === false) break;
            hasil = null; jalan += 'ulang ';
        }
        await catat();
        if (!hasil) return json({ kode: tertutup ? 'hijab' : 'ai_gagal', rinci: kunci ? galat : undefined }, 502, k);
        return new Response(hasil, { headers: { ...k, 'content-type': 'image/jpeg', 'cache-control': 'no-store', 'x-jalan': jalan.trim() + (kunci ? ' ' + JSON.stringify(isi) : ''), 'x-ms': String(Date.now() - mulai) } });
    }
};
