import * as O from '../docs/outils.js'; import R from '../docs/recettes.js'; import assert from 'node:assert';
const p = (a, m, x, le = '2026-12-01') => ({ produit_id: a, magasin_id: m, prix: x, releve_le: le, note_le: le });
const d = O.derniersPrix([p('lait', 'A', 1), p('lait', 'A', 2, '2026-12-20'), p('lait', 'B', 1.5), p('beurre', 'B', 3)]);
assert.equal(d.get('lait')[0].magasin, 'B'); // le vieux prix de A ne compte plus
let r = O.meilleurMagasin([{ produit_id: 'lait', quantite: 2 }, { produit_id: 'beurre', quantite: 1 }], d); assert.deepEqual([r[0].magasin, r[0].total, r[0].complet, r[1].complet], ['B', 6, true, false]);
r = O.meilleurMagasin([{ produit_id: 'x', quantite: 1 }, { produit_id: 'y', quantite: 1 }], O.derniersPrix([p('x', 'A', 1), p('y', 'B', 9)])); assert.equal(r[0].complet, false); // produits différents : pas de « moins cher »
assert.deepEqual(['1,15', '1.15', '2 €', '-1', '1,234', 'abc', ''].map(O.lireNombre), [1.15, 1.15, 2, null, null, null, null]);
assert.equal(O.joursRestants('2027-03-29', '2027-03-27'), 2); // changement d'heure
assert.equal(O.mois('2027-01-31', -1), '2026-12'); assert.equal(O.etatDate('2026-12-25', '2026-12-26').niveau, 0);
const ing = (id, n) => R.find(x => x.id === id).ing.find(i => i[0] === n);
assert(!O.convient('Pâte à tartiner', ing('pates-tomate', 'Pâtes'))); assert(!O.convient('Pommes de terre', ing('compote', 'Pommes'))); assert(!O.convient('Lait de coco', ing('crepes', 'Lait'))); assert(O.convient('ŒUFS bio', ing('crepes', 'Œufs')));
assert.equal(O.recettesPossibles(R, [{ nom: 'Poulet', peremption: '2026-12-20' }], '2026-12-26').length, 0); // périmé : jamais proposé
for (const [t, a] of [['A CONSOMMER JUSQU AU 12/01/27', '2027-01-12'], ['12.01.2027 L4521 10:45', '2027-01-12'], ['03 01 27', '2027-01-03'], ['O3/O1/27', '2027-01-03'], ['12 JANV 2027', '2027-01-12'], ['12JAN27', '2027-01-12'], ['05 AOÛT 2027', '2027-08-05'], ['15 JUIL 27', '2027-07-15'], ['15 JUIN 27', '2027-06-15'],
  ['06/2028', '2028-06-30'], ['FEV 2028', '2028-02-29'], ['2027-03-04', '2027-03-04'], ['PROD 20/12/26 EXP 20/03/27', '2027-03-20'], ['31/12', '2026-12-31'], ['03/01', '2027-01-03'], ['03 JAN', '2027-01-03'], ['31/02/27', null], ['L 120127', null], ['12/01/71', null], ['10:45', null], ['3017620422003', null], ['', null], ['12/01/', null]]) assert.equal(O.lireDate(t, '2026-12-26'), a, t);
assert.equal(new Set(R.map(x => x.id)).size, R.length); console.log('calculs : ok,', R.length, 'recettes');
