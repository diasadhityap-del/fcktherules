// Jalankan: node --test wall-worker/zone.test.mjs   (Node 22+, memakai node:sqlite)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { WallStore } from './core.js';

const GAME = ['outdoor', 'fieldw', 'sticker', 'stikera', 'k-gstudio-vip-n1', 'k-gstudio-vip-bs', 'k-gstudio-vip-s1', 'k-gstudio-vip-s4'];
const KOTA = ['k-f-120_-345-0', 'k-f--88_40-1', 'k-pole-01', 'k-board-01', 'k-wall-01'];

function store() {
  const db = new DatabaseSync(':memory:');
  const s = new WallStore({ exec: (text, ...b) => { const rows = db.prepare(text).all(...b); return { toArray: () => rows }; } });
  let n = 0;
  for (const wall of [...GAME, ...KOTA]) for (const kind of ['graffiti', 'sticker', 'erase']) for (const status of ['visible', 'pending'])
    s.q('INSERT INTO pieces(id,wall,kind,x,y,w,h,rot,status,t,by) VALUES(?,?,?,?,?,?,?,?,?,?,?)', String(++n), wall, kind, 0, 0, 10, 10, 0, status, n, 'a');
  return s;
}
const walls = r => [...new Set(r.pieces.map(p => p.wall))].sort();

for (const [zone, want] of [['game', GAME], ['kota', KOTA]]) {
  for (const kind of ['graffiti', 'sticker']) for (const status of ['visible', 'pending'])
    test(`zona ${zone}: ${kind} ${status} hanya dari dinding ${zone}`, () => {
      const r = store().adminList({ zone, kind, status, limit: 200 });
      assert.deepEqual(walls(r), [...want].sort());
      assert.equal(r.pieces.length, want.length * (kind === 'graffiti' ? 2 : 1));   // tab grafiti ikut memuat "erase"
      assert.deepEqual(r.counts, { visible: want.length * 3, pending: want.length * 3 });
    });
  test(`zona ${zone}: "muat lebih banyak" (before) tetap di zona yang sama`, () => {
    const s = store(), seen = []; let before;
    for (;;) { const { pieces } = s.adminList({ zone, limit: 5, before }); if (!pieces.length) break; seen.push(...pieces); before = pieces.at(-1).seq; }
    assert.equal(new Set(seen.map(p => p.id)).size, want.length * 6);
    assert.deepEqual(walls({ pieces: seen }), [...want].sort());
  });
}
test('tanpa zona: semua karya tampil', () => {
  assert.deepEqual(walls(store().adminList({ limit: 200 })), [...GAME, ...KOTA].sort());
});
