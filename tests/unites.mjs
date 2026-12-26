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
assert.equal(new Set(R.map(x => x.id)).size, R.length); console.log('calculs : ok,', R.length, 'recettes');
