/* Hitungan gambar di luar jalur utama, supaya layar HP tidak macet. Dipakai sebagai Worker, atau langsung kalau Worker tidak ada. */
import { topeng } from './gabung.js';
import { siapkanSablon, pasangSablon, dariRGBA } from './sablon.js';
const sablon = new Map();
export function hitung(p) {
    if (p.tugas === 'topeng') return topeng(p.asli, p.hasil, p);
    if (!sablon.has(p.kunci)) { if (!p.kaos) return { rgba: p.rgba, dipasang: false }; sablon.set(p.kunci, siapkanSablon(dariRGBA(p.kaos, p.sisi, p.sisi))); }
    const r = pasangSablon(p.rgba, p.w, p.h, p.m, sablon.get(p.kunci)); return { rgba: p.rgba, dipasang: r.dipasang, skor: r.skor };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = ({ data }) => {
    try { const r = hitung(data); self.postMessage({ id: data.id, r }, [r.m, r.rgba].filter(Boolean).map(a => a.buffer)); } catch (e) { self.postMessage({ id: data.id, gagal: String(e && e.message || e) }); }
};
