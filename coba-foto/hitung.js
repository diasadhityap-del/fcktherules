/* Hitungan gambar di luar jalur utama, supaya layar HP tidak macet. Dipakai sebagai Worker, atau langsung kalau Worker tidak ada. */
import { topeng } from './gabung.js?v=9';
import { siapkanSablon, sablonDesain, desainSama, gantiKain, kainGambar, pasangSablon, dariRGBA } from './sablon.js?v=10';
const sablon = new Map();
/* Sumber sablon: gambar desain dari admin kalau ada dan cocok dengan warna ini, kalau tidak dari foto kaosnya.
   p.kainNama diisi untuk warna yang belum difoto (rgb, atau 0 kalau nama warnanya tidak dikenal): foto p.kaos milik warna lain. */
export function sumberSablon(p) {
    const F = p.kaos ? siapkanSablon(dariRGBA(p.kaos, p.sisi, p.sisi)) : null;
    if (p.kainNama === undefined) { const D = p.desain && sablonDesain(p.desain, p.dw, p.dh, F ? F.kain : kainGambar(p.rgba, p.w, p.h, p.m)); if (D && F) { D.rasio = F.rasio; D.letak = F.letak; } const S = D && (!F || desainSama(D, F)) ? D : F; if (S && F) S.kainAsli = F.kain; return S; }
    const n = p.kainNama, kain = n && Math.max(...n) - Math.min(...n) < 30 ? n : kainGambar(p.rgba, p.w, p.h, p.m), D = p.desain && sablonDesain(p.desain, p.dw, p.dh, kain);
    if (D && F && Math.abs(Math.log(D.g.h / D.g.w * F.g.w / F.g.h)) < .12) { D.rasio = F.rasio; D.letak = F.letak; }
    return D || (F && gantiKain(F, kain));
}
export function hitung(p) {
    if (p.tugas === 'topeng') return topeng(p.asli, p.hasil, p);
    if (!sablon.has(p.kunci)) { if (sablon.size > 5) sablon.clear(); sablon.set(p.kunci, sumberSablon(p)); }
    const r = pasangSablon(p.rgba, p.w, p.h, p.m, sablon.get(p.kunci), p.halang, p.asing); return { rgba: p.rgba, dipasang: r.dipasang, skor: r.skor };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = ({ data }) => {
    try { const r = hitung(data); self.postMessage({ id: data.id, r }, [r.m, r.rgba].filter(Boolean).map(a => a.buffer)); } catch (e) { self.postMessage({ id: data.id, gagal: String(e && e.message || e) }); }
};
