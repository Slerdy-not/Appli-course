// Calculs sans affichage : dates, prix, comparaison des magasins, recettes possibles.
export const deuxChiffres = n => String(n).padStart(2, '0');
export const jourLocal = (d = new Date()) => `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}`;
const versDate = s => { const [a, m, j] = s.split('-').map(Number); return new Date(a, m - 1, j); };
export const joursRestants = (s, auj = jourLocal()) => Math.round((versDate(s) - versDate(auj)) / 864e5);
export const dateCourte = s => versDate(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== jourLocal().slice(0, 4) && Math.abs(joursRestants(s)) > 90 ? { year: 'numeric' } : {}) });
export const dateLongue = s => versDate(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
// Chiffre de contrôle des codes EAN et UPC, pour écarter une mauvaise lecture.
export const bonCode = c => /^(\d{8}|\d{12,13})$/.test(c) && [...c.slice(0, -1)].reverse().reduce((t, x, i) => t + x * (i % 2 ? 1 : 3), +c.at(-1)) % 10 === 0;
export const euros = n => Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
export const lireNombre = s => { const t = String(s ?? '').trim().replace(/[\s€]/g, '').replace(',', '.'); return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null; };
// Contenance écrite dans un format : « 6 x 25 cl » donne { valeur: 1.5, u: 'L' }. null si ce n'est ni un poids ni un volume.
const UNITES = { kg: [1, 'kg'], kilo: [1, 'kg'], kilos: [1, 'kg'], g: [.001, 'kg'], gr: [.001, 'kg'], grammes: [.001, 'kg'], mg: [1e-6, 'kg'], l: [1, 'L'], litre: [1, 'L'], litres: [1, 'L'], dl: [.1, 'L'], cl: [.01, 'L'], ml: [.001, 'L'] };
export function mesure(format) {
  const m = String(format ?? '').match(/(?<![\d,.\p{L}])(?:(\d{1,3})\s*[x×*]\s*)?(\d{1,5}(?:[.,]\d{1,3})?)\s*(kilos?|kg|grammes|gr|mg|g|litres?|l|dl|cl|ml)(?![\p{L}\d])(?:\s*[x×*]\s*(\d{1,3})(?![\d,.]))?/iu); if (!m) return null;
  const [k, u] = UNITES[m[3].toLowerCase()], nb = +(m[1] ?? m[4] ?? 1), un = Number(m[2].replace(',', '.')), valeur = nb * un * k; if (!(valeur > 0)) return null;
  const s = { l: 'L', litre: 'L', litres: 'L', kilo: 'kg', kilos: 'kg', gr: 'g', grammes: 'g' }[m[3].toLowerCase()] ?? m[3].toLowerCase(); return { valeur, u, texte: m[0], propre: `${nb > 1 ? nb + ' x ' : ''}${m[2].replace('.', ',')} ${s}` };
}
// Prix ramené au kilo ou au litre, ou '' si le format ne le permet pas.
export function prixUnite(prix, format) { const m = mesure(format); return m && prix > 0 ? `${euros(prix / m.valeur)} le ${m.u === 'kg' ? 'kilo' : 'litre'}` : ''; }
export function etatDate(s, auj) {
  if (!s) return { texte: 'Sans date', niveau: 2 };
  const j = joursRestants(s, auj);
  if (j < 0) return { texte: j === -1 ? 'Périmé depuis hier' : `Périmé depuis ${-j} jours`, niveau: 0 };
  if (j === 0) return { texte: "Périme aujourd'hui", niveau: 0 };
  if (j === 1) return { texte: 'Périme demain', niveau: 0 };
  if (j <= 4) return { texte: `${dateCourte(s)} (${j} jours)`, niveau: 1 };
  return { texte: dateCourte(s), niveau: 2 };
}
// Date de péremption dans un texte lu sur un emballage : la plus tardive des dates plausibles, sinon null.
const MOIS = [/^JAN/, /^F[EB]/, /^MAR/, /^A[VP]R/, /^MA[IY]/, /^JUI?N/, /^JU[I]?L/, /^A(OU|UG)/, /^SEP/, /^OCT/, /^NOV/, /^DEC/];
export function lireDate(texte, auj = jourLocal()) {
  const t = String(texte ?? '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[0-9OQILSB]*\d[0-9OQILSB]*/g, x => x.replace(/[OQ]/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8')); // confusions fréquentes, seulement à côté d'un chiffre
  const an = +auj.slice(0, 4), oui = [];
  const voir = (j, m, a, liste = oui) => { a = +a < 100 ? 2000 + +a : +a; m = +m; const fin = new Date(a, m, 0).getDate(); j = j ? +j : fin; if (m < 1 || m > 12 || j < 1 || j > fin) return; const s = `${a}-${deuxChiffres(m)}-${deuxChiffres(j)}`, r = joursRestants(s, auj); if (r >= -60 && r <= 2200) liste.push(s); };
  const mot = x => MOIS.findIndex(r => r.test(x)) + 1, S = '\\s*[/.\\-]\\s*', chaque = (re, f) => { for (const x of t.matchAll(new RegExp(re, 'g'))) f(x); };
  chaque(`(?<!\\d)(20\\d\\d)${S}(\\d\\d)${S}(\\d\\d)(?!\\d)`, x => voir(x[3], x[2], x[1]));
  chaque(`(?<![\\d/.\\-])(\\d{1,2})(?:${S}|\\s+)(\\d{1,2})(?:${S}|\\s+)(20\\d\\d|\\d\\d)(?![\\d:])`, x => voir(x[1], x[2], x[3]));
  chaque('(?<!\\d)(\\d{1,2})[\\s/.\\-]*([A-Z]{3,9})[\\s/.\\-]*(20\\d\\d|\\d\\d)(?![\\d:])', x => voir(x[1], mot(x[2]), x[3]));
  if (!oui.length) { // sans jour : fin du mois
    chaque(`(?<![\\d/.\\-])(\\d\\d)${S}(20\\d\\d)(?!\\d)`, x => voir(0, x[1], x[2])); chaque('(?<![A-Z\\d])([A-Z]{3,9})[\\s/.\\-]*(20\\d\\d)(?!\\d)', x => voir(0, mot(x[1]), x[2]));
  }
  if (!oui.length) { // sans année : la date la plus proche d'aujourd'hui
    const proche = (j, m) => { const c = []; for (const a of [an - 1, an, an + 1]) voir(j, m, a, c); c.sort((x, y) => Math.abs(joursRestants(x, auj)) - Math.abs(joursRestants(y, auj))); if (c[0]) oui.push(c[0]); };
    chaque('(?<![\\d/.\\-])(\\d\\d)\\s*/\\s*(\\d\\d)(?!\\s*[\\d/.\\-])', x => proche(x[1], x[2])); chaque('(?<!\\d)(\\d{1,2})[\\s.\\-]*([A-Z]{3,9})(?![\\s/.\\-]*\\d)', x => proche(x[1], mot(x[2])));
  }
  return oui.sort().at(-1) ?? null;
}
export const parDate = (a, b) => (a.peremption ?? '9999').localeCompare(b.peremption ?? '9999');

// Dernier prix connu par produit et magasin : { produit: [{magasin, prix, le}] } du moins cher au plus cher.
export function derniersPrix(prix) {
  const m = new Map();
  for (const p of [...prix].sort((a, b) => a.releve_le.localeCompare(b.releve_le) || a.note_le.localeCompare(b.note_le))) {
    if (!m.has(p.produit_id)) m.set(p.produit_id, new Map());
    m.get(p.produit_id).set(p.magasin_id, { magasin: p.magasin_id, prix: Number(p.prix), le: p.releve_le });
  }
  return new Map([...m].map(([k, v]) => [k, [...v.values()].sort((a, b) => a.prix - b.prix)]));
}
// D'abord le plus de prix connus, puis le total. « complet » : ce magasin a un prix pour chaque produit dont on connaît un prix,
// donc son total se compare honnêtement aux autres magasins complets.
export function meilleurMagasin(liste, derniers) {
  const t = new Map();
  for (const l of liste) for (const p of derniers.get(l.produit_id) ?? []) {
    const x = t.get(p.magasin) ?? { magasin: p.magasin, connus: 0, total: 0 };
    x.connus++; x.total += p.prix * Number(l.quantite); t.set(p.magasin, x);
  }
  const connus = liste.filter(l => derniers.get(l.produit_id)?.length).length;
  return [...t.values()].map(x => ({ ...x, complet: x.connus === connus })).sort((a, b) => b.connus - a.connus || a.total - b.total);
}
export const simple = s => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const mots = s => ' ' + simple(s).split(' ').map(m => m.length > 3 ? m.replace(/[sx]$/, '') : m).join(' ') + ' ';
// Un ingrédient : [nom affiché, quantité, mots qui conviennent, mots qui excluent]
export const convient = (nom, ing) => { const n = mots(nom); return (ing[2] ?? [ing[0]]).some(k => n.includes(mots(k))) && !(ing[3] ?? []).some(k => n.includes(mots(k))); };
export function recettesPossibles(recettes, stock, auj = jourLocal()) {
  const bons = stock.filter(s => !s.peremption || joursRestants(s.peremption, auj) >= 0).sort(parDate);
  return recettes.map(r => {
    const ings = r.ing.map(i => ({ nom: i[0], q: i[1], stock: bons.find(s => convient(s.nom, i)) }));
    const manque = ings.filter(i => !i.stock), urgents = ings.filter(i => i.stock?.peremption && joursRestants(i.stock.peremption, auj) <= 4);
    return { ...r, ings, manque, urgents, a: ings.length - manque.length };
  }).filter(r => r.a > 0 && r.manque.length <= 2)
    .sort((x, y) => x.manque.length - y.manque.length || y.urgents.length - x.urgents.length || y.a - x.a);
}
export const mois = (s, d = 0) => { const [a, m] = s.split('-').map(Number); const x = new Date(a, m - 1 + d, 1); return `${x.getFullYear()}-${deuxChiffres(x.getMonth() + 1)}`; };
export const nomMois = s => versDate(s + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
export function depensesDuMois(dep, m) {
  const d = dep.filter(x => x.jour.startsWith(m)), par = new Map();
  for (const x of d) par.set(x.magasin || 'Sans magasin', (par.get(x.magasin || 'Sans magasin') ?? 0) + Math.round(x.montant * 100));
  return { lignes: d.sort((a, b) => b.jour.localeCompare(a.jour) || b.ajoute_le.localeCompare(a.ajoute_le)), total: [...par.values()].reduce((a, b) => a + b, 0) / 100,
    magasins: [...par].map(([nom, c]) => ({ nom, total: c / 100 })).sort((a, b) => b.total - a.total) };
}
