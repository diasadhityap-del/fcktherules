// node coba-foto/pilih-kaos.test.mjs (tanpa AI, tanpa jaringan). Angkanya dari foto Imortal Terrace: kaos marun bernama "Brown", dan foto bonus berisi stiker cokelat.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { cocokkan } = await import('data:text/javascript,' + encodeURIComponent(readFileSync(new URL('pilih-kaos.js', import.meta.url), 'utf8')));
const baju = (kain, w, h) => ({ kotak: [0, 0, w, h], kain, panjang: false });
const kaos = { url: 'kaos', baju: [baju([66, 26, 27], .94, .6)] }, bonus = { url: 'bonus', baju: [baju([230, 230, 229], .46, .27), baju([108, 54, 7], .47, .24)] };
assert.equal(cocokkan([kaos, bonus], ['Brown']).Brown.url, 'kaos');
assert.equal(cocokkan([bonus, kaos], ['Warna Baru'])['Warna Baru'].url, 'kaos');                       // nama warna tidak dikenal
assert.equal(cocokkan([{ url: 'hitam', baju: [baju([13, 12, 11], .92, .52)] }, { url: 'berdua', baju: [baju([223, 223, 223], .45, .29)] }], ['White']).White.url, 'berdua');   // warna yang cuma ada di foto kecil
assert.equal(cocokkan([], ['Black']).Black, null);
console.log('pilih-kaos: lulus');
