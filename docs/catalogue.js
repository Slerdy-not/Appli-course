// Produits des enseignes (Open Food Facts et ses bases sœurs) et prix relevés en magasin par des bénévoles (Open Prices).
// Ne partent d'ici que les mots cherchés, les codes-barres et, si la personne l'accepte, sa position arrondie à 1 km environ.
import { simple, jourLocal } from './outils.js';
// [nom affiché, étiquettes de magasin, marques propres, reconnaissance dans le nom d'un magasin]
export const ENSEIGNES = [
  ['Carrefour', ['carrefour', 'carrefour-market', 'carrefour-city'], ['carrefour', 'carrefour-bio', 'simpl'], /carrefour/],
  ['Leclerc', ['leclerc', 'e.leclerc'], ['marque-repere', 'bio-village', 'delisse', 'eco'], /leclerc/],
  ['Lidl', ['lidl'], ['lidl', 'milbona', 'envia', 'combino', 'saskia', 'freeway', 'solevita', 'dulano'], /lidl/],
  ['Intermarché', ['intermarche', 'intermarché'], ['chabrior', 'paturages', 'monique-ranou', 'paquito', 'saint-eloi'], /intermarche/],
  ['Auchan', ['auchan'], ['auchan', 'auchan-bio'], /auchan/],
  ['Super U', ['magasins-u', 'magasins u', 'super u', 'hyper u'], ['u', 'u-bio'], /(super|hyper|magasins?|^) ?u( |$|express)/],
  ['Aldi', ['aldi'], ['aldi', 'milsa'], /aldi/], ['Netto', ['netto'], ['netto'], /netto/], ['Monoprix', ['monoprix'], ['monoprix', 'monoprix-bio'], /monoprix|monop/],
  ['Franprix', ['franprix'], ['franprix'], /franprix/], ['Casino', ['casino'], ['casino', 'casino-bio'], /casino/], ['Picard', ['picard'], ['picard'], /picard/]];
export const PARIS = { lat: 48.8566, lon: 2.3522 };
const PRIX = 'https://prices.openfoodfacts.org/api/v1/', net = s => String(s ?? '').replace(/\s+/g, ' ').trim();
// Nom et format propres ; la marque est ajoutée si le nom ne la contient pas déjà.
export function nommer(p) {
  const long = net(p?.product_name_fr || p?.product_name); let nom = long.length > 40 ? net(p.generic_name_fr || p.abbreviated_product_name_fr) || long : long; if (!nom) return null;
  const marque = net((Array.isArray(p.brands) ? p.brands[0] : String(p.brands ?? '').split(',')[0])?.replace(/^\w\w:/, '').replace(/-/g, ' '));
  if (marque && marque.length <= 25 && !simple(nom).includes(simple(marque)) && nom.length + marque.length < 70) nom += ' ' + marque[0].toUpperCase() + marque.slice(1);
  return { nom: (nom[0].toUpperCase() + nom.slice(1)).slice(0, 80), format: net(p.quantity).replace(/\s*[e℮]$/, '').slice(0, 40) };
}
async function lire(url, params, delai = 9000) {
  const r = await fetch(params ? `${url}?${new URLSearchParams(params)}` : url, { signal: AbortSignal.timeout?.(delai), credentials: 'omit' });
  if (r.status === 429) throw { clair: 'Trop de recherches d\'un coup. Attends une minute.' }; if (r.status === 404) return null; if (!r.ok) throw Error('network'); return r.json();
}
// Nom d'un produit d'après son code-barres : alimentation d'abord, puis hygiène, entretien et autres objets. null = inconnu partout.
export async function chercherProduit(code) {
  const essais = [() => lire(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`, { fields: 'product_name_fr,product_name,abbreviated_product_name_fr,generic_name_fr,brands,quantity' }).then(d => nommer(d?.product)), () => lire(`${PRIX}products/code/${encodeURIComponent(code)}`).then(nommer)];
  let panne; for (const f of essais) try { const p = await f(); if (p) return p; } catch (e) { panne = e; }
  if (panne) throw panne; return null;
}

// rapide : une seule page, pour la recherche pendant la saisie.
export async function chercherCatalogue(texte, enseigne, rapide) {
  const mots = net(texte.replace(/[^\p{L}\p{N}%' -]/gu, ' ').replace(/\b(AND|OR|NOT)\b/g, ' ')).replace(/(^| )-+/g, ' ').trim(); if (!mots) return [];
  const e = ENSEIGNES.find(x => x[0] === enseigne), ou = (champ, l, pre = '') => l.map(x => `${champ}:"${pre}${x}"`).join(' OR ');
  const q = `${mots} countries:"en:france"${e ? ` AND (${ou('stores', e[1])} OR ${ou('brands', e[2], 'xx:')})` : ''}`, champs = 'code,product_name,product_name_fr,abbreviated_product_name_fr,generic_name_fr,brands,quantity';
  const page = n => lire('https://search.openfoodfacts.org/search', { q, langs: 'fr', page_size: 100, page: n, sort_by: '-unique_scans_n', fields: champs }).then(d => d?.hits ?? []);
  const releves = lire(PRIX + 'products', { product_name__like: mots, price_count__gte: 1, order_by: '-price_count', size: 100 }, 6000).then(d => d?.items ?? []);
  const r = await Promise.allSettled([page(1), rapide ? [] : page(2), releves]); if (r[0].status === 'rejected' && r[2].status === 'rejected') throw r[0].reason;
  const [un, deux, prix] = r.map(x => x.value ?? []), ms = simple(mots).split(' ').filter(m => m.length > 1).map(m => m.replace(/s$/, '')), vus = new Set();
  return [...prix.map((p, i) => [p, 49 - i * .4, true]), ...[...un, ...deux].map((p, i) => [p, 49 - i * .24, false])].map(([p, bonus, releve]) => { const n = nommer(p); if (!n) return null; const s = simple(n.nom); return { code: String(p.code), ...n, releve, rang: ms.filter(m => s.includes(m)).length * 100 + (s.startsWith(ms[0]) ? 50 : 0) + bonus }; })
    .filter(p => { if (!p || p.rang < 100) return false; const k = simple(p.nom + ' ' + p.format); if (vus.has(k) || vus.has(p.code)) return false; vus.add(k).add(p.code); return true; }).sort((a, b) => b.rang - a.rang).slice(0, 160);
}
// Produits dont le nom contient au moins un des mots lus sur une photo, les plus ressemblants d'abord.
export async function chercherMots(mots) {
  const d = await lire('https://search.openfoodfacts.org/search', { q: `(${mots.join(' OR ')}) countries:"en:france"`, langs: 'fr', page_size: 60, fields: 'code,product_name,product_name_fr,abbreviated_product_name_fr,generic_name_fr,brands,quantity' });
  return (d?.hits ?? []).map(p => { const n = nommer(p); return n && { ...n, marque: Array.isArray(p.brands) ? p.brands.join(' ').replace(/\w\w:/g, '') : p.brands ?? '' }; }).filter(Boolean);
}
export function distance(a, b) { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); }
// Dernier prix vu dans chaque magasin depuis un an : { code: [{ magasin, ville, km, prix, le }] }. zone = { lat, lon, km } ou null pour toute la France (un prix par enseigne).
export async function prixReleves(codes, zone, enseigne) {
  const il = new Date(), r = {}, e = ENSEIGNES.find(x => x[0] === enseigne), paquets = []; il.setFullYear(il.getFullYear() - 1);
  for (let i = 0; i < codes.length; i += 20) paquets.push(codes.slice(i, i + 20));
  const lus = await Promise.allSettled(paquets.map(p => lire(PRIX + 'prices', { product_code__in: p.join(','), currency: 'EUR', date__gte: jourLocal(il), order_by: '-date', size: 100, ...(zone ? { lat: zone.lat.toFixed(2), lon: zone.lon.toFixed(2), radius_km: zone.km + 1 } : { location__osm_address_country_code: 'FR' }) })));
  if (lus.length && lus.every(x => x.status === 'rejected')) throw lus[0].reason;
  for (const x of lus.flatMap(l => l.value?.items ?? [])) {
    const l = x.location, m = simple(`${l?.osm_brand ?? ''} ${l?.osm_name ?? ''}`), connue = ENSEIGNES.find(e => e[3].test(m)); if (!(x.price > 0) || x.price_is_discounted || (e && connue !== e) || (!zone && !connue)) continue;
    const km = zone && l.osm_lat != null ? distance(zone, { lat: +l.osm_lat, lon: +l.osm_lon }) : null; if (zone && !(km <= zone.km)) continue;
    const magasin = connue?.[0] ?? (net(l.osm_name).slice(0, 30) || 'Magasin'), cle = zone ? x.location_id ?? l.id : magasin, t = r[x.product_code] ??= []; if (!t.some(y => y.cle === cle)) t.push({ cle, magasin, ville: zone ? net(l.osm_address_city) : '', km, prix: Number(x.price), le: x.date });
  }
  for (const t of Object.values(r)) t.sort((a, b) => a.prix - b.prix || a.km - b.km); return r;
}
