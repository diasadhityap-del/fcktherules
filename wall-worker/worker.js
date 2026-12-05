/* Cloudflare Worker "fvck-wall": API Dinding (grafiti outdoor + stiker). Data disimpan di Durable Object (SQLite), tanpa layanan tambahan.
   Rute publik : GET  /v1/walls/:wall/manifest?rev=N   daftar lapisan yang tampil (urut dari bawah ke atas)
                 GET  /v1/img/:id                       gambar satu lapisan (di-cache lama; id tidak pernah berubah isinya)
                 POST /v1/walls/:wall/pieces            unggah satu lapisan (JSON, header X-Device)
   Rute admin  : header Authorization: Bearer <Firebase ID token>, email harus ada di ADMIN_EMAILS
                 GET /v1/admin/pieces, GET /v1/admin/img/:id, DELETE /v1/admin/pieces/:id, POST /v1/admin/pieces/:id/approve,
                 POST /v1/admin/authors/:by/remove, POST|DELETE /v1/admin/authors/:by/ban, GET /v1/admin/bans, GET|PUT /v1/admin/settings */
import { DurableObject } from 'cloudflare:workers';
import { WallStore, WALLS, b64ToBytes, shortHash } from './core.js';

export class WallDO extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.s = new WallStore(ctx.storage.sql); }
  manifest(wall, rev) { return this.s.manifest(wall, rev); }
  image(id) { return this.s.image(id); }
  adminImage(id) { return this.s.adminImage(id); }
  add(wall, body, bytes, who) { return this.s.add(wall, body, bytes, who); }
  adminList(o) { return this.s.adminList(o); }
  remove(id) { return this.s.remove(id); }
  approve(id) { return this.s.approve(id); }
  removeByAuthor(by) { return this.s.removeByAuthor(by); }
  ban(by, why) { this.s.ban(by, why); return { ok: true }; }
  unban(by) { this.s.unban(by); return { ok: true }; }
  bans() { return this.s.bans(); }
  settings() { return this.s.settings(); }
  setSettings(v) { return this.s.setSettings(v); }
}

const okTok = new Map();   // cache verifikasi token admin (5 menit)
async function adminEmail(req, env) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') || ''); if (!m) return '';
  const tok = m[1], hit = okTok.get(tok); if (hit && hit.exp > Date.now()) return hit.email;
  try {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${env.FIREBASE_API_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: tok }) });
    if (!r.ok) return '';
    const u = ((await r.json()).users || [])[0]; if (!u || !u.emailVerified) return '';
    const email = String(u.email || '').toLowerCase();
    if (!String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).includes(email)) return '';
    if (okTok.size > 50) okTok.clear(); okTok.set(tok, { email, exp: Date.now() + 5 * 60e3 });
    return email;
  } catch { return ''; }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const cors = (open = false) => ({ ...(open ? { 'access-control-allow-origin': '*' } : allowed.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}), 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS', 'access-control-allow-headers': 'content-type,authorization,x-device', 'access-control-max-age': '86400' });
    const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors(), ...h } });
    const fail = (status, message, extra = {}) => json({ error: message, ...extra }, status);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
    const path = url.pathname.replace(/\/+$/, '') || '/', stub = env.WALL.get(env.WALL.idFromName('main'));
    let m;

    if (path === '/health') return json({ ok: true, walls: Object.keys(WALLS) });

    /* ---------- publik ---------- */
    if (req.method === 'GET' && (m = /^\/v1\/walls\/([a-z]+)\/manifest$/.exec(path))) {
      if (!WALLS[m[1]]) return fail(404, 'Dinding tidak dikenal.');
      const cache = caches.default, hit = await cache.match(req); if (hit) return hit;
      const r = await stub.manifest(m[1], url.searchParams.get('rev'));
      const res = new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=5', ...cors(true) } });
      ctx.waitUntil(cache.put(req, res.clone())); return res;
    }
    if (req.method === 'GET' && (m = /^\/v1\/img\/([a-f0-9]{16})$/.exec(path))) {
      const cache = caches.default, hit = await cache.match(req); if (hit) return hit;
      const img = await stub.image(m[1]); if (!img) return new Response('Tidak ditemukan', { status: 404, headers: cors(true) });
      const res = new Response(img.data, { headers: { 'content-type': img.mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', ...cors(true) } });
      ctx.waitUntil(cache.put(req, res.clone())); return res;
    }
    if (req.method === 'POST' && (m = /^\/v1\/walls\/([a-z]+)\/pieces$/.exec(path))) {
      if (!WALLS[m[1]]) return fail(404, 'Dinding tidak dikenal.');
      if (origin && !allowed.includes(origin)) return fail(403, 'Asal permintaan tidak diizinkan.');
      const dev = req.headers.get('X-Device') || ''; if (!/^[a-zA-Z0-9-]{8,48}$/.test(dev)) return fail(400, 'Perangkat tidak dikenali.');
      if (Number(req.headers.get('content-length') || 0) > 600000) return fail(413, 'Permintaan terlalu besar.');
      let body; try { body = await req.json(); } catch { return fail(400, 'Permintaan tidak valid.'); }
      const bytes = b64ToBytes(body && body.png);
      const salt = env.SALT || 'fvck-wall', who = { ip: await shortHash(req.headers.get('CF-Connecting-IP') || 'x', salt), dev: await shortHash(dev, salt) };
      const r = await stub.add(m[1], body, bytes, who);
      return r.ok ? json({ id: r.id, seq: r.seq, status: r.status }, 201) : fail(r.status, r.message, r.retryMs ? { retryMs: r.retryMs } : {});
    }

    /* ---------- admin ---------- */
    if (path.startsWith('/v1/admin/')) {
      if (!(await adminEmail(req, env))) return fail(401, 'Khusus admin.');
      if (req.method === 'GET' && path === '/v1/admin/pieces') return json(await stub.adminList({ wall: url.searchParams.get('wall') || '', kind: url.searchParams.get('kind') || '', status: url.searchParams.get('status') || '', limit: url.searchParams.get('limit'), before: url.searchParams.get('before') }));
      if (req.method === 'GET' && (m = /^\/v1\/admin\/img\/([a-f0-9]{16})$/.exec(path))) { const img = await stub.adminImage(m[1]); return img ? new Response(img.data, { headers: { 'content-type': img.mime, 'cache-control': 'private, max-age=300', ...cors() } }) : fail(404, 'Tidak ditemukan.'); }
      if (req.method === 'DELETE' && (m = /^\/v1\/admin\/pieces\/([a-f0-9]{16})$/.exec(path))) { const r = await stub.remove(m[1]); return r.ok ? json({ ok: true }) : fail(r.status, r.message); }
      if (req.method === 'POST' && (m = /^\/v1\/admin\/pieces\/([a-f0-9]{16})\/approve$/.exec(path))) { const r = await stub.approve(m[1]); return r.ok ? json({ ok: true }) : fail(r.status, r.message); }
      if (req.method === 'POST' && (m = /^\/v1\/admin\/authors\/([a-f0-9]{12})\/remove$/.exec(path))) return json(await stub.removeByAuthor(m[1]));
      if (req.method === 'POST' && (m = /^\/v1\/admin\/authors\/([a-f0-9]{12})\/ban$/.exec(path))) return json(await stub.ban(m[1], url.searchParams.get('why') || ''));
      if (req.method === 'DELETE' && (m = /^\/v1\/admin\/authors\/([a-f0-9]{12})\/ban$/.exec(path))) return json(await stub.unban(m[1]));
      if (req.method === 'GET' && path === '/v1/admin/bans') return json({ bans: await stub.bans() });
      if (path === '/v1/admin/settings') {
        if (req.method === 'GET') return json(await stub.settings());
        if (req.method === 'PUT') { let b; try { b = await req.json(); } catch { return fail(400, 'Permintaan tidak valid.'); } return json(await stub.setSettings(b || {})); }
      }
      return fail(404, 'Rute tidak ada.');
    }
    return fail(404, 'Rute tidak ada.');
  }
};
