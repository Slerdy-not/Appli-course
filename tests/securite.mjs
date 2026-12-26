// Deux familles fictives : vérifie que l'une ne peut ni lire ni modifier l'autre.
import { createClient } from '@supabase/supabase-js'; import { demarrer } from './faux-supabase.mjs';
const { s, pool } = await demarrer(5601); let ko = 0, n = 0;
const v = (nom, ok, d) => { n++; if (!ok) { ko++; console.log('ÉCHEC', nom, d ?? ''); } else console.log('ok   ', nom); };
const cli = () => createClient('http://localhost:5601', 'anon', { auth: { persistSession: false } });
const compte = async nom => { const c = cli(); const { data, error } = await c.auth.signUp({ email: nom + '@test.fr', password: 'motdepasse123', options: { data: { nom } } }); if (error) throw error; c.uid = data.user.id; return c; };
const rpc = async (c, f, a) => { const { data, error } = await c.rpc(f, a); return error ? 'ERR ' + error.message : data; };
const lire = async (c, t) => (await c.from(t).select('*')).data ?? [];
const T = ['profils', 'foyers', 'membres', 'invitations', 'magasins', 'produits', 'stock', 'prix', 'liste', 'listes', 'depenses'];
const [a, b, m, x] = await Promise.all(['alice', 'bob', 'mina', 'xavier'].map(compte));

v('sans famille : ajout refusé', String(await rpc(x, 'ajouter_liste', { p_nom: 'Lait' })).startsWith('ERR'));
await rpc(a, 'creer_foyer', { p_nom: 'Maison A' }); await rpc(b, 'creer_foyer', { p_nom: 'Maison B' });
v('une seule famille par personne', String(await rpc(a, 'creer_foyer', { p_nom: 'Autre' })).includes('deja_en_famille'));
const st = (c, q, d, pr) => rpc(c, 'ajouter_stock', { p_nom: 'Lait', p_format: '1 L', p_quantite: q, p_peremption: d, p_emplacement: 'frigo', p_prix: pr, p_magasin: 'Marché', p_jour: '2026-12-26' });
for (const c of [a, b]) { await st(c, 2, '2027-01-03', 1.15); await rpc(c, 'ajouter_liste', { p_nom: 'Œufs', p_quantite: 1 }); await c.from('listes').insert({ nom: 'Fête' }); await rpc(c, 'nouveau_code'); }
for (const t of T) { const A = await lire(a, t), B = await lire(b, t); const cle = r => r.id ?? r.user_id ?? r.code;
  v(`${t} : chacun voit ses lignes, jamais celles de l'autre`, A.length > 0 && B.length > 0 && !A.some(r => B.some(q => cle(q) === cle(r))), [A.length, B.length]); }
for (const t of T) { v(`${t} : rien sans connexion`, (await lire(cli(), t)).length === 0); v(`${t} : rien pour une personne sans famille`, (await lire(x, t)).filter(r => r.id !== x.uid).length === 0); }

const sb = (await lire(b, 'stock'))[0], pb = (await lire(b, 'produits'))[0], fb = (await lire(b, 'foyers'))[0], pa = (await lire(a, 'produits'))[0];
await a.from('stock').update({ quantite: 99 }).eq('id', sb.id); await a.from('stock').delete().eq('id', sb.id); await rpc(a, 'changer_stock', { p_id: sb.id, p_delta: -9 });
v('stock voisin intact', (await lire(b, 'stock'))[0]?.quantite === 2);
v('insertion chez le voisin refusée', !!(await a.from('stock').insert({ foyer_id: fb.id, produit_id: pb.id, quantite: 1 })).error);
v('produit du voisin non rattachable', !!(await a.from('stock').insert({ produit_id: pb.id, quantite: 1 })).error);
v('déplacer sa ligne chez le voisin refusé', !!(await a.from('produits').update({ foyer_id: fb.id }).eq('id', pa.id)).error);
const lb = (await lire(b, 'listes'))[0], la = (await lire(a, 'listes'))[0];
v('liste du voisin non utilisable', String(await rpc(a, 'ajouter_liste', { p_nom: 'Lait', p_liste_id: lb.id })).startsWith('ERR'));
v('liste créée chez le voisin refusée', !!(await a.from('listes').insert({ foyer_id: fb.id, nom: 'Pirate' })).error);
await a.from('listes').update({ nom: 'Pirate' }).eq('id', lb.id); await a.from('listes').delete().eq('id', lb.id); v('liste du voisin intacte', (await lire(b, 'listes'))[0]?.nom === 'Fête');
await rpc(a, 'ajouter_liste', { p_nom: 'Œufs', p_liste_id: la.id }); await rpc(a, 'ajouter_liste', { p_nom: 'Œufs', p_quantite: 2, p_liste_id: la.id }); await rpc(a, 'ajouter_liste', { p_nom: 'Œufs' });
v('même produit additionné par liste', (await lire(a, 'liste')).map(l => [!!l.liste_id, l.quantite]).sort().join('|') === 'false,2|true,3', await lire(a, 'liste'));
await a.from('listes').delete().eq('id', la.id); v('supprimer une liste garde la principale', (await lire(a, 'liste')).length === 1);
v('se nommer membre directement refusé', !!(await x.from('membres').insert({ user_id: x.uid, foyer_id: fb.id })).error);
v('changer son rôle directement refusé', !!(await a.from('membres').update({ foyer_id: fb.id }).eq('user_id', a.uid)).error);
v('créer un code à la main refusé', !!(await a.from('invitations').insert({ code: 'AAAAAAAA', foyer_id: fb.id })).error);
await a.from('profils').update({ nom: 'pirate' }).eq('id', b.uid); v('nom du voisin intact', (await lire(b, 'profils'))[0].nom === 'bob');
for (const f of ['creer_foyer', 'nouveau_code', 'quitter_foyer', 'supprimer_mon_compte']) v(`${f} refusé sans connexion`, String(await rpc(cli(), f, f === 'creer_foyer' ? { p_nom: 'z' } : undefined)).includes('permission denied'));

const code = await rpc(a, 'nouveau_code'); v('code de 8 caractères', /^[2-9A-HJKMNP-Z]{8}$/.test(code), code);
v('rejoindre avec tiret et minuscules', await rpc(m, 'rejoindre_foyer', { p_code: ' ' + code.slice(0, 4).toLowerCase() + '-' + code.slice(4) }) === 'ok');
v('code à usage unique', await rpc(x, 'rejoindre_foyer', { p_code: code }) === 'invalide');
v('le nouveau membre voit le stock', (await lire(m, 'stock')).length === 1);
const vieux = await rpc(a, 'nouveau_code'); await pool.query("update public.invitations set expire_le = now() - interval '1 minute' where code=$1", [vieux]);
v('code expiré refusé', await rpc(x, 'rejoindre_foyer', { p_code: vieux }) === 'invalide');
for (let i = 0; i < 8; i++) await rpc(x, 'rejoindre_foyer', { p_code: 'ZZZZZZZ' + (i + 2) });
v('bloqué après 10 essais, même avec un bon code', await rpc(x, 'rejoindre_foyer', { p_code: await rpc(a, 'nouveau_code') }) === 'trop_essais');

await Promise.all([st(m, 1, '2027-01-03', null), st(a, 1, '2027-01-03', null)]); await st(a, 1, '2027-02-01', 1.2);
const S = await lire(a, 'stock'); v('même date additionnée, autre date séparée', S.length === 2 && S.some(r => r.quantite === 4) && S.some(r => r.quantite === 1), S.map(r => r.quantite));
v('date exacte', S.some(r => r.peremption === '2027-02-01'), S.map(r => r.peremption));
v('un produit unique', (await lire(a, 'produits')).filter(p => p.nom === 'Lait').length === 1);
const D = await lire(a, 'depenses'); v('dépenses = prix x quantité', D.map(d => d.montant).sort().join() === '1.2,2.3' && D.every(d => d.jour === '2026-12-26'), D.map(d => d.montant));
v('un membre ne peut pas retirer le responsable', String(await rpc(m, 'retirer_membre', { p_user: a.uid })).includes('interdit'));
v('retirer quelqu\'un d\'une autre famille refusé', String(await rpc(a, 'retirer_membre', { p_user: b.uid })).includes('interdit'));
await rpc(a, 'retirer_membre', { p_user: m.uid }); v('membre retiré : plus aucun accès', (await lire(m, 'stock')).length === 0);
await rpc(b, 'supprimer_mon_compte'); v('compte supprimé avec ses données', (await pool.query('select (select count(*) from public.foyers)::int f, (select count(*) from auth.users where email like \'bob%\')::int u')).rows[0].f === 1);
console.log(`${n - ko}/${n} réussis`); s.close(); await pool.end(); process.exit(ko ? 1 : 0);
