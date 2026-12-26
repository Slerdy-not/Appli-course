// Imite juste assez de l'API Supabase pour les tests ; les règles d'accès sont celles du vrai Postgres.
import http from 'node:http'; import pg from 'pg'; import fs from 'node:fs'; import path from 'node:path';
const pool = new pg.Pool({ host: '/tmp', port: 5544, user: 'postgres' });
pg.types.setTypeParser(1082, v => v); pg.types.setTypeParser(1700, Number);
const jeton = id => ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({ sub: id, role: 'authenticated', exp: Date.now() / 1000 + 3600 | 0 }), 'x'].map(s => Buffer.from(s).toString('base64url')).join('.');
const idf = s => { if (!/^[a-z_]+$/.test(s)) throw Error('id'); return '"' + s + '"'; };
const session = u => ({ access_token: jeton(u.id), token_type: 'bearer', expires_in: 3600, refresh_token: u.id, user: { id: u.id, email: u.email, user_metadata: u.raw_user_meta_data, aud: 'authenticated' } });
export const demarrer = (port, site) => new Promise(ok => { const s = http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'); let b = ''; for await (const c of q) b += c;
  const j = b ? JSON.parse(b) : {};
  const rep = (c, o) => { r.writeHead(c, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); r.end(o === undefined ? '' : JSON.stringify(o)); };
  if (q.method === 'OPTIONS') return rep(200);
  try {
    if (u.pathname === '/auth/v1/signup') {
      const x = await pool.query('insert into auth.users(email,mdp,raw_user_meta_data) values($1,$2,$3) on conflict do nothing returning *', [j.email, j.password, j.data]);
      return x.rows[0] ? rep(200, session(x.rows[0])) : rep(422, { code: 'user_already_exists', msg: 'User already registered' }); }
    if (u.pathname === '/auth/v1/token') {
      const x = await pool.query('select * from auth.users where email=$1 and mdp=$2 or id::text=$3', [j.email, j.password, j.refresh_token]);
      return x.rows[0] ? rep(200, session(x.rows[0])) : rep(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' }); }
    if (u.pathname.startsWith('/auth/')) return rep(200, {});
    if (!u.pathname.startsWith('/rest/v1/')) {
      const f = path.join(site, u.pathname === '/' ? 'index.html' : u.pathname);
      if (!site || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }[path.extname(f)] || 'text/plain' }); return r.end(fs.readFileSync(f)); }
    const t = (q.headers.authorization || '').slice(7).split('.')[1];
    let claims = {}; try { claims = JSON.parse(Buffer.from(t, 'base64url')); } catch {}
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query(`set local role ${claims.sub ? 'authenticated' : 'anon'}`);
      await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(claims)]);
      const nom = u.pathname.slice(9); let out;
      if (nom.startsWith('rpc/')) { const k = Object.keys(j);
        out = (await c.query(`select public.${idf(nom.slice(4))}(${k.map((x, i) => `${idf(x)} => $${i + 1}`)}) v`, Object.values(j))).rows[0].v;
      } else { const v = [], w = [];
        for (const [k, x] of u.searchParams) if (x.startsWith('eq.')) { v.push(x.slice(3)); w.push(`${idf(k)}::text=$${v.length}`); } else if (x.startsWith('in.(')) { v.push(x.slice(4, -1).split(',').map(y => y.replaceAll('"', ''))); w.push(`${idf(k)}::text=any($${v.length})`); }
        const W = w.length ? ' where ' + w.join(' and ') : '';
        if (q.method === 'GET') out = (await c.query(`select * from public.${idf(nom)}${W}`, v)).rows;
        else if (q.method === 'DELETE') out = (await c.query(`delete from public.${idf(nom)}${W}`, v), null);
        else if (q.method === 'PATCH') { const k = Object.keys(j); await c.query(`update public.${idf(nom)} set ${k.map((x, i) => `${idf(x)}=$${v.length + i + 1}`)}${W}`, [...v, ...Object.values(j)]); out = null; }
        else { const k = Object.keys(j); await c.query(`insert into public.${idf(nom)}(${k.map(idf)}) values(${k.map((_, i) => '$' + (i + 1))})`, Object.values(j)); out = null; } }
      await c.query('commit'); rep(200, out);
    } catch (e) { await c.query('rollback'); rep(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }); } finally { c.release(); }
  } catch (e) { rep(500, { message: e.message }); }
}).listen(port, () => ok({ s, pool })); });
if (process.argv[2]) await demarrer(+process.argv[2], process.argv[3]);
