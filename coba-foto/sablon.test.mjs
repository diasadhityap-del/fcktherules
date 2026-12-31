// node coba-foto/sablon.test.mjs (tanpa AI, tanpa jaringan). Letak yang menyempit ke sebagian sablon AI harus diperluas, letak yang sudah benar tidak boleh disentuh.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const teks = n => readFileSync(new URL(n, import.meta.url), 'utf8'), modul = t => 'data:text/javascript,' + encodeURIComponent(t);
const { tutupSemua } = await import(modul(teks('sablon.js').replace(/'\.\/gabung\.js[^']*'/, JSON.stringify(modul(teks('gabung.js'))))));
const G = 384, V = 512, S = { kain: [20, 20, 20], g: { w: 100, h: 50, d: new Float32Array(100 * 50 * 4) } }, Tk = { w: G, h: V, k: 3, d: new Float32Array(G * V * 3).fill(20) }, m = new Float32Array(G * V).fill(1);
for (let i = 0; i < 5000; i++) S.g.d.set([240, 220, 0, 1], i * 4);
for (let y = 230; y < 280; y++) for (let x = 150; x < 250; x++) Tk.d.set([240, 220, 0], (y * G + x) * 3);      // sablon AI 100 x 50, tengahnya (200, 255)
const pas = { cx: 400, cy: 510, lebar: 200, p: [0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0] }, salin = o => ({ ...o, p: [...o.p] });
const a = salin(pas); assert.equal(tutupSemua(a, Tk, m, S), true); assert.deepEqual(a, pas);
const b = salin({ ...pas, cx: 425, p: [0, 1 / .75, .1, 0, 0, 0, 0, -.1, 1, 0, 0, 0] }); assert.equal(tutupSemua(b, Tk, m, S), true);
assert.ok(Math.abs(b.cx - 400) < 5 && Math.abs(b.cy - 510) < 5 && Math.abs(b.lebar - 200) < 8 && Math.abs(b.p[2]) < .02, JSON.stringify(b));
for (let y = 280; y < 400; y++) for (let x = 150; x < 250; x++) Tk.d.set([240, 220, 0], (y * G + x) * 3);      // bentuknya jauh beda: jangan dipasang
assert.equal(tutupSemua(salin(pas), Tk, m, S), false);
console.log('sablon: lulus');
