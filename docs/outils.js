// Calculs sans affichage : dates, prix, comparaison des magasins, recettes possibles.
export const deuxChiffres = n => String(n).padStart(2, '0');
export const jourLocal = (d = new Date()) => `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}`;
const versDate = s => { const [a, m, j] = s.split('-').map(Number); return new Date(a, m - 1, j); };
export const joursRestants = (s, auj = jourLocal()) => Math.round((versDate(s) - versDate(auj)) / 864e5);
export const dateCourte = s => versDate(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== jourLocal().slice(0, 4) && Math.abs(joursRestants(s)) > 90 ? { year: 'numeric' } : {}) });
export const euros = n => Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
export const lireNombre = s => { const t = String(s ?? '').trim().replace(/[\s€]/g, '').replace(',', '.'); return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null; };
export function etatDate(s, auj) {
  if (!s) return { texte: 'Sans date', niveau: 2 };
  const j = joursRestants(s, auj);
  if (j < 0) return { texte: j === -1 ? 'Périmé depuis hier' : `Périmé depuis ${-j} jours`, niveau: 0 };
  if (j === 0) return { texte: "Périme aujourd'hui", niveau: 0 };
  if (j === 1) return { texte: 'Périme demain', niveau: 0 };
  if (j <= 4) return { texte: `${dateCourte(s)} (${j} jours)`, niveau: 1 };
  return { texte: dateCourte(s), niveau: 2 };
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
const mots = s => ' ' + simple(s).split(' ').map(m => m.length > 3 ? m.replace(/[sx]$/, '') : m).join(' ') + ' ';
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
