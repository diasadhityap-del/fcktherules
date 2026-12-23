// Membuat ulang wilayah.json (provinsi, kota/kab, kecamatan) dari emsifa/api-wilayah-indonesia.
// Dipakai form alamat supaya daftar kota dan kecamatan langsung tampil. Kelurahan tetap diambil dari API karena terlalu besar.
// Jalankan: node tools/wilayah.mjs   (hanya bila data wilayah berubah, lalu naikkan ?v= di muatWilayahLokal pada script.js)
import { writeFileSync } from 'node:fs';
const API = 'https://www.emsifa.com/api-wilayah-indonesia/v2';
async function ambil(path) {
    for (let i = 0; ; i++) {
        try {
            const r = await fetch(API + path);
            if (!r.ok) throw new Error(path + ' ' + r.status);
            return (await r.json()).data.map(x => [x.id, x.name]);
        } catch (e) { if (i >= 3) throw e; await new Promise(z => setTimeout(z, 1000 * (i + 1))); }
    }
}
async function semua(daftar, fn) {
    const antre = [...daftar];
    await Promise.all(Array.from({ length: 8 }, async () => { while (antre.length) await fn(antre.shift()); }));
}
const kota = {}, kecamatan = {};
const provinsi = await ambil('/provinces.json');
await semua(provinsi, async ([id]) => { kota[id] = await ambil(`/regencies/${id}.json`); });
await semua(Object.values(kota).flat(), async ([id]) => { kecamatan[id] = await ambil(`/districts/${id}.json`); });
const urut = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
writeFileSync(new URL('../wilayah.json', import.meta.url), JSON.stringify({ provinces: { '': provinsi }, regencies: urut(kota), districts: urut(kecamatan) }));
console.log(`Provinsi ${provinsi.length}, kota/kab ${Object.values(kota).flat().length}, kecamatan ${Object.values(kecamatan).flat().length}.`);
