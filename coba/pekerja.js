/* Model kain di utas sendiri, supaya gambar kamera tidak ikut berhenti selama kaosnya dicari. Dipanggil dari pekerja() di mesin.js. */
let model = null;
onmessage = async ({ data: d }) => {
    try {
        if (d.siap) { model = await (await import(d.mesin)).buatKain(d.berkas, d.siap); postMessage({ siap: true }); return; }
        const t = performance.now(), b = model(d.gambar, d.waktu);
        postMessage({ b, ms: performance.now() - t }, [b.buffer]);
    } catch (e) { postMessage({ galat: String(e?.message || e) }); }
};
