// Deux familles fictives sur le vrai projet ; tous les comptes créés sont supprimés à la fin.
import { createClient } from '@supabase/supabase-js'; import { SUPABASE_URL as U, SUPABASE_KEY as K } from '../docs/config.js';
let ko = 0, n = 0; const v = (m, ok, d) => { n++; if (!ok) ko++; console.log(ok ? 'ok   ' : 'ÉCHEC', m, ok ? '' : JSON.stringify(d ?? '')); };
const cs = [], t = Date.now(), ws = { transport: class { close() {} } };
const compte = async nom => { const c = createClient(U, K, { auth: { persistSession: false, autoRefreshToken: false }, realtime: ws }); const { data, error } = await c.auth.signUp({ email: `essai.${nom}.${t}@example.com`, password: 'Essai-' + crypto.randomUUID(), options: { data: { nom } } }); if (error || !data.session) throw Error('inscription ' + nom + ' : ' + (error?.message ?? 'pas de session')); c.uid = data.user.id; cs.push(c); return c; };
const rpc = async (c, f, a) => { const { data, error } = await c.rpc(f, a); return error ? 'ERR ' + error.message : data; }, lire = async (c, x) => { const { data, error } = await c.from(x).select('*').range(0, 999); if (error) throw Error(x + ' ' + error.message); return data; };
try {
  const a = await compte('alice'), b = await compte('bob'), m = await compte('mina'); v('inscription sans mail', true);
  v('nom enregistré', (await lire(a, 'profils'))[0]?.nom === 'alice');
  await rpc(a, 'creer_foyer', { p_nom: 'Essai A' }); await rpc(b, 'creer_foyer', { p_nom: 'Essai B' });
  for (const c of [a, b]) { v('achat rangé', await rpc(c, 'ajouter_stock', { p_nom: 'Lait', p_format: '1 l', p_quantite: 2, p_peremption: '2027-01-03', p_emplacement: 'frigo', p_prix: 1.15, p_magasin: 'Marché', p_liste: null, p_jour: '2026-12-26' }) === null); v('ajout à la liste', await rpc(c, 'ajouter_liste', { p_nom: 'Œufs' }) === null); }
  const code = await rpc(a, 'nouveau_code'); v('code créé', /^[2-9A-Z]{8}$/.test(code), code); await rpc(b, 'nouveau_code');
  for (const x of ['profils', 'foyers', 'membres', 'invitations', 'magasins', 'produits', 'stock', 'prix', 'liste', 'depenses']) { const A = await lire(a, x), B = await lire(b, x), k = r => r.id ?? r.user_id ?? r.code; v(x + ' : familles séparées', A.length > 0 && B.length > 0 && !A.some(r => B.some(q => k(r) === k(q))), [A.length, B.length]); v(x + ' : rien sans famille', (await lire(m, x)).every(r => r.id === m.uid)); }
  const sb = (await lire(b, 'stock'))[0]; await a.from('stock').delete().eq('id', sb.id); v('stock voisin non effaçable', (await lire(b, 'stock')).length === 1);
  v('entrée directe dans une famille refusée', !!(await m.from('membres').insert({ user_id: m.uid, foyer_id: sb.foyer_id })).error);
  v('mauvais code refusé', await rpc(m, 'rejoindre_foyer', { p_code: 'ZZZZ-2222' }) === 'invalide'); v('bon code accepté', await rpc(m, 'rejoindre_foyer', { p_code: code }) === 'ok');
  v('Mina voit le frigo partagé', (await lire(m, 'stock'))[0]?.quantite == 2); await rpc(m, 'changer_stock', { p_id: (await lire(m, 'stock'))[0].id, p_delta: -1 }); v('changement visible par Alice', (await lire(a, 'stock'))[0].quantite == 1);
  const d = await lire(a, 'depenses'); v('dépense 2,30 €', d[0]?.montant == 2.3 && d[0].jour === '2026-12-26', d);
} catch (e) { v('déroulement', false, e.message); }
for (const c of cs) v('compte fictif supprimé', await rpc(c, 'supprimer_mon_compte') === null);
for (const c of cs) v('plus aucun accès après suppression', (await c.from('foyers').select('*')).data?.length === 0);
console.log(`${n - ko}/${n} réussis`);
