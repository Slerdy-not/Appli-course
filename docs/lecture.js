// Comprendre un texte lu sur une photo : ticket de caisse ou emballage. Aucun accès à l'écran ici, tout se teste seul.
import { simple, mesure, lireDate, jourLocal, joursRestants, deuxChiffres } from './outils.js';
import { ENSEIGNES, chercherMots } from './catalogue.js';
const cent = x => Math.round(x * 100) / 100, net = s => s.replace(/\s+/g, ' ').trim();
const chiffres = s => s.replace(/[OQo]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8'); // confusions fréquentes, seulement là où un nombre est attendu
const N = '[\\dOQoIl|SB]', PRIX = `-?\\s?${N}{1,4}\\s?[.,]\\s?${N}{2}`;
const FIN = new RegExp(`(?<![\\w.,])(${PRIX})(?:6(?=[\\s.]*$))?(?![\\d,]|\\.\\d|\\s?%|\\s*/\\s*k)\\s*(?:€|EUR|eur|[eE£](?![a-zA-Z]))?\\s*-?\\s*(?:[(\\[]?[A-Z\\d]{1,2}[)\\]]?|[*€])?(?:\\s+[A-Z\\d]{1,2})?\\s*[.,;:'|_~!}\\]-]*$`); // un « 6 » collé après les centimes est souvent un « € » mal lu
const SANS_VIRGULE = /(?<![\d.,])(\d{1,2}\d{2})\s?€\s*$/; // « 110€ » pour 1,10 €
// Colonnes « prix, quantité, total » (Lidl) ou « quantité, prix, total ».
const COLONNES = [[new RegExp(`(?<![\\w.,])(${PRIX})\\s+(\\d{1,2})\\s+(${PRIX})(?!\\d)`), 2, 1], [new RegExp(`(?<![\\w.,])(\\d{1,2})\\s+(${PRIX})\\s+(${PRIX})(?!\\d)`), 1, 2]];
const nombre = s => Number(chiffres(s).replace(/\s/g, '').replace(',', '.'));
const FOIS = new RegExp(`(?<![\\w,.])(\\d{1,2})\\s*(?:[xX×*]|pcs?|unit[eé]s?)[\\s.]*(?:a|à)?\\s*(${PRIX})(?:6(?!\\d))?\\s*(?:€|EUR)?`), FOIS2 = new RegExp(`(${PRIX})\\s*(?:€|EUR)?\\s*[xX×*]\\s*(\\d{1,2})(?![\\d,.])`);
const POIDS = new RegExp(`(\\d{1,2}\\s?[.,]\\s?\\d{3})\\s*(?:kg|KG|Kg|k9)?\\s*[xX×*a-zà ]{1,3}\\s*(${PRIX})\\s*(?:€|EUR)?\\s*(?:/\\s*(?:kg|KG|Kg|k9))?`);
const HORS = /^(sous ?total|s total|total|a payer|net a payer|montant|reste a payer|cb|carte (bancaire|bleue|visa|fidelite)|visa|mastercard|especes?|rendu|monnaie|tva|taux|ht|ttc|cheque|ticket rest|titre|nombre|nb|articles?|avantage|fidelite|solde|cagnotte|points?|paiement|paye|eur|dont|vous avez|economie|contactless|sans contact|debit|code tva|siret|tel|caisse|heure|date|bienvenue)\b/;
const TOTAL = /^(\d+ articles? .*(a payer|total)|total|a payer|payer|net a payer|montant (a payer|du|total|ttc)|montant|reste a payer|cb|carte bancaire|carte bleue|paiement|especes?)\b/; const REMISE = /\b(remises?|rem|reductions?|reduc|rabais|prix en baisse|bon (de )?(reduction|achat|immediat)|offerts?|lidl plus|coupons?|promos?|promotions?)\b|^(\w )?le lot de \d/;
const HORS_TOTAL = /^total (remises?|promotions?|hors|avantages?|economies?|tva|ht|eligible|vign|pochette)\b/;
export function magasinLu(texte) {
  const l = String(texte).split('\n').map(simple).filter(Boolean); // l'en-tête d'abord, puis le reste du ticket
  for (const part of [l.slice(0, 8), l]) for (const x of part) { const e = ENSEIGNES.find(e => e[0] === 'Super U' ? /(super|hyper) u\b|\bu express\b/.test(x) : new RegExp(`\\b(${e[3].source})`).test(x)); if (e) return e[0]; }
  return '';
}
// Date d'achat : la plus récente des dates passées.
export function jourLu(texte, auj = jourLocal()) {
  const oui = [];
  for (const x of String(texte).matchAll(/(?<!\d)(\d{2})\s?[/.\-]\s?(\d{2})\s?[/.\-]\s?(20\d\d|\d\d)(?!\d)/g)) { const [j, m, a] = [+x[1], +x[2], +x[3] < 100 ? 2000 + +x[3] : +x[3]]; if (m < 1 || m > 12 || j < 1 || j > new Date(a, m, 0).getDate()) continue; const s = `${a}-${deuxChiffres(m)}-${deuxChiffres(j)}`, r = joursRestants(s, auj); if (r <= 0 && r > -400) oui.push(s); }
  return oui.sort().at(-1) ?? null;
}
// Enlève ce qui n'est pas un nom : codes et numéros isolés au début ou à la fin, signes de colonne, taux de TVA.
function epurer(x) {
  let nom = net(x.replace(/\s\d+[.,]\s?\d\d\s*(€|EUR)?\s*$/i, '').replace(/[|_~«»#*+$"“”]/g, ' ').replace(/\(\s*\d*\s*\)/g, ' ')), avant;
  do { avant = nom; nom = nom.replace(/^[^\p{L}\d]+|[^\p{L}\d%)]+$/gu, '').replace(/^(T?\d+\s?[xX]\s+|\d+[\s.:-]+|[TA]\s+)(?=\p{L}{2})/u, '');
    if (!/(^|\s)1664$/.test(nom)) nom = nom.replace(/(?:[\s,.;:(/-]+(?:n[°o]\s*)?|(?<=\p{L}{3}))\d{4,}$/iu, '').replace(/[\s,.;:(/-]+(?:n[°o]\s*)?\d+$/i, ''); nom = nom.replace(/[\s,]+(?:kg|le|la|de|x|\(?\d{1,2}\s?x\s?\d?)$/i, ''); } while (nom !== avant);
  return net(nom.replace(/(?<!\d)\s*,[\s,]*|\s*,[\s,]+/g, ', '));
}
// « LAIT 1/2 ECR 1L 0514847 » devient { nom: 'Lait 1/2 ecr', format: '1 L' }.
export function nomTicket(brut) {
  let nom = epurer(brut.replace(/(?<!\d)([1-9]\d{0,2}0)6\s*$/, '$1G')), format = '';
  const m = mesure(nom); if (m) { const reste = epurer(nom.replace(m.texte, ' ')); if (reste.replace(/[^\p{L}]/gu, '').length >= 3) { nom = reste; format = m.propre; } }
  if (nom === nom.toUpperCase()) nom = nom.toLowerCase(); return { nom: (nom[0]?.toUpperCase() ?? '') + nom.slice(1, 80), format };
}
// Sans accents (les tickets n'en ont presque pas), ni bords du papier pris pour une lettre ou un trait.
const nettoyer = l => net(l.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\s*\S?\s*[|]\s*/, '').replace(/^\s*\S\s{2,}/, '').replace(/(\s{2,}[^\s\d€]){1,2}\s*$/, '').replace(/^[\s‘’'°.,_~]+/, '').replace(/[–—−]\s*(?=EUR|€)/g, '').replace(/(?<=\d\s+)[–—−](?=\d)/g, ' ').replace(/[–—−]/g, '-'));
const COLLE = /(\d+[.,]\d\d)\s+(\d{1,2})\s+(\d{3,5})(?=\s*[A-Z]{0,2}\s*[A-Z]?$)/; // « 4,72 1 472 A » : virgule perdue
const lettres = x => x.replace(/[^\p{L}]/gu, '').length, POSTE = new RegExp(`(?<![\\w.,])([\\w.,]{3,6})\\s+(\\d{1,2})\\s+(${PRIX})4?(?!\\d)`);
// Lit les lignes d'un ticket. montant = payé pour la ligne, réductions déduites ; prix = pour un seul ; remise = total des réductions ; total = total imprimé, pour vérifier.
export function lireTicket(texte, auj) {
  const art = [], libres = []; let total = null, attente = '', nb = null, ferme = false, sous = false;
  const poser = (brut, montant, q = 1, format, plein) => { const n = nomTicket(brut); if (lettres(n.nom) < 3 || !(montant > 0) || montant > 2000) return; art.push({ brut: net(brut), nom: n.nom, format: format ?? n.format, quantite: q, plein: cent(montant), affiche: plein, remises: [] }); };
  // Une réduction va à l'article nommé sur sa ligne, sinon à celui du dessus. Après le sous-total, sans nom, elle vaut pour tout le ticket.
  const reduire = (ligne, x) => {
    if (/\d[.,]\d/.test(attente)) return; // l'article juste au-dessus n'a pas été lu : sa réduction n'est à personne d'autre
    const m = simple(ligne.replace(new RegExp(PRIX), ' ')).split(' ').filter(w => w.length > 3 && !/^(remises?|reductions?|immediate?|rabais|prix|baisse|lidl|plus|carte|promo\w*|avantage|fidelite|coupon|offerte?|total)$/.test(w));
    const vise = m.length ? [...art].reverse().find(a => { const n = simple(a.brut).split(' '); return m.some(w => n.some(y => y === w || (w.length > 4 && y.startsWith(w.slice(0, 5))))); }) : null, a = vise ?? (sous ? null : art.at(-1));
    const pc = +(/(\d{1,2})\s?%/.exec(ligne)?.[1] ?? 0) / 100, juste = v => Math.abs(v * pc - x) <= .02;
    if (a && pc && a.quantite === 1 && !a.remises.length && !juste(a.plein) && /^6\./.test(a.plein.toFixed(2)) && juste(cent(a.plein - 6))) a.plein = cent(a.plein - 6); // « 6,99 » avec 25 % = 0,25 : c'était 0,99
    if (a) a.remises.push(cent(x)); else libres.push(cent(x));
  };
  for (const ligne of String(texte).split('\n').map(nettoyer).map(l => l.replace(COLLE, (m, u, q, t) => Math.round(nombre(u) * q * 100) === +t ? `${u} ${q} ${(t / 100).toFixed(2)}` : m))) {
    if (!ligne) continue; if (/^\W*(>|»)\s?[>»\s]/.test(ligne)) { attente = ''; continue; } // titre de rayon
    const s = simple(ligne), rem = REMISE.test(s), sv = ligne.match(SANS_VIRGULE), f = sv ? null : ligne.match(FIN), avant = sv ? ligne.slice(0, sv.index) : f ? ligne.slice(0, f.index) : ligne, montant = sv ? sv[1] / 100 : f ? nombre(f[1]) * (/\d\s*(€|EUR)?\s*-\s*$/.test(ligne) ? -1 : 1) : null, der = art.at(-1);
    if ((TOTAL.test(s) || /^tota\w?$/.test(s.replace(/[\d\s.,]+$/, '')) || /\btotal (a payer|ttc)\b|\bnet a payer\b/.test(s)) && !HORS_TOTAL.test(s)) { const m = montant ?? (/(?<![\d.,])(\d{1,4}) (\d{2})\s*(€|EUR)?$/.exec(ligne)?.slice(1, 3).join('.') ?? 0) * 1; if (m > 0 && total == null) total = m; if (art.length) ferme = true; continue; }
    if (/^(sous ?total|s total)\b/.test(s)) { sous = true; attente = ''; continue; }
    if (ferme || (HORS.test(s) && !(montant < 0)) || HORS_TOTAL.test(s)) { attente = ''; continue; }
    if (/\d\s?[%xX$]?.*\bsur\s+\d/.test(ligne) || /^\W*re\w{3,5} de\b(?!.*-\s?\d+[.,]\d\d\s*(€|EUR)?\s*$)/i.test(ligne)) { attente = ''; continue; } // « Remise de 4 % sur 1,65 » : déjà comprise dans le prix
    if (rem || montant < 0) { if (montant) reduire(ligne, Math.abs(montant)); attente = ''; continue; }
    const col = COLONNES.map(([re, q, u]) => { const m = ligne.match(re); return m && Math.abs(+m[q] * nombre(m[u]) - nombre(m[3])) <= .02 ? [ligne.slice(0, m.index), nombre(m[3]), +m[q]] : null; }).find(Boolean)
      ?? (m => { if (!m || !/[.,]/.test(m[1])) return null; const t = nombre(m[3]), q = +m[2]; return q > 0 && t > 0 && Math.abs(t * 100 / q - Math.round(t * 100 / q)) < .001 ? [ligne.slice(0, m.index), t, q] : null; })(ligne.match(POSTE)); // prix d'un seul mal lu : quantité et total suffisent
    if (col && lettres(col[0]) >= 3) { poser(...col); attente = ''; nb = null; continue; }
    const p = /k[g9]/i.test(ligne) ? ligne.match(POIDS) : null, x = ligne.match(FOIS), y = ligne.match(FOIS2), quoi = p ?? x ?? y;
    if (quoi) {
      const q = p ? nombre(p[1]) : +(x ? x[1] : y[2]), u = nombre(p ? p[2] : x ? x[2] : y[1]), calcul = cent(q * u); if (!(q > 0) || !(u > 0)) continue;
      if (/\d\s*\*\s{2,}/.test(quoi[0])) { poser(ligne.slice(0, quoi.index), u); attente = ''; continue; } // « VANILLE 40 *     2.64 » : l'étoile est une colonne, 40 le bout du nom
      const nom = net(ligne.slice(0, quoi.index)), suite = ligne.slice(quoi.index + quoi[0].length).match(FIN), t = suite ? nombre(suite[1]) : null, aNom = lettres(nom) >= 3 && !/^(poids|qte|quantite)/.test(simple(nom)), format = p ? `${Math.round(q * 1000)} g` : undefined;
      if (aNom && t == null && !p && !/[*]/.test(quoi[0])) poser(ligne.slice(0, quoi.index) + quoi[0].replace(new RegExp(PRIX + '.*$'), ''), u); // « CREME 12% 3X  1,76 » : 3X fait partie du nom
      else if (aNom) poser(nom, t ?? calcul, p ? 1 : q, format, calcul);
      else if (attente) { poser(attente, t ?? calcul, p ? 1 : q, format, calcul); }
      else if (der && der.quantite === 1 && Math.abs(der.plein - calcul) <= .02 + calcul * .12) { if (p) der.format = format; else der.quantite = q; } // détail imprimé sous l'article
      else if (p && der && !der.format && Math.abs((der.plein / u) % 1 - q % 1) < .01) der.format = `${Math.round(der.plein / u * 1000)} g`; // « 6,845 kg » pour 0,845 : le prix payé donne le bon poids
      else nb = p ? { q: 1, format, calcul } : { q, calcul }; // détail imprimé au-dessus de l'article
      attente = ''; continue;
    }
    if (montant == null) { attente = lettres(ligne) >= 3 ? ligne : ''; continue; }
    if (lettres(avant) >= 3) { const d = nb && Math.abs(nb.calcul - montant) <= .02 ? nb : null; poser(avant, montant, d?.q, d?.format); } else if (attente) poser(attente, montant);
    attente = ''; nb = null;
  }
  for (const a of art) {
    // Un « 0 » barré est souvent lu « 6 » ou « 60 » : une réduction plus grosse que l'article redevient plausible avec un 0.
    let reste = a.plein; a.remises = a.remises.map(x => { if (x >= reste * .8 && Math.floor(x) !== 0) { const y = cent(x % 1); if (/^6/.test(String(Math.floor(x))) && y < reste) x = y; } if (x >= reste) return 0; reste = cent(reste - x); return x; }).filter(Boolean);
    const r = cent(a.remises.reduce((t, x) => t + x, 0)); if (r && a.affiche && Math.abs(a.affiche - r - a.plein) <= .02) a.plein = a.affiche; // « 1*2,91  1,92 » puis « remise -0,99 » : 1,92 est déjà le prix réduit
  }
  return conclure({ magasin: magasinLu(texte), jour: jourLu(texte, auj), total, articles: art, libres });
}
const net2 = a => a.corrige ? a.montant : cent(a.plein - a.remises.reduce((t, x) => t + x, 0)), somme = l => cent(l.reduce((t, a) => t + net2(a), 0));
// Un ou deux chiffres confondus (0 et 6, 1 et 7…) : corrigés quand une seule possibilité redonne le total imprimé.
const SOSIES = { 0: '689', 1: '74', 2: '7', 3: '89', 4: '19', 5: '68', 6: '058', 7: '12', 8: '0369', 9: '0384' };
function pistes(l) {
  const r = []; for (const a of l) if (!a.corrige) for (const k of [-1, ...a.remises.keys()]) {
    const v = k < 0 ? a.plein : a.remises[k], c = v.toFixed(2); for (let i = 0; i < c.length; i++) for (const x of SOSIES[c[i]] ?? '') { const m = +(c.slice(0, i) + x + c.slice(i + 1)), d = cent(m - v); if (m > 0 && net2(a) + (k < 0 ? d : -d) > 0) r.push({ a, k, m, d: k < 0 ? d : -d, fort: (c[i] + x === '60' || c[i] + x === '06') && i === c.length - 4 }); } }
  return r;
}
function conclure(t) {
  const l = t.articles, poser = p => { if (p.k < 0) p.a.plein = p.m; else p.a.remises[p.k] = p.m; }, ecart = () => cent(t.total - somme(l));
  let libre = cent((t.libres ?? []).reduce((x, y) => x + y, 0));
  if (t.total != null && l.length > 1 && Math.abs(ecart()) > .02 && !(libre && Math.abs(ecart() + libre) <= .02)) {
    const e = ecart(), p = pistes(l), un = p.filter(x => Math.abs(x.d - e) < .005), choix = un.filter(x => x.fort).length === 1 ? un.filter(x => x.fort) : un;
    if (choix.length === 1) poser(choix[0]);
    else if (!un.length) { const f = p.filter(x => x.fort), deux = []; f.forEach((x, i) => f.slice(i + 1).forEach(y => { if ((x.a !== y.a || x.k !== y.k) && Math.abs(x.d + y.d - e) < .005) deux.push([x, y]); })); if (deux.length === 1) deux[0].forEach(poser); }
  }
  if (libre && (t.total == null || Math.abs(ecart() + libre) <= .02) && somme(l) > libre) { // bon sur tout le ticket : réparti selon le prix de chaque article
    const s = somme(l); let reste = libre; l.forEach((a, i) => { const x = i === l.length - 1 ? cent(reste) : Math.min(cent(libre * net2(a) / s), cent(net2(a) - .01)); if (x > 0) { a.remises.push(x); reste -= x; } }); t.libres = [];
  }
  for (const a of l) { a.montant = net2(a); a.remise = a.corrige ? 0 : cent(a.remises.reduce((x, y) => x + y, 0)); a.prix = cent(a.montant / a.quantite); } return { ...t, somme: somme(l) };
}
// Photo suivante d'un long ticket : les lignes déjà lues en bas de la précédente ne sont pas ajoutées deux fois.
export function reunir(a, b) {
  const debut = x => simple(x.brut).slice(0, 5); let k = Math.min(a.articles.length, b.articles.length);
  for (; k; k--) { const fin = a.articles.slice(-k), memes = fin.filter((x, i) => x.montant === b.articles[i].montant).length; if (fin.every((x, i) => debut(x) === debut(b.articles[i])) && memes >= k / 2) break; }
  const total = b.total ?? a.total, articles = [...a.articles, ...b.articles.slice(k)], ecart = () => Math.abs(total - somme(articles));
  for (let i = 0; i < k; i++) { // ligne lue deux fois : on garde les réductions les plus complètes, puis le prix qui va avec le total
    const x = articles[a.articles.length - k + i], y = b.articles[i]; if (x.corrige) continue; if (y.remises.length > x.remises.length) x.remises = y.remises;
    if (total != null && x.plein !== y.plein) { const avant = x.plein, loin = ecart(); x.plein = y.plein; if (ecart() >= loin) x.plein = avant; }
  }
  return conclure({ magasin: a.magasin || b.magasin, jour: a.jour ?? b.jour, total, articles, libres: [...(a.libres ?? []), ...(b.libres ?? [])] });
}
// ---------- Premier tri ----------
// Endroit probable d'après le nom. null : aucun mot connu, à l'appelant de choisir.
const CONGELE = /\b(surgel\w*|surg|sorbets?|frites|potatoes|poisson pane|congel\w*|esquimaux?|glacons?|batonnets? glaces?|cones? glaces?|cornets? glaces?)\b|^(cremes? )?(glaces?|glacee)\b/;
const OBJET = /\b(sacs?|cabas|lessive|liquide vaisselle|eponges?|papier|essuie|sopalin|mouchoirs?|shampo\w*|savon|gel douche|dentifrice|brosses?|deo\w*|couches?|lingettes?|javel|nettoyant|adoucissant|detachant|piles?|ampoules?|croquettes?|patee|litiere|coton|rasoirs?|tablettes? lave|alu\w*|film|patchs?|pansements?|serviettes?|tampons?|bougies?|creme (solaire|mains|visage|hydratante|corps)|charbon|allumettes?)\b/;
const FRAICHEUR = /\b(frais|fraiches?|fraiche|traiteur|refrigere\w*)\b/;
const FRAIS = /\b(yaourts?|yoghourts?|skyr|kefir|creme|beurre|margarine|fromages?|mozzarella|emmental|gruyere|comte|camembert|feta|chevre|parmesan|raclette|jambon|lardons?|saucisses?|merguez|chipolatas?|saucisson|knacks?|bacon|poulet|dinde|boeuf|porc|veau|agneau|steaks?|viande|escalopes?|poissons?|saumon|cabillaud|crevettes?|surimi|oeufs?|lait|dessert|houmous|tarama|pate (feuilletee|brisee|sablee|a pizza|de campagne)|pizzas?|quiches?|sandwichs?|salades?|laitue|roquette|carottes?|courgettes?|aubergines?|poivrons?|concombres?|champignons?|brocolis?|chou\w*|epinards?|poireaux?|radis|celeri|fenouil|haricots verts|endives?|fraises?|framboises?|myrtilles?|cerises?|raisins?|persil|coriandre|basilic|tofu)\b/;
const PLACARD = /\b(pates|spaghettis?|coquillettes?|penne|macaronis?|tagliatelles?|nouilles?|riz|semoule|quinoa|boulgour|farine|sucre|sel|poivre|huile|vinaigre|moutarde|ketchup|mayonnaise|cafe|the|tisane|infusion|cacao|chocolats?|bonbons?|biscuits?|biscottes?|gateaux?|sables?|madeleines?|cookies?|cereales?|muesli|avoine|confiture|miel|pate a tartiner|nutella|conserves?|thon|sardines?|maquereaux?|mais|haricots|lentilles|pois|olives|cornichons|tomates? pelees?|concentre|sauce|soupe|chips|cacahuetes?|noix|amandes?|noisettes?|eau|soda|cola|coca|limonade|jus|bieres?|vin|sirop|compotes?|pain|baguette|brioche|levure|epices?|bouillon|pommes? de terre|patates?|oignons?|echalotes?|ail|bananes?|avocats?|ananas|mangues?|citrons?|oranges?|clementines?|courges?|potiron|lait (de coco|concentre|en poudre)|uht|creme de marrons?|beurre de cacahuetes?)\b/;
export function devinerLieu(nom) {
  const s = simple(nom), debut = PLACARD.exec(s)?.index === 0;
  if (CONGELE.test(s)) return 'congelateur'; if (OBJET.test(s)) return 'aucun'; if (FRAICHEUR.test(s)) return 'frigo';
  if (debut || /\b(uht|en poudre|lait de coco|lait concentre)\b/.test(s)) return 'placard'; // « Biscuits au beurre », « Lait demi-écrémé UHT »
  return FRAIS.test(s) ? 'frigo' : PLACARD.test(s) ? 'placard' : null;
}
export const lieuProbable = nom => devinerLieu(nom) ?? 'frigo';

// ---------- Emballage ----------
const VIDES = new Set('avec sans pour dans les des une aux par sur plus qui que est son ses vos votre notre nos and the with ingredients ingredient conservation conserver consommer preference avant date voir poids net nette energie kcal valeurs nutritionnelles moyennes dont acides gras satures glucides sucres proteines sel fibres produit fabrique france origine union europeenne tri emballage recycler jeter service consommateurs www com info conseil nouveau nouvelle recette format familial offre pack lot nutri score'.split(' '));
// mots : [{ texte, haut, sur }] lus sur la photo. Les plus grands écrits sont le nom et la marque.
export function motsForts(mots) {
  const r = new Map();
  for (const m of mots) for (const t of simple(m.texte).split(' ')) { if (m.sur < 55 || !/^[a-z]{3,}$/.test(t) || VIDES.has(t) || !/[aeiouy]/.test(t)) continue; const p = m.haut * m.sur / 100; if (p > (r.get(t) ?? 0)) r.set(t, p); }
  for (const [a, p] of [...r]) for (const b of r.keys()) if (a !== b && b.length > a.length && (b.includes(a) || (a.length > 4 && b.endsWith(a.slice(-5))))) { r.set(b, Math.max(p, r.get(b))); r.delete(a); break; } // « uaker » est un morceau de « quaker »
  const l = [...r].sort((a, b) => b[1] - a[1]).slice(0, 9), max = l[0]?.[1] ?? 1; return l.map(([mot, p]) => ({ mot, poids: p / max })).filter(x => x.poids > .16);
}
const racine = m => m.replace(/(es|s|x|e)$/, '');
export function noter(produit, forts) { // part des grands mots retrouvés, moins les mots du nom qui ne sont pas sur la photo
  const n = simple(`${produit.nom} ${produit.marque ?? ''}`).split(' ').filter(m => m.length > 2 && !VIDES.has(m)).map(racine); if (!n.length) return 0;
  const vu = m => n.some(x => x === racine(m) || (m.length > 5 && x.startsWith(racine(m).slice(0, 5)))), lus = new Set(forts.map(f => racine(f.mot)));
  if (!forts.some(f => f.mot.length > 3 && vu(f.mot))) return 0; return forts.reduce((t, f) => t + (vu(f.mot) ? f.poids : 0), 0) / forts.reduce((t, f) => t + f.poids, 0) - .25 * n.filter(x => ![...lus].some(l => l === x || (l.length > 4 && x.startsWith(l.slice(0, 5))))).length / n.length;
}
export function formatLu(mots, texte) { // le plus grand écrit, hors « pour 100 g »
  const c = []; mots.forEach((m, i) => { for (const t of [m.texte, `${m.texte} ${mots[i + 1]?.texte ?? ''}`]) { const x = mesure(t); if (x && x.valeur >= .02 && x.valeur !== .1 && m.sur > 50) c.push([m.haut, x.propre]); } });
  return c.sort((a, b) => b[0] - a[0])[0]?.[1] ?? mesure(texte.match(/(?:poids net|net|℮)\D{0,12}(\d[\d\s,.]*\s?(?:kg|g|cl|ml|l)\b)/i)?.[1] ?? '')?.propre ?? '';
}
// { nom, format, date, autres } d'après la photo. connus = produits de la famille, reconnus même sans connexion.
export async function comprendreEmballage({ mots, texte }, connus = []) {
  const forts = motsForts(mots), format = formatLu(mots, texte), date = lireDate(texte); if (!forts.length) return { nom: '', format, date, autres: [], sur: false };
  let trouves = [], panne = false; try { trouves = await chercherMots(forts.slice(0, 6).map(f => f.mot)); } catch { panne = true; }
  const pese = simple(format), l = [...connus.map(p => ({ ...p, connu: true, bonus: .1 })), ...trouves.map((p, i) => ({ ...p, bonus: -i * .001 }))].map(p => ({ nom: p.nom, format: p.connu ? p.format : '', note: noter(p, forts) + p.bonus - (simple(p.nom) === simple(p.marque ?? '') ? .3 : 0) + (pese && simple(p.format) === pese ? .12 : 0) })).filter(p => p.note > .3).sort((a, b) => b.note - a.note);
  const vus = new Set(), bons = l.filter(p => { const k = simple(p.nom); return !vus.has(k) && vus.add(k); }), lu = forts.filter(f => f.poids > .5).slice(0, 3).map(f => f.mot).join(' ');
  const un = bons[0]; return { nom: un?.nom ?? lu[0].toUpperCase() + lu.slice(1), format: format || un?.format || '' /* celui d'un inconnu peut être un autre paquet */, date, autres: bons.slice(1, 4), sur: !!un, panne };
}
