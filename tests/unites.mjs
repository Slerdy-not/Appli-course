import * as O from '../docs/outils.js'; import { lireTicket, reunir, lieuProbable } from '../docs/lecture.js'; import R from '../docs/recettes.js'; import assert from 'node:assert';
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
assert.equal(new Set(R.map(x => x.id)).size, R.length); for (const [f, x] of [['1 L', '2,00 € le litre'], ['6 x 25 cl', '1,33 € le litre'], ['500 g (4x125g)', '4,00 € le kilo'], ['125 g x 4', '4,00 € le kilo'], ['1,5L', '1,33 € le litre'], ['12 œufs', ''], ['', ''], ['4 gros', '']]) assert.equal(O.prixUnite(2, f).replace(/\u00a0|\u202f/g, ' '), x, f);
// Tickets de caisse : plusieurs présentations d'enseignes
const tk = (x, attendu) => { const r = lireTicket(x, '2026-12-26'); assert.deepEqual([r.magasin, r.jour, r.total, r.somme, r.articles.map(a => [a.nom, a.format, a.quantite, a.prix])], attendu, JSON.stringify(r)); };
tk('CARREFOUR MARKET\nLAIT DEMI ECREME 1L        1,15 A\nYAOURT NATURE X4   1,78 €\n2 X 0,89\nBANANES\n0,845 kg x 1,99 €/kg       1,68\nCOCA COLA 1.5L   2 x 2,10    4,20 B\nREMISE IMMEDIATE   -0,50\nCARTE D OR VANILLE 3,00\nTOTAL A PAYER   11,31\nCB 11,31\nTVA 5.5%  0,42\n26/12/2026 18:02', ['Carrefour', '2026-12-26', 11.31, 11.31, [['Lait demi ecreme', '1 L', 1, 1.15], ['Yaourt nature x4', '', 2, .89], ['Bananes', '845 g', 1, 1.68], ['Coca cola', '1,5 L', 2, 1.85], ['Carte d or vanille', '', 1, 3]]]);
{ const a = lireTicket("° | PATES 5006   0,95 À       È\nÉ    BANANES    1,68 À"); assert.deepEqual(a.articles.map(x => [x.nom, x.format, x.prix]), [['Pates', '500 g', .95], ['Bananes', '', 1.68]]); }
tk('LIDL\nArticle  P.U.EUR Qté  EUR\nRadis roses 0,99 2   1,98 A T\nSac cabas  0,99 1  0,99 B\nA payer   2 97\nLe 20.12.26', ['Lidl', '2026-12-20', 2.97, 2.97, [['Radis roses', '', 2, .99], ['Sac cabas', '', 1, .99]]]);
tk('E.LECLERC\n>> EPICERIE\nBLANC POULET 120G\n 2 X.0.996   1.98\nPAT CREME UHT 12% 3X 1,76 EUR A\nTRAITEUR LS   110€\nTotal 3 articles 4.84', ['Leclerc', null, 4.84, 4.84, [['Blanc poulet', '120 g', 2, .99], ['Pat creme uht 12% 3x', '', 1, 1.76], ['Traiteur ls', '', 1, 1.1]]]);
{ const a = lireTicket('AAAA 1,00\nBBBB 2,00\nCCCC 3,00'), b = lireTicket('BBBB 2,00\nCCCC 3,00\nDDDD 4,00\nTOTAL 10,00'), r = reunir(a, b); assert.deepEqual([r.somme, r.total, r.articles.length], [10, 10, 4]); } // deux photos qui se recouvrent
assert.deepEqual(['Glace vanille', 'Pates 500g', 'Lessive', 'Jambon', 'Yaourt chocolat'].map(lieuProbable), ['congelateur', 'placard', 'aucun', 'frigo', 'frigo']);
assert.equal(lireTicket('PATES 6,95\nLAIT 1,15\nTOTAL 2,10').articles[0].prix, .95); // 0 lu comme un 6, corrigé grâce au total
console.log('calculs : ok,', R.length, 'recettes');
