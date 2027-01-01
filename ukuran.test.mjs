// node ukuran.test.mjs
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('ukuran.js', import.meta.url), 'utf8');
const hitung = new Function(s.match(/function hitungUkuran[\s\S]*?\n}/)[0] + '; return hitungUkuran')();
const T = [['S', 47, 65], ['M', 49, 69], ['L', 51, 71], ['XL', 54, 74], ['XXL', 56, 76], ['XXXL', 58, 78]].map(([u, l, p]) => ({ u, l, p }));
const u = (t, b, longgar) => { const h = hitung({ t, b, longgar }, T); return h.lewat ? 'lewat' : T[h.i].u; };
assert.equal(u(170, 62), 'M'); assert.equal(u(170, 62, true), 'L'); assert.equal(u(170, 200), 'lewat');
assert.equal(u(130, 30), 'S'); assert.equal(u(130, 30, true), 'S');   // S sudah longgar, tidak dinaikkan
assert.equal(u(165, 52, true), 'M'); assert.equal(u(195, 50, true), u(195, 50));
for (const longgar of [false, true]) for (let b = 30; b < 100; b++) for (let t = 130, lalu = -1; t < 210; t++) { const h = hitung({ t, b, longgar }, T); if (h.lewat) break; assert.ok(h.i >= lalu); lalu = h.i; }
for (const longgar of [false, true]) for (let t = 130; t < 210; t++) for (let b = 30, lalu = -1; b < 100; b++) { const h = hitung({ t, b, longgar }, T); if (h.lewat) break; assert.ok(h.i >= lalu && h.i >= hitung({ t, b }, T).i); lalu = h.i; }
console.log('ukuran: lulus');
