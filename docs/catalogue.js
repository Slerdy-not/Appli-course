// Produits des enseignes (Open Food Facts) et prix relevés en magasin par des bénévoles (Open Prices). Aucune donnée de la famille n'est envoyée.
import { simple, jourLocal } from './outils.js';
// [nom affiché, filtre de recherche, reconnaissance dans le nom d'un magasin]
export const ENSEIGNES = [['Carrefour', 'carrefour', /carrefour/], ['Leclerc', '(leclerc OR "e.leclerc")', /leclerc/], ['Lidl', 'lidl', /lidl/], ['Intermarché', '(intermarché OR intermarche)', /intermarche/], ['Auchan', 'auchan', /auchan/],
  ['Super U', '("magasins u" OR "magasins-u" OR "super u" OR "hyper u")', /(super|hyper|magasins?|^) ?u( |$|express)/], ['Aldi', 'aldi', /aldi/], ['Netto', 'netto', /netto/], ['Monoprix', 'monoprix', /monoprix/], ['Casino', 'casino', /casino/], ['Picard', 'picard', /picard/]];
const net = s => String(s ?? '').replace(/\s+/g, ' ').trim();
// Nom et format propres ; la marque est ajoutée si le nom ne la contient pas déjà.
export function nommer(p) {
  const long = net(p?.product_name_fr || p?.product_name); let nom = long.length > 40 ? net(p.generic_name_fr || p.abbreviated_product_name_fr) || long : long; if (!nom) return null;
  const marque = net((Array.isArray(p.brands) ? p.brands[0] : String(p.brands ?? '').split(',')[0])?.replace(/^\w\w:/, '').replace(/-/g, ' '));
  if (marque && marque.length <= 25 && !simple(nom).includes(simple(marque)) && nom.length + marque.length < 70) nom += ' ' + marque[0].toUpperCase() + marque.slice(1);
  return { nom: (nom[0].toUpperCase() + nom.slice(1)).slice(0, 80), format: net(p.quantity).replace(/\s*[e℮]$/, '').slice(0, 40) };
}
async function lire(url) { const r = await fetch(url, { signal: AbortSignal.timeout?.(12000), credentials: 'omit' }); if (r.status === 429) throw { clair: 'Trop de recherches d\'un coup. Attends une minute.' }; if (!r.ok) throw Error('network'); return r.json(); }

export async function chercherCatalogue(texte, enseigne) {
  const mots = net(texte.replace(/[^\p{L}\p{N}%' -]/gu, ' ').replace(/\b(AND|OR|NOT)\b/g, ' ')).replace(/(^| )-+/g, ' ').trim(); if (!mots) return [];
  const e = ENSEIGNES.find(x => x[0] === enseigne), q = `${mots} countries:"en:france"${e ? ` AND stores:${e[1]}` : ''}`;
  const d = await lire('https://search.openfoodfacts.org/search?' + new URLSearchParams({ q, langs: 'fr', page_size: 60, sort_by: '-unique_scans_n', fields: 'code,product_name,product_name_fr,abbreviated_product_name_fr,generic_name_fr,brands,quantity' }));
  const ms = simple(mots).split(' ').filter(m => m.length > 1).map(m => m.replace(/s$/, '')), vus = new Set();
  return (d.hits ?? []).map((p, i) => { const n = nommer(p); if (!n) return null; const s = simple(n.nom); return { code: String(p.code), ...n, rang: ms.filter(m => s.includes(m)).length * 100 + (s.startsWith(ms[0]) ? 50 : 0) + 49 - Math.floor(i * .8) }; })
    .filter(p => { if (!p || p.rang < 100) return false; const k = simple(p.nom + ' ' + p.format); if (vus.has(k)) return false; vus.add(k); return true; }).sort((a, b) => b.rang - a.rang).slice(0, 20);
}
// Dernier prix vu par enseigne depuis un an, du moins cher au plus cher : { code: [{ enseigne, prix, le }] }.
export async function prixRepandus(codes) {
  const il = new Date(); il.setFullYear(il.getFullYear() - 1);
  const d = await lire('https://prices.openfoodfacts.org/api/v1/prices?' + new URLSearchParams({ product_code__in: codes.join(','), currency: 'EUR', location__osm_address_country_code: 'FR', date__gte: jourLocal(il), order_by: '-date', size: 100 })), r = {};
  for (const x of d.items ?? []) {
    const m = simple(x.location?.osm_brand || x.location?.osm_name || ''), e = ENSEIGNES.find(e => e[2].test(m)); if (!e || !(x.price > 0) || x.price_is_discounted) continue;
    const l = r[x.product_code] ??= []; if (!l.some(y => y.enseigne === e[0])) l.push({ enseigne: e[0], prix: Number(x.price), le: x.date });
  }
  for (const l of Object.values(r)) l.sort((a, b) => a.prix - b.prix); return r;
}
