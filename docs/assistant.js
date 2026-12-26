// Assistant : répond à des phrases simples avec les données de la famille. Aucune IA, rien ne sort du téléphone.
// repondre(phrase, D, recettes) renvoie { texte, lignes: [[gauche, droite]], liens: [[texte, écran]], boutons: [{ texte, faire, ...}], ajouter, oter }.
import { simple, mots, parDate, joursRestants, etatDate, dateCourte, jourLocal, euros, prixUnite, mois, nomMois, recettesPossibles, meilleurMagasin, convient, deuxChiffres } from './outils.js';
const LIEUX = [['frigo', /frigo|refrigerateur/, 'dans le frigo'], ['congelateur', /congel/, 'au congélateur'], ['placard', /placard|epicerie/, 'dans le placard']];
const NOMBRES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12 };
const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const VIDES = new Set(('a ai aije ait as au aux avec avoir avons avez bien bonjour ca ce cet cette ces chez combien comment coute coutent cher chere chers moins dans de des du d dit dois donne en encore est et eu faire fait faut il ils elle elles j je l la le les leur lui ma maison me mes mon moi n ne nous nos notre on ont ou par pas peu peut peux plus plait pour prix quand que quel quelle quelles quels qu quoi qui s sa se si son sont stock sur t ta te tes toi ton tu un une va veux vous y reste restent rester produit produits date dates perime periment perimer perimes peremption expire expirent limite magasin magasins acheter achete trouver trouve recette recettes cuisiner manger mange preparer idee idees plat repas soir midi matin demain aujourd hui aujourdhui hier semaine mois annee jour jours bientot vite premier frigo refrigerateur congelateur placard liste course courses combien depense depenses depenser depensons budget paye payer total montre voir savoir dis cherche svp stp merci restant quantite meilleur meilleure mieux dernier derniere passe chose choses avant apres deja tout tous toute toutes tres sais peuvent doit faudrait besoin lequel laquelle est ce').split(' '));
const maj = s => s[0].toUpperCase() + s.slice(1), nb = n => Number(n).toLocaleString('fr-FR'), pluriel = (n, un, des) => `${nb(n)} ${n > 1 ? des : un}`;
const tete = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l.at(-1);
const termes = s => mots(simple(s).split(' ').filter(m => !VIDES.has(m) && !/^\d+$/.test(m)).join(' ')).trim().split(' ').filter(m => m.length > 1 && !VIDES.has(m));
// Produits dont le nom contient tous les mots demandés, sinon ceux qui en contiennent le plus.
function trouver(liste, t, exact) {
  if (!t.length) return []; const n = l => { const m = mots(l.nom).trim().split(' '); return t.filter(x => m.some(y => y === x || (x.length > 3 && y.startsWith(x)))).length; };
  const c = liste.map(l => [l, n(l)]), max = Math.max(0, ...c.map(x => x[1])); return max && (!exact || max === t.length) ? c.filter(x => x[1] === max).map(x => x[0]) : [];
}
// « du lait, 2 beurres et des œufs » devient [{ nom: 'Lait', q: 1 }, { nom: 'Beurre', q: 2 }, …], avec le nom déjà connu de la famille s'il existe.
export function decouper(texte, produits = []) {
  return texte.replace(/[?!.;]+\s*$/, '').split(/\s*(?:,|;|\n|\s(?:et|puis|ainsi que)\s(?:aussi\s)?)\s*/i).map(x => {
    let s = x.trim(), q = 1; const art = /^(?:du|de la|de l['’]\s?|des|de|d['’]\s?|les?|la|l['’]\s?|mon|ma|mes|aussi|encore|un peu de|quelques)(?=\s|$|(?<=['’]))\s*/i;
    s = s.replace(art, '').replace(art, ''); const m = s.match(/^(\d{1,3}|[a-zé]+)\s*(?:x\s+)?(?=\S)/i), v = m && (/^\d/.test(m[1]) ? (/^\d+\s*(?:kg|g|cl|ml|l|%)\b/i.test(s) ? null : +m[1]) : NOMBRES[m[1].toLowerCase()]);
    if (v && s.slice(m[0].length).trim()) { q = v; s = s.slice(m[0].length); } s = s.replace(/^(?:(?:paquets?|boîtes?|boites?|bouteilles?|pots?|briques?|packs?|sachets?|barquettes?)\s+(?:de\s+|d['’]\s?))/i, '').replace(art, '').trim();
    if (simple(s).length < 2) return null; const p = produits.filter(p => mots(p.nom) === mots(s)); return { nom: (p[0]?.nom ?? maj(s)).slice(0, 80), format: p.length === 1 ? p[0].format ?? '' : '', q };
  }).filter(Boolean);
}
const AIDE = ['Qu\'est-ce qui périme bientôt ?', 'Que manger ce soir ?', 'Il reste du lait ?', 'Ajoute du pain et 2 beurres à la liste', 'Combien on a dépensé ce mois-ci ?', 'Où faire mes courses ?'];
export const EXEMPLES = AIDE;
const COMMENT = [[/scan|code barre/, 'Dans **Frigo**, appuie sur **Scanner** et vise le code-barres. Tu choisis ensuite de scanner la date ou de compléter la fiche.', ['Ouvrir le frigo', 'frigo']], [/ticket/, 'Prends ton ticket en photo : les articles, les prix et la dépense s\'ajoutent en une fois, après vérification.', ['Lire un ticket', 'ticket']],
  [/famille|invit|code|rejoin/, 'Dans **Ma famille**, crée un code et donne-le à la personne. Un code sert pour une seule personne.', ['Ma famille', 'famille']], [/photo/, 'Dans **Ajouter un produit**, appuie sur **Photo du produit**. Montre le code-barres ou le devant de l\'emballage.', ['Ajouter un produit', 'ajout']], [/(ajout|mettre|ranger).*(produit|frigo)/, 'Scanne le produit, prends-le en photo ou écris son nom.', ['Ajouter un produit', 'ajout']], [/sauvegard|copie|export/, 'Dans **Ma famille**, appuie sur **Télécharger une copie de nos données**.', ['Ma famille', 'famille']]];

export function repondre(phrase, D, recettes, auj = jourLocal()) {
  const s = simple(phrase), t = termes(phrase), stock = [...D.stock].sort(parDate), noms = D.produits, question = /^(qu|que|quoi|quel|quels|quelle|quelles|combien|ou|est|y a|il y a|on a|ai je|comment|c est|quand)\b/.test(s) || /\?\s*$/.test(phrase);
  const ligneStock = x => [`${nb(x.quantite)} × ${x.nom}${x.format ? ` (${x.format})` : ''}`, etatDate(x.peremption, auj).texte], lieu = LIEUX.find(l => l[1].test(s));
  if (!s) return { texte: 'Écris ta question, par exemple :', exemples: AIDE };
  if (/^(bonjour|salut|coucou|hello|bonsoir|hey)( \w+)?$/.test(s)) return { texte: 'Bonjour ! Je peux regarder ton frigo, tes dates, tes dépenses, tes prix et tes recettes. Essaie par exemple :', exemples: AIDE };
  if (/^(ok |super |parfait |bien |non )?(merci|thanks)\b/.test(s) || /^(ok|super|parfait|top|cool|genial)$/.test(s)) return { texte: 'Avec plaisir !' };
  if (/\b(aide|help|que (sais|peux) tu|tu (sais|peux) faire quoi|a quoi tu sers)\b/.test(s)) return { texte: 'Voici ce que tu peux me demander :', exemples: AIDE };
  if (/^comment\b|\bcomment (on|je|faire|ca)\b/.test(s)) { const c = COMMENT.find(([r]) => r.test(s)); if (c) return { texte: c[1], liens: [c[2]] }; }

  // Retirer de la liste
  let m = phrase.match(/^\s*(?:peux[- ]tu\s+|tu peux\s+)?(?:enl[eè]ve[rsz]?|retire[rsz]?|supprime[rsz]?|efface[rsz]?|raye[rsz]?|[oô]te[rsz]?)\s+(.+?)(?:\s+(?:de|dans|sur)\s+(?:la|ma|notre)\s+liste.*)?$/i);
  if (m && !lieu) { const d = decouper(m[1]), l = [...new Set(d.flatMap(x => trouver(D.liste, termes(x.nom), true)))]; return l.length ? { texte: `J'ai retiré ${tete(l.map(x => x.nom))} de la liste.`, oter: l.map(x => x.id), liens: [['Voir la liste', 'liste']] } : { texte: `Je ne trouve pas ${tete(d.map(x => `« ${x.nom} »`)) || 'ce produit'} dans ta liste.`, liens: [['Voir la liste', 'liste']] }; }
  // Ce qui a été consommé
  m = phrase.match(/(?:j['’]ai|on a|nous avons|a)\s+(mang[ée]s?|bus?|finis?|termin[ée]s?|utilis[ée]s?|jet[ée]s?|consomm[ée]s?|pris)\s+(?!quoi)(.+)$/i); const plus = !/liste/.test(s) && phrase.match(/^\s*(?:(?:il |on )?(?:n['’e]?\s*)?(?:y\s*)?(?:en\s*)?(?:a\s*)?)plus\s+(?:de\s+|d['’]\s?)(.+?)\s*$/i);
  if ((m && !/^combien|^qu/.test(s)) || (plus && !/\?\s*$/.test(phrase))) {
    const tout = !!plus || /^(fini|termin)/i.test(m[1]), d = decouper((m ? m[2] : plus[1]).replace(/\s+(?:hier|aujourd['’]hui|ce (?:midi|soir|matin))\b.*$/i, ''), noms), b = [], non = [];
    for (const x of d) { const l = trouver(stock, termes(x.nom), true); if (!l.length) { non.push(x.nom); continue; } const y = l[0], q = tout ? y.quantite : Math.min(x.q, y.quantite); b.push({ texte: `Enlever ${nb(q)} × ${y.nom}${y.peremption ? ` (${dateCourte(y.peremption)})` : ''}`, faire: 'stock', id: y.id, q, nom: y.nom }); if (tout || q >= y.quantite) b.push({ texte: `Mettre ${y.nom} en liste`, faire: 'liste', nom: y.nom, format: y.format, q: 1 }); }
    return { texte: [b.length && 'D\'accord. Appuie pour confirmer :', non.length && `Je ne trouve pas ${tete(non.map(x => `« ${x} »`))} dans ton stock.`].filter(Boolean).join(' '), boutons: [...b, ...non.map(x => ({ texte: `Mettre ${x} en liste`, faire: 'liste', nom: x, format: '', q: 1 }))] };
  }
  // Ce qui vient d'être acheté : la fiche, pour mettre la date
  m = phrase.match(/^\s*(?:(?:j['’]ai|on a|nous avons)\s+(?:achet[ée]s?|ramen[ée]s?|rapport[ée]s?)|(?:r?ajoute[rsz]?|mets|mettre|range[rsz]?)(?=.*(?:frigo|cong[ée]l|placard|stock)))\s+(.+)$/i);
  if (m && !question) { const d = decouper(m[1].replace(/\s+(?:au|dans|sur)\s+(?:le|la|l['’]|mon|ma|notre)?\s*(?:frigo|r[ée]frig|cong[ée]l|placard|stock).*$/i, '').replace(/\s+(?:hier|aujourd['’]hui|ce (?:midi|soir|matin)|chez)\b.*$/i, ''), noms).slice(0, 6); if (d.length) return { texte: 'Très bien. Ouvre la fiche pour mettre la date et le prix :', boutons: d.map(x => ({ texte: `Ranger ${x.nom}`, faire: 'fiche', nom: x.nom, format: x.format, q: x.q, lieu: lieu?.[0] })), liens: d.length > 2 ? [['Lire plutôt le ticket', 'ticket']] : [] }; }
  // Ajouter à la liste
  m = phrase.match(/^\s*(?:peux[- ]tu\s+|tu peux\s+)?(?:r?ajoute[rsz]?(?:[- ]moi)?|mets(?:[- ]moi)?|mettre|note[rsz]?|(?:il\s+)?(?:me\s+|nous\s+|m['’])?(?:faut|faudrait|manque)(?:\s+acheter)?|(?:j['’]ai|on a)\s+besoin\s+(?:de|d['’])|(?:je|on)\s+(?:dois|doit|veux|veut)\s+acheter|pense[rz]?\s+[àa]\s+(?:acheter|prendre)|ach[eè]te[rz]?)\s+(.+?)(?:\s+(?:[àa]|sur|dans|en)\s+(?:(?:la|ma|notre)\s+)?liste.*)?\s*$/i) ?? phrase.match(/^\s*(.+?)\s+(?:[àa]|sur|dans)\s+(?:la|ma|notre)\s+liste\s*[.!]*$/i);
  if (m && !/^(qu|que|quoi|quel|combien|est|y a|il y a)\b/.test(s)) { const d = decouper(m[1], noms).slice(0, 20); if (d.length) return { texte: `C'est dans ta liste : ${tete(d.map(x => (x.q > 1 ? nb(x.q) + ' × ' : '') + x.nom))}.`, ajouter: d, liens: [['Voir la liste', 'liste']] }; }

  // Dépenses
  if (/\b(depens\w*|budget|paye\w*)\b/.test(s) || (/\bcoute/.test(s) && /\b(mois|semaine)\b/.test(s))) {
    const cours = mois(auj), im = MOIS.findIndex(x => new RegExp(`\\b${x}\\b`).test(s)); let ok = x => x.jour.startsWith(cours), quand = 'ce mois-ci';
    if (/\baujourd ?hui\b/.test(s)) { ok = x => x.jour === auj; quand = 'aujourd\'hui'; } else if (/\bhier\b/.test(s)) { ok = x => joursRestants(x.jour, auj) === -1; quand = 'hier'; }
    else if (/\bsemaine\b/.test(s)) { ok = x => { const r = joursRestants(x.jour, auj); return r <= 0 && r > -7; }; quand = 'ces 7 derniers jours'; } else if (/\bmois (dernier|passe|precedent)\b/.test(s)) { const p = mois(auj, -1); ok = x => x.jour.startsWith(p); quand = 'en ' + nomMois(p); }
    else if (im >= 0) { const a = +auj.slice(0, 4) - (im + 1 > +auj.slice(5, 7) ? 1 : 0), p = `${a}-${deuxChiffres(im + 1)}`; ok = x => x.jour.startsWith(p); quand = 'en ' + nomMois(p); } else if (/\bannee\b/.test(s)) { ok = x => x.jour.startsWith(auj.slice(0, 4)); quand = 'cette année'; }
    const mag = [...new Set(D.depenses.map(x => x.magasin).filter(Boolean))].find(x => ` ${s} `.includes(` ${simple(x)} `)), reste = t.filter(x => !MOIS.includes(x) && !(mag && mots(mag).includes(` ${x} `)));
    let l = D.depenses.filter(x => ok(x) && (!mag || x.magasin === mag)); const chez = mag ? ` chez ${mag}` : ''; let quoi = '';
    if (reste.length) { const p = trouver(l.map(x => ({ ...x, nom: x.libelle })), reste, true); if (p.length) { l = p; quoi = ` pour « ${reste.join(' ')} »`; } else if (trouver(noms, reste, true).length) return { texte: `Aucune dépense pour « ${reste.join(' ')} »${chez} ${quand}.`, liens: [['Voir les dépenses', 'depenses']] }; }
    const tot = l.reduce((a, x) => a + Math.round(x.montant * 100), 0) / 100, par = new Map(); for (const x of l) par.set(x.magasin || 'Sans magasin', (par.get(x.magasin || 'Sans magasin') ?? 0) + Math.round(x.montant * 100));
    return { texte: l.length ? `Vous avez dépensé ${euros(tot)}${quoi}${chez} ${quand}.` : `Aucune dépense notée${chez} ${quand}.`, lignes: !mag && par.size > 1 ? [...par].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, c]) => [n, euros(c / 100)]) : [], liens: [['Voir les dépenses', 'depenses']] };
  }
  // Dates de péremption
  if (/\b(perim\w*|peremption|expir\w*|dlc|urgen\w*|jeter)\b|\bmanger (vite|en premier|rapidement|d abord)\b/.test(s)) {
    const p = trouver(stock, t, true); if (p.length) return { texte: p.length > 1 ? 'Voici leurs dates :' : `${p[0].nom} : ${p[0].peremption ? etatDate(p[0].peremption, auj).texte.toLowerCase() : 'aucune date notée'}.`, lignes: p.length > 1 ? p.slice(0, 8).map(ligneStock) : [] };
    if (t.length && trouver(noms, t, true).length) return { texte: 'Tu n\'en as plus dans ton stock.' };
    const d = stock.filter(x => x.peremption && (!lieu || x.emplacement === lieu[0])), j = x => joursRestants(x.peremption, auj), passe = /\bperimes?\b/.test(s) && !/\bperime (bientot|demain|cette|quand|aujourd)|qui perime\b/.test(s) || /\bjeter\b/.test(s);
    const [l, titre, rien] = passe ? [d.filter(x => j(x) < 0), 'Ces produits ont dépassé leur date :', 'Rien n\'est périmé.'] : /\bdemain\b/.test(s) ? [d.filter(x => j(x) <= 1), 'À manger d\'ici demain :', 'Rien ne périme d\'ici demain.'] : /\baujourd ?hui\b/.test(s) ? [d.filter(x => j(x) <= 0), 'À manger aujourd\'hui ou déjà dépassé :', 'Rien ne périme aujourd\'hui.'] : [d.filter(x => j(x) <= 7), 'À surveiller dans les 7 jours :', 'Rien ne périme dans les 7 prochains jours.'];
    if (l.length) return { texte: titre, lignes: l.slice(0, 10).map(ligneStock), liens: [passe ? ['Voir le stock', 'frigo'] : ['Idées de recettes', 'recettes']] };
    const pro = d.find(x => j(x) >= 0); return { texte: rien + (pro && !passe ? ` Le prochain est ${pro.nom}, le ${dateCourte(pro.peremption)}.` : '') };
  }
  // Prix
  if (/\b(prix|cher|chere|coute\w*|combien (vaut|valent))\b|\bou (acheter|trouver|faire|aller)\b|\bquel magasin\b/.test(s)) {
    const p = trouver(noms, t, true).filter(p => D.derniers.get(p.id)?.length); if (p.length) return { texte: p.length > 1 ? 'Voici les prix que vous avez notés :' : `${p[0].nom} : ${euros(D.derniers.get(p[0].id)[0].prix)} chez ${D.magasin.get(D.derniers.get(p[0].id)[0].magasin)}, le moins cher que vous avez noté.`, lignes: p.slice(0, 3).flatMap(x => D.derniers.get(x.id).slice(0, 4).map(y => [`${p.length > 1 ? x.nom + ', ' : ''}${D.magasin.get(y.magasin)}`, `${euros(y.prix)}${prixUnite(y.prix, x.format) ? ', ' + prixUnite(y.prix, x.format) : ''}`])), liens: [['Comparer les prix', 'produits']] };
    if (t.length) return { texte: `Vous n'avez pas encore noté de prix pour « ${t.join(' ')} ».`, boutons: [{ texte: 'Chercher dans les enseignes', faire: 'catalogue', nom: t.join(' ') }] };
    const g = meilleurMagasin(D.liste.filter(l => !l.coche), D.derniers)[0]; return g ? { texte: `${g.complet ? 'Pour ta liste, le moins cher est' : 'Le magasin où tu connais le plus de prix est'} ${D.magasin.get(g.magasin)} : ${euros(g.total)} pour ${pluriel(g.connus, 'produit', 'produits')} de ta liste.`, liens: [['Voir la liste', 'liste']] } : { texte: D.liste.length ? 'Je ne connais aucun prix pour les produits de ta liste. Note-les ou lis un ticket de caisse, et je pourrai comparer.' : 'Ta liste est vide. Ajoute des produits et je comparerai les magasins.', liens: [['Lire un ticket', 'ticket']] };
  }
  // Liste de course
  if (/\bliste\b/.test(s) || /\b(acheter|courses)\b/.test(s)) { const l = D.liste.filter(x => !x.coche), p = trouver(l, t, true); if (t.length && noms.length) return { texte: p.length ? `Oui, ${tete(p.map(x => x.nom))} ${p.length > 1 ? 'sont' : 'est'} dans la liste.` : `Non, « ${t.join(' ')} » n'est pas dans la liste.`, boutons: p.length ? [] : decouper(t.join(' '), noms).map(x => ({ texte: `Ajouter ${x.nom}`, faire: 'liste', ...x })) }; return { texte: l.length ? `Il reste ${pluriel(l.length, 'produit', 'produits')} à acheter :` : 'Ta liste est vide.', lignes: l.slice(0, 15).map(x => [x.nom, `× ${nb(x.quantite)}`]), liens: [['Voir la liste', 'liste']] }; }
  // Recettes
  const possibles = () => recettesPossibles(recettes, D.stock, auj), dite = t.length && trouver(recettes, t, true)[0], cuisine = /\b(recettes?|cuisin\w*|mange\w*|repas|diner|dejeuner|gouter|prepar\w*|plats?|dessert)\b|\bfaire (avec|a manger)\b|\bon mange\b/.test(s);
  if (dite && (cuisine || /\bfaire\b/.test(s) || t.length === mots(dite.nom).trim().split(' ').length) && !trouver(stock, t, true).length) { const x = recettesPossibles([dite], D.stock, auj)[0]; return { texte: `${dite.nom} : ${dite.t} minutes. ${x ? x.manque.length ? `Il manque ${tete(x.manque.map(i => i.nom.toLowerCase()))}.` : 'Tu as tout ce qu\'il faut.' : 'Il te manque plusieurs ingrédients.'}`, liens: [['Voir la recette', 'recette-' + dite.id]] }; }
  if (cuisine) {
    const avec = t.length ? recettes.filter(r => r.ing.some(i => convient(t.join(' '), i) || t.some(x => convient(x, i)))) : [], l = possibles().filter(r => !t.length || avec.some(a => a.id === r.id)).slice(0, 4);
    if (l.length) return { texte: t.length ? `Avec « ${t.join(' ')} », tu peux faire :` : 'Avec ce qui te reste, tu peux faire :', lignes: l.map(r => [r.nom, r.manque.length ? `manque ${tete(r.manque.map(i => i.nom.toLowerCase()))}` : 'tu as tout']), liens: l.slice(0, 2).map(r => [r.nom, 'recette-' + r.id]) };
    if (avec.length) return { texte: `Il te manque plusieurs ingrédients, mais voici des idées avec « ${t.join(' ')} » :`, liens: avec.slice(0, 3).map(r => [r.nom, 'recette-' + r.id]) };
    return { texte: t.length ? `Je n'ai pas de recette avec « ${t.join(' ')} ».` : 'Je ne trouve pas de recette avec ce qui te reste. Ajoute des produits au frigo ou au placard.', liens: [['Voir les recettes', 'recettes']] };
  }
  // Stock
  const p = trouver(lieu ? stock.filter(x => x.emplacement === lieu[0]) : stock, t, true);
  if (p.length) { const q = p.reduce((a, x) => a + x.quantite, 0); return { texte: p.length === 1 ? `Oui, il te reste ${nb(q)} × ${p[0].nom} ${LIEUX.find(l => l[0] === p[0].emplacement)[2]}.${p[0].peremption ? ` Date : ${etatDate(p[0].peremption, auj).texte.toLowerCase()}.` : ''}` : `Oui, il t'en reste ${nb(q)} en tout :`, lignes: p.length > 1 ? p.slice(0, 10).map(ligneStock) : [] }; }
  if (!t.length && (lieu || /\b(reste\w*|stock|maison)\b|\bqu.*(a|avons|ai)\b.*\b(on|je|nous)\b/.test(s))) { const l = stock.filter(x => !lieu || x.emplacement === lieu[0]); return { texte: l.length ? `Il y a ${pluriel(l.length, 'produit', 'produits')} ${lieu?.[2] ?? 'à la maison'} :` : `Il n'y a rien ${lieu?.[2] ?? 'dans ton stock'}.`, lignes: l.slice(0, 12).map(ligneStock), liens: l.length > 12 ? [['Tout voir', 'frigo']] : [] }; }
  if (t.length && t.length <= 4 && (/\b(reste\w*|encore|combien|on a|il y a|y a t il|ai je|as tu|avons)\b/.test(s) || trouver(noms, t, true).length)) { const x = decouper(t.join(' '), noms); return { texte: `Je ne vois pas de « ${t.join(' ')} » ${lieu?.[2] ?? 'dans ton stock'}.`, boutons: x.map(x => ({ texte: `Mettre ${x.nom} en liste`, faire: 'liste', ...x })) }; }
  return { texte: 'Je n\'ai pas compris. Je connais seulement ton frigo, tes dates, tes prix, tes dépenses, ta liste et tes recettes. Essaie par exemple :', exemples: AIDE };
}
