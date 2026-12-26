import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import RECETTES from './recettes.js';
import { DESSINS, ICONES } from './dessins.js';
import * as O from './outils.js';
import { chercherCatalogue, chercherProduit, prixReleves, ENSEIGNES, PARIS } from './catalogue.js';
import { repondre, EXEMPLES } from './assistant.js';
import { scanner, lirePhotoTicket, lirePhotoProduit } from './scan.js';
import { lireTicket, reunir, nomTicket, devinerLieu, comprendreEmballage } from './lecture.js';

// ---------- Affichage sûr : tout texte inséré dans h`` est échappé ----------
class Brut { constructor(s) { this.s = s; } toString() { return this.s; } }
const brut = s => new Brut(s);
const ech = v => v instanceof Brut ? v.s : Array.isArray(v) ? v.map(ech).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const h = (s, ...v) => brut(s.reduce((a, x, i) => a + ech(v[i - 1]) + x));
const $ = s => document.querySelector(s);
const app = $('#app');

const db = SUPABASE_URL ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
const TABLES = ['profils', 'foyers', 'membres', 'invitations', 'magasins', 'produits', 'stock', 'prix', 'liste', 'depenses'];
let session = null, D = null, canal = null, nouveauMdp = false, panne = false;
const etat = { compte: 0, lieu: 'frigo', produit: null, cherche: '', mois: 0, cat: { q: '', enseigne: '', res: null, prix: null, montre: 20 }, zone: { ...PARIS, km: 20, moi: false }, tri: 'prix', ticket: null, chat: [], liste: null, nommer: null, ranger: {}, trouve: null };
try { etat.liste = localStorage.getItem('liste'); } catch { /* stockage bloqué */ }
const LIEUX = [['frigo', 'Frigo'], ['congelateur', 'Congélateur'], ['placard', 'Placard']];

// ---------- Messages ----------
let minuteur;
function info(texte, bouton, action) {
  clearTimeout(minuteur); const z = $('#info'); z.replaceChildren(); if (!texte) return;
  const d = document.createElement('div'), t = document.createElement('span'); t.textContent = texte; d.append(t);
  if (bouton) { const b = document.createElement('button'); b.textContent = bouton; b.onclick = () => { info(); action(); }; d.append(b); }
  z.append(d); minuteur = setTimeout(() => info(), bouton ? 8000 : 4500);
}
const MESSAGES = [
  [/already registered|already_exists/i, 'Cette adresse a déjà un compte. Connecte-toi.'], [/invalid login|invalid_credentials/i, 'Adresse mail ou mot de passe incorrect.'],
  [/not confirmed/i, 'Confirme d\'abord ton adresse avec le lien reçu par mail.'], [/password/i, 'Ce mot de passe est trop simple. Choisis-en un plus long.'],
  [/rate limit|too many/i, 'Trop d\'essais. Attends quelques minutes.'], [/deja_en_famille/, 'Tu fais déjà partie d\'une famille.'], [/interdit/, 'Seul le responsable peut faire ça.'],
  [/fetch|network|load failed/i, 'Pas de connexion. Rien n\'a été enregistré.'], [/invalid.*email|email.*invalid/i, 'Cette adresse mail n\'est pas valide.']];
const expliquer = e => (MESSAGES.find(([r]) => r.test(`${e?.code ?? ''} ${e?.message ?? e}`)) ?? [0, 'Ça n\'a pas marché. Réessaie dans un instant.'])[1];
async function appel(p) { const { data, error } = await p; if (error) throw error; return data; }
const rpc = (f, a) => appel(db.rpc(f, a));
// Listes de course : la principale n'a pas d'id. D.listes vaut null tant que supabase/listes.sql n'a pas été exécuté.
const PRINCIPALE = 'Courses';
// Premier tri : l'endroit choisi la dernière fois sur ce téléphone, sinon celui du même produit chez vous, sinon d'après le nom.
const lieux = () => { try { return JSON.parse(localStorage.getItem('lieux') ?? '{}'); } catch { return {}; } };
const retenirLieu = (nom, lieu) => { const k = O.simple(nom); try { localStorage.setItem('lieux', JSON.stringify(Object.fromEntries([...Object.entries(lieux()).filter(([x]) => x !== k), [k, lieu]].slice(-800)))); } catch { /* stockage plein ou bloqué */ } };
const trier = nom => { const k = O.simple(nom); return lieux()[k] ?? D.stock.find(s => O.simple(s.nom) === k)?.emplacement ?? devinerLieu(nom); };
const AILLEURS = ['aucun', 'Pas dans le stock'];
// Fiche d'un produit : l'endroit suit le nom, sauf si la personne l'a choisi.
function trierFiche(f) { const e = f.emplacement, l = f.nom.value.trim() && trier(f.nom.value); if (!e.dataset.choisi && l) e.value = l === 'aucun' ? 'placard' : l; }
const nomListe = id => D.listes?.find(l => l.id === id)?.nom ?? PRINCIPALE, dansListe = (id = etat.liste) => D.listes?.length ? `la liste ${nomListe(id)}` : 'ta liste';
const mettreEnListe = (nom, format = '', q = 1, id = etat.liste) => rpc('ajouter_liste', { p_nom: nom, p_format: format, p_quantite: q, ...(id ? { p_liste_id: id } : {}) });
const lignesDe = (d, id) => d.toutes.filter(l => (l.liste_id ?? null) === (id ?? null));
function choisirListe(id) { etat.liste = id || null; etat.nommer = null; D.liste = lignesDe(D, etat.liste); try { if (id) localStorage.setItem('liste', id); else localStorage.removeItem('liste'); } catch { /* stockage bloqué */ } }

// ---------- Données ----------
async function toutLire(t) { // par pages de 1000, la limite de Supabase
  const r = []; for (;;) { const p = await appel(db.from(t).select('*').range(r.length, r.length + 999)); r.push(...p); if (p.length < 1000) return r; }
}
let lecture = null, relire = false;
function charger() {
  if (lecture) { relire = true; return lecture; }
  return lecture = (async () => { do {
    relire = false;
    const [listes, ...r] = await Promise.all([toutLire('listes').catch(e => { if (/PGRST205|42P01/.test(e?.code)) return null; throw e; }), ...TABLES.map(toutLire)]); if (!session) return;
    const d = Object.fromEntries(TABLES.map((t, i) => [t, r[i]]));
    d.produit = new Map(d.produits.map(p => [p.id, p])); d.magasin = new Map(d.magasins.map(m => [m.id, m.nom]));
    d.stock = d.stock.map(s => ({ ...s, quantite: Number(s.quantite), nom: d.produit.get(s.produit_id)?.nom ?? '', format: d.produit.get(s.produit_id)?.format ?? '' })).sort(O.parDate);
    d.listes = listes?.sort((a, b) => a.cree_le.localeCompare(b.cree_le)) ?? null; if (etat.liste && !d.listes?.some(l => l.id === etat.liste)) etat.liste = null;
    d.toutes = d.liste.map(l => ({ ...l, quantite: Number(l.quantite), nom: d.produit.get(l.produit_id)?.nom ?? '', format: d.produit.get(l.produit_id)?.format ?? '' })).sort((a, b) => a.ajoute_le.localeCompare(b.ajoute_le)); d.liste = lignesDe(d, etat.liste);
    d.derniers = O.derniersPrix(d.prix); d.moi = d.membres.find(m => m.user_id === session.user.id); d.foyer = d.foyers[0];
    D = d; panne = false;
  } while (relire); })().finally(() => { lecture = null; });
}
async function actualiser() {
  if (!session) return;
  try { await charger(); } catch (e) { if (!D) { panne = true; dessiner(); } else info(expliquer(e)); return; }
  ecouter(); const a = document.activeElement; // ne jamais effacer ce que la personne est en train d'écrire
  if (!(app.contains(a) && a.matches('input:not([type=checkbox]),select')) && !['ajout', 'depense', 'ticket', 'assistant', 'ranger'].includes(route()[0])) dessiner();
}
function ecouter() {
  const f = D?.foyer?.id, plusieurs = !!D?.listes; if (canal?.foyer === f && canal?.plusieurs === plusieurs) return;
  if (canal) { db.removeChannel(canal.c); canal = null; } if (!f) return;
  const c = db.channel('foyer-' + f); let t;
  for (const table of ['stock', 'liste', 'prix', 'membres', 'depenses', ...(plusieurs ? ['listes'] : [])]) c.on('postgres_changes', { event: '*', schema: 'public', table }, () => { clearTimeout(t); t = setTimeout(actualiser, 300); });
  c.subscribe(); canal = { foyer: f, c, plusieurs };
}

// ---------- Morceaux d'écran ----------
const tete = (c, titre, sous, retour) => h`<header class="${c}">${retour && h`<a class="retour" href="#${retour[0]}">${brut('<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>')}${retour[1]}</a>`}<h1>${titre}</h1><p>${sous}</p></header>`;
const bas = ici => h`<nav class="bas" aria-label="Onglets">${[['home', 'Accueil', ''], ['liste', 'Liste', 'liste'], ['frigo', 'Frigo', 'frigo'], ['prod', 'Produits', 'produits'], ['rec', 'Recettes', 'recettes']].map(([i, l, r]) => h`<a href="#${r}"${brut(r === ici ? ' aria-current="page"' : '')}>${brut(ICONES[i])}${l}</a>`)}</nav>`;
// Onglets des listes, puis le nom à écrire pour une nouvelle liste ou pour renommer celle qui est ouverte.
const choixListe = () => D.listes && h`<div class="onglets defile">${[{ id: '', nom: PRINCIPALE }, ...D.listes].map(l => h`<button type="button" data-a="liste" data-v="${l.id}" aria-pressed="${l.id === (etat.liste ?? '')}">${l.nom} (${lignesDe(D, l.id || null).filter(x => !x.coche).length})</button>`)}<button type="button" class="nouvelle" data-a="nommer" data-v="">+ Nouvelle liste</button></div>
  ${etat.nommer !== null && h`<form class="carte bord" data-f="nommer" data-v="${etat.nommer}">${champ('nomliste', etat.nommer ? 'Nouveau nom de la liste' : 'Nom de la nouvelle liste', `required maxlength="40" autocomplete="off" placeholder="Barbecue, Anniversaire…" ${val(etat.nommer ? nomListe(etat.nommer) : '')}`)}<p class="erreur" role="alert" hidden></p><div class="duo"><button>${etat.nommer ? 'Renommer' : 'Créer'}</button><button type="button" class="doux" data-a="pasnommer">Annuler</button></div></form>`}`;
const onglets = (nom, liste, actif) => h`<div class="onglets">${liste.map(([v, l]) => h`<button type="button" data-a="${nom}" data-v="${v}" aria-pressed="${v === actif}">${l}</button>`)}</div>`;
const champ = (id, l, attr = '', aide) => h`<label class="champ">${l}<input id="${id}" name="${id}" ${brut(attr)}>${aide && h`<span class="fin">${aide}</span>`}</label>`;
const val = v => `value="${ech(v ?? '')}"`;
const pastille = d => { const e = O.etatDate(d); return h`<span class="date d${e.niveau}">${e.texte}</span>`; };
const sousNom = (...x) => x.filter(Boolean).join(', ');
const nombre = n => Number(n).toLocaleString('fr-FR');
const pluriel = (n, s, p) => `${n} ${n > 1 ? p : s}`;
// Recherche de la liste : vos produits d'abord, puis ceux des magasins, au même endroit.
function trouvailles() {
  const t = etat.trouve; if (!t) return '';
  const prix = p => { const l = t.prix[p.code]?.[0], f = t.france[p.code]?.[0]; return l ? [l.prix, sousNom(l.magasin, l.ville, `${nombre(Math.max(1, Math.round(l.km)))} km`)] : f ? [f.prix, `${f.magasin}, en France`] : null; };
  const ligne = (v, p, x) => h`<li><button type="button" class="prise" data-a="prendre" data-v="${v}" aria-label="Ajouter ${sousNom(p.nom, p.format)}"><span class="pousse"><span class="nom">${p.nom}</span><span class="fin">${sousNom(p.format, x?.[1])}</span></span>${x && h`<b class="val">${O.euros(x[0])}</b>`}<span class="signe" aria-hidden="true">+</span></button></li>`;
  const res = t.res?.slice(0, t.montre) ?? [], n = t.chez.length + res.length;
  return h`${n > 0 && h`<ul class="lignes trouves">${t.chez.map(p => { const d = D.derniers.get(p.id)?.[0]; return ligne('p-' + p.id, p, d && [d.prix, D.magasin.get(d.magasin_id)]); })}${res.map((p, i) => ligne('c-' + i, p, prix(p)))}</ul>`}
  <p class="fin" role="status">${t.erreur ? 'Les produits des magasins ne répondent pas. Tu peux quand même appuyer sur Ajouter.' : !t.res ? 'Recherche des produits…' : !n ? 'Aucun produit trouvé. Appuie sur Ajouter pour le noter tel quel.' : t.res.length ? `Prix relevés par des bénévoles, ${etat.zone.moi ? 'autour de toi' : 'en région parisienne'} si possible. Ils peuvent avoir changé.` : ''}</p>
  ${t.res?.length > t.montre && h`<button type="button" class="doux" data-a="plustrouves">Voir plus de produits</button>`}`;
}
const montrerTrouves = () => { const z = $('#trouves'); if (z) z.innerHTML = ech(trouvailles()); };
const dejaCherche = new Map(); let attenteRecherche;
function chercherPourListe(q) {
  clearTimeout(attenteRecherche); q = q.trim(); if (q.length < 2) { etat.trouve = null; montrerTrouves(); return; }
  const mots = O.simple(q).split(' '), t = etat.trouve = { q, chez: D.produits.filter(p => mots.every(m => O.simple(p.nom).includes(m))).slice(0, 5), res: q.length < 3 ? [] : null, prix: {}, france: {}, montre: 8, erreur: false }; montrerTrouves();
  if (q.length >= 3) attenteRecherche = setTimeout(async () => { // pas une recherche à chaque lettre
    const voir = () => { if (etat.trouve === t) montrerTrouves(); }, cle = O.simple(q);
    try {
      if (!dejaCherche.has(cle)) dejaCherche.set(cle, await chercherCatalogue(q, '', true));
      const la = new Set(t.chez.map(p => O.simple(`${p.nom} ${p.format}`))); t.res = dejaCherche.get(cle).filter(p => !la.has(O.simple(`${p.nom} ${p.format}`))).slice(0, 40); voir(); if (etat.trouve !== t) return;
      const codes = t.res.map(p => p.code); t.prix = await prixReleves(codes, etat.zone).catch(() => ({})); voir(); if (etat.trouve !== t) return;
      t.france = await prixReleves(codes.filter(c => !t.prix[c]), null).catch(() => ({})); voir();
    } catch { t.erreur = true; t.res ??= []; voir(); }
  }, 600);
}
function finRecherche() { clearTimeout(attenteRecherche); etat.trouve = null; }
const suggestions = () => h`<datalist id="noms">${[...new Set(D.produits.map(p => p.nom))].map(n => h`<option value="${n}"></option>`)}</datalist><datalist id="magasins">${D.magasins.map(m => h`<option value="${m.nom}"></option>`)}</datalist>`;

const SCAN = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:8px;flex:none"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M8 8v8M12 8v8M16 8v8"/></svg>';

// Deux boutons : sur Android, un seul champ n'ouvre que la galerie. « capture » ouvre directement l'appareil photo.
const photo = (id, l, plusieurs, fort) => h`<div class="duo"><label class="bouton ${!fort && 'doux'}">${l}<input class="cache" id="${id}-appareil" type="file" accept="image/*" capture="environment"></label><label class="bouton doux">Choisir une photo<input class="cache" id="${id}" type="file" accept="image/*" ${brut(plusieurs ? 'multiple' : '')}></label></div>`;

const BULLE = '<svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#17523A" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M4 5h16v11H11l-4 4v-4H4z"/><path d="M8 9h8M8 12h5"/></svg>';
const gras = t => t.split('**').map((x, i) => i % 2 ? h`<b>${x}</b>` : x);
const exemples = l => h`<div class="exemples">${l.map(x => h`<button type="button" class="doux" data-a="demander" data-v="${x}">${x}</button>`)}</div>`;

// ---------- Écrans ----------
const E = {
  compte() {
    const n = etat.compte === 0;
    return h`<header class="fv rang"><div><h1>Bienvenue</h1><p>Tes courses, ton frigo et tes recettes au même endroit</p></div>${brut(DESSINS.Frigo)}</header>
    <main>${onglets('compte', [[0, 'Créer un compte'], [1, 'Se connecter']], etat.compte)}
    <form data-f="${n ? 'inscrire' : 'connecter'}">${n && champ('nom', 'Nom', 'required maxlength="60" autocomplete="name" placeholder="Ton nom"')}
    ${champ('mail', 'Adresse mail', 'type="email" required autocomplete="email" autocapitalize="none" placeholder="nom@exemple.fr"')}
    ${n ? champ('mdp', 'Mot de passe', 'type="password" required minlength="10" autocomplete="new-password"', 'Au moins 10 caractères') : champ('mdp', 'Mot de passe', 'type="password" required autocomplete="current-password"')}
    <p class="erreur" role="alert" hidden></p><button>${n ? 'Créer mon compte' : 'Me connecter'}</button></form>
    ${!n && h`<button class="lien" data-a="oubli">Mot de passe oublié</button>`}</main>`;
  },
  mdp: () => h`${tete('fv', 'Nouveau mot de passe', 'Choisis un mot de passe que tu n\'utilises pas ailleurs')}<main><form data-f="changermdp">${champ('mdp', 'Mot de passe', 'type="password" required minlength="10" autocomplete="new-password"', 'Au moins 10 caractères')}<p class="erreur" role="alert" hidden></p><button>Enregistrer</button></form></main>`,
  choix: () => h`${tete('fv', 'Ta famille', 'Un domicile partage le même frigo et la même liste')}<main>
    <section class="carte fj"><h2>J'ai reçu un code</h2><form data-f="rejoindre">${champ('code', 'Code famille', 'required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX"')}<p class="erreur" role="alert" hidden></p><button>Rejoindre la famille</button></form></section>
    <section class="carte fb"><h2>Je crée ma famille</h2><form data-f="creer">${champ('domicile', 'Nom du domicile', 'required maxlength="60" placeholder="La maison"')}<p class="erreur" role="alert" hidden></p><button>Créer et obtenir un code</button></form></section>
    <button class="lien" data-a="sortir">Me déconnecter</button></main>`,
  accueil() {
    const u = D.stock.filter(s => s.peremption).slice(0, 3), rec = O.recettesPossibles(RECETTES, D.stock), dep = O.depensesDuMois(D.depenses, O.mois(O.jourLocal()));
    const aFaire = D.toutes.filter(l => !l.coche), reste = aFaire.length, nbListes = new Set(aFaire.map(l => l.liste_id)).size;
    const tuile = (r, c, d, t, s) => h`<a class="${c}" href="#${r}">${brut(DESSINS[d])}<span><b>${t}</b><small>${s}</small></span></a>`;
    return h`<header class="fv"><div class="rang"><h1>${D.foyer.nom}</h1><a class="bouton clair" href="#famille">Ma famille</a></div>
    <section class="carte blanc" style="margin-top:18px"><h2>À manger en premier</h2>${u.length ? h`<ul style="display:grid;gap:10px">${u.map(s => h`<li class="rang"><span style="font-weight:500">${s.nom}</span>${pastille(s.peremption)}</li>`)}</ul>` : h`<p>Rien pour l'instant. Ajoute les produits de ton frigo avec leur date.</p><a class="bouton" href="#ajout">Ajouter un produit</a>`}</section></header>
    <main><nav class="tuiles" aria-label="Onglets">${tuile('liste', 'fj', 'Liste', 'Liste de course', reste ? `${pluriel(reste, 'produit', 'produits')} à acheter${nbListes > 1 ? `, ${nbListes} listes` : ''}` : 'Rien à acheter')}${tuile('frigo', 'fb', 'Frigo', 'Frigo', D.stock.length ? pluriel(D.stock.length, 'produit restant', 'produits restants') : 'Vide')}${tuile('produits', 'fc', 'Produits', 'Produits', 'Prix par magasin')}${tuile('recettes', 'ft', 'Recettes', 'Recette possible', rec.length ? `${pluriel(rec.length, 'idée', 'idées')} avec tes restes` : 'Selon tes restes')}</nav>
    <a class="carte bord rang" style="flex-direction:row;text-decoration:none" href="#assistant"><span><b style="font-size:20px">Assistant</b><br>Pose une question sur ton frigo ou ta liste</span>${brut(BULLE)}</a>
    <a class="carte fv rang" style="flex-direction:row;text-decoration:none" href="#depenses"><span><b style="font-size:20px">Dépenses du mois</b><br>${O.nomMois(O.mois(O.jourLocal()))}</span><b style="font-size:26px;white-space:nowrap">${O.euros(dep.total)}</b></a></main>`;
  },
  liste() {
    const cl = O.meilleurMagasin(D.liste, D.derniers), m = cl[0], faits = D.liste.filter(l => l.coche);
    return h`${tete('fj', 'Liste de course', `${pluriel(D.liste.length, 'produit, partagé', 'produits, partagés')} avec la famille`)}<main>${choixListe()}
    <form class="ajout" data-f="listeplus"><input id="nouveau" name="nom" aria-label="Chercher ou ajouter un produit" enterkeyhint="done" required maxlength="80" autocomplete="off" placeholder="Chercher ou ajouter un produit" ${brut(val(etat.trouve?.q ?? ''))}><button>Ajouter</button></form><div id="trouves">${trouvailles()}</div>
    ${D.liste.length ? h`<ul class="lignes pousse">${D.liste.map(l => { const p = D.derniers.get(l.produit_id)?.[0]; return h`<li class="${l.coche && 'fait'}"><label><input type="checkbox" id="c-${l.id}" data-a="cocher" data-v="${l.id}" ${brut(l.coche ? 'checked' : '')}><span><span class="nom">${l.nom}</span><span class="fin">${l.format ? `${nombre(l.quantite)} × ${l.format}` : `Quantité : ${nombre(l.quantite)}`}</span></span></label><span class="val">${p ? O.euros(p.prix * l.quantite) : ''}</span><button class="croix" data-a="oterliste" data-v="${l.id}" aria-label="Retirer ${l.nom}">×</button></li>`; })}</ul>` : h`<p class="vide pousse">Ta liste est vide. Ajoute ce qu'il te faut, toute la famille le verra.</p>`}
    ${faits.length > 0 && h`<a class="bouton" href="#ranger">Ranger mes achats (${faits.length})</a>`}
    ${m && h`<section class="carte fv rang" style="flex-direction:row"><span>${m.complet ? 'Le moins cher pour cette liste' : 'Magasin où tu connais le plus de prix'}<br><b style="font-size:20px">${D.magasin.get(m.magasin)}</b><br><span style="font-size:14px">${m.connus === D.liste.length ? 'Tous les prix sont connus' : `Prix connus pour ${m.connus} produit${m.connus > 1 ? 's' : ''} sur ${D.liste.length}`}</span></span><b style="font-size:26px;white-space:nowrap">${O.euros(m.total)}</b></section>`}${etat.liste && h`<div class="duo"><button class="doux" data-a="nommer" data-v="${etat.liste}">Renommer</button><button class="rouge" data-a="finliste">Supprimer la liste</button></div>`}</main>${bas('liste')}`;
  },
  frigo() {
    const tout = etat.lieu === 'tout', s = D.stock.filter(x => tout || x.emplacement === etat.lieu), nb = v => D.stock.filter(x => v === 'tout' || x.emplacement === v).length;
    return h`${tete('fb', 'Frigo', 'Ce qui reste, du plus urgent au moins urgent')}<main>${onglets('lieu', [['tout', 'Tout'], ...LIEUX].map(([v, l]) => [v, h`${l}<small>${nb(v)}</small>`]), etat.lieu)}
    ${s.length ? h`<ul class="lignes pousse">${s.map(x => h`<li><span class="pousse"><span class="nom">${x.nom}</span>${pastille(x.peremption)} <span class="fin">${sousNom(x.format, tout && LIEUX.find(l => l[0] === x.emplacement)[1])}</span></span><button class="rond" data-a="moins" data-v="${x.id}" aria-label="Retirer un : ${x.nom}">−</button><span class="qte">${nombre(x.quantite)}</span><button class="rond" data-a="plus" data-v="${x.id}" aria-label="Ajouter un : ${x.nom}">+</button></li>`)}</ul>` : h`<p class="vide pousse">Rien ici pour l'instant.</p>`}
    <div class="duo"><a class="bouton" href="#ajout-scan">${brut(SCAN)}Scanner</a><a class="bouton doux" href="#ajout">Ajouter à la main</a></div><a class="bouton doux" href="#ticket">Ticket de caisse</a></main>${bas('frigo')}`;
  },
  produits() {
    const q = O.simple(etat.cherche), ps = D.produits.filter(p => O.simple(p.nom).includes(q)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    return h`${tete('fc', 'Produits', 'Compare les prix entre tes magasins')}<main><input id="cherche" type="search" aria-label="Chercher dans mes produits" placeholder="Chercher dans mes produits" ${brut(val(etat.cherche))}><a class="bouton doux" href="#catalogue">Chercher dans les enseignes</a>
    ${ps.length ? h`<ul style="display:grid;gap:12px">${ps.map(p => {
      const px = D.derniers.get(p.id) ?? [], max = Math.max(...px.map(x => x.prix)), ouvert = etat.produit === p.id, reste = D.stock.filter(s => s.produit_id === p.id).reduce((a, s) => a + s.quantite, 0);
      return h`<li class="carte bord"><button class="produit" data-a="produit" data-v="${p.id}" aria-expanded="${ouvert}"><span><span class="nom">${p.nom}</span><span class="fin">${sousNom(p.format, px[0] ? `moins cher chez ${D.magasin.get(px[0].magasin)}` : 'aucun prix noté')}</span></span><span class="val">${px[0] ? O.euros(px[0].prix) : ''}</span></button>
      ${ouvert && h`<p class="fin">${reste ? `Il en reste ${nombre(reste)} à la maison` : 'Il n\'en reste plus à la maison'}</p>${px.length > 0 && h`<ul style="display:grid;gap:12px">${px.map((x, i) => h`<li class="${i === 0 && 'top'}"><span class="rang"><span>${D.magasin.get(x.magasin)}${i === 0 && px.length > 1 && ' · le moins cher'}</span><span>${O.euros(x.prix)}</span></span><span class="barre" style="display:block"><i style="width:${x.prix / max * 100}%"></i></span><span class="fin" style="font-weight:400">${O.prixUnite(x.prix, p.format) && O.prixUnite(x.prix, p.format) + '. '}Relevé le ${O.dateCourte(x.le)}${O.joursRestants(x.le) < -60 && ', à vérifier'}</span></li>`)}</ul>`}
      <form data-f="prix" data-v="${p.id}" data-format="${p.format}"><div class="duo">${champ('magasin', 'Magasin', 'required maxlength="60" list="magasins" autocomplete="off"')}${champ('prix', 'Prix (€)', 'required inputmode="decimal" autocomplete="off" placeholder="1,15"')}</div><p class="unite" id="unite" aria-live="polite" hidden></p><p class="erreur" role="alert" hidden></p><div class="duo"><button>Noter ce prix</button><button type="button" class="doux" data-a="enliste" data-v="${p.id}">Mettre en liste</button></div></form>`}</li>`; })}</ul>${suggestions()}`
      : h`<p class="vide">${q ? 'Aucun produit ne correspond.' : 'Tes produits apparaîtront ici dès que tu en ajoutes un à la liste ou au frigo.'}</p>`}</main>${bas('produits')}`;
  },
  catalogue() {
    const c = etat.cat, z = etat.zone, ou = z.moi ? 'autour de toi' : 'autour de Paris', km = x => x < 1 ? 'moins de 1 km' : `${nombre(Math.round(x * 10) / 10)} km`;
    const lignes = p => { const l = [...(c.prix?.[p.code] ?? [])]; if (etat.tri === 'km') l.sort((a, b) => a.km - b.km); return l.slice(0, 3); };
    return h`${tete('fc', 'Produits des enseignes', 'Carrefour, Lidl, Leclerc et les autres', ['produits', 'Produits'])}<main><form data-f="catalogue">${champ('q', 'Produit', `required minlength="2" maxlength="60" type="search" autocomplete="off" placeholder="Lait demi-écrémé" ${val(c.q)}`)}
    <div class="duo"><label class="champ">Enseigne<select id="enseigne" name="enseigne"><option value="">Toutes</option>${ENSEIGNES.map(([n]) => h`<option ${brut(n === c.enseigne ? 'selected' : '')}>${n}</option>`)}</select></label>
    <label class="champ">Distance<select id="km" name="km">${[2, 5, 10, 20, 50].map(n => h`<option value="${n}" ${brut(n === z.km ? 'selected' : '')}>${n} km</option>`)}</select></label></div>
    <p class="erreur" role="alert" hidden></p><button>Chercher</button></form>
    ${onglets('zone', [['paris', 'Région parisienne'], ['moi', 'Autour de moi']], z.moi ? 'moi' : 'paris')}
    ${c.res?.length > 0 && h`<div class="rang"><h2>${pluriel(c.res.length, 'produit', 'produits')}</h2></div>${onglets('tri', [['prix', 'Moins cher'], ['km', 'Plus proche']], etat.tri)}<ul style="display:grid;gap:12px">${c.res.slice(0, c.montre).map((p, i) => { const l = lignes(p), f = c.france?.[p.code]?.[0]; return h`<li class="carte bord"><div><span class="nom">${p.nom}</span><span class="fin">${p.format}</span></div>
      ${l.length ? h`<ul style="display:grid;gap:8px">${l.map(x => h`<li class="rang"><span>${sousNom(x.magasin, x.ville)}<span class="fin" style="display:block">à ${km(x.km)}, vu le ${O.dateCourte(x.le)}</span></span><span style="text-align:right"><b>${O.euros(x.prix)}</b><span class="fin" style="display:block">${O.prixUnite(x.prix, p.format)}</span></span></li>`)}</ul>` : h`<p class="fin">${!c.prix ? 'Recherche des prix…' : f ? `Pas de prix ${ou}. Ailleurs en France : ${O.euros(f.prix)} chez ${f.magasin}, le ${O.dateCourte(f.le)}` : `Aucun prix connu ${ou}`}</p>`}
      <div class="duo"><button data-a="catliste" data-v="${i}">Mettre en liste</button><button class="doux" data-a="catstock" data-v="${i}">J'en ai</button></div></li>`; })}</ul>${c.res.length > c.montre && h`<button class="doux" data-a="plusde">Voir plus de produits</button>`}`}
    ${c.res?.length === 0 && h`<p class="vide">Aucun produit trouvé. Essaie avec moins de mots, ou avec toutes les enseignes.</p>`}
    <p class="fin">Produits et prix : Open Food Facts et Open Prices, remplis par des bénévoles. Un prix peut avoir changé. Avec « Autour de moi », ta position est arrondie à 1 km environ avant d'être envoyée à Open Prices, et elle n'est pas enregistrée.</p></main>${bas('produits')}`;
  },
  recettes() {
    const r = O.recettesPossibles(RECETTES, D.stock);
    return h`${tete('ft', 'Recette possible', 'Avec ce qui périme en premier')}<main>${r.length ? r.map(x => h`<article class="carte bord"><div><h2>${x.nom}</h2><p class="fin">${x.t} min, ${pluriel(x.p, 'personne', 'personnes')}</p></div>${x.urgents.length > 0 && h`<p>À utiliser vite : ${[...new Set(x.urgents.map(i => i.nom.toLowerCase()))].join(', ')}.</p>`}<div class="rang"><span style="font-weight:500">${x.manque.length ? 'Il manque : ' + x.manque.map(i => i.nom.toLowerCase()).join(', ') : 'Tu as tout'}</span><a class="bouton ${x.manque.length && 'doux'}" href="#recette-${x.id}">Voir</a></div></article>`) : h`<p class="vide">Ajoute des produits à ton frigo ou à ton placard pour voir des idées de recettes.</p><a class="bouton" href="#ajout">Ajouter un produit</a>`}</main>${bas('recettes')}`;
  },
  recette(id) {
    const r = RECETTES.find(x => x.id === id); if (!r) return E.recettes();
    const x = O.recettesPossibles([r], D.stock)[0] ?? { ings: r.ing.map(i => ({ nom: i[0], q: i[1] })), manque: r.ing.map(i => ({ nom: i[0] })) };
    return h`${tete('ft', r.nom, `${r.t} min, ${pluriel(r.p, 'personne', 'personnes')}`, ['recettes', 'Recettes'])}<main><h2>Ingrédients</h2><ul class="lignes">${x.ings.map(i => h`<li><span class="pousse"><span class="nom">${i.nom}</span><span class="fin">${i.q}</span></span>${i.stock ? pastille(i.stock.peremption) : h`<span class="erreur">À acheter</span>`}</li>`)}</ul>
    ${x.manque.length > 0 && h`<button class="doux" data-a="manque" data-v="${r.id}">Ajouter ce qui manque à la liste</button>`}<h2>Préparation</h2><ol>${r.et.map(e => h`<li>${e}</li>`)}</ol><p class="fin">Sel, poivre et huile ne sont pas comptés. Pense à retirer du frigo ce que tu as utilisé.</p></main>${bas('recettes')}`;
  },
  famille() {
    const moi = D.moi, c = D.invitations.find(i => !i.utilise_le && new Date(i.expire_le) > new Date()), nom = id => D.profils.find(p => p.id === id)?.nom ?? 'Sans nom';
    return h`${tete('fv', 'Ma famille', `${D.foyer.nom}, ${pluriel(D.membres.length, 'membre', 'membres')}`, ['', 'Accueil'])}<main>
    <section class="carte fj"><h2>Code à donner</h2>${c ? h`<p class="code">${c.code.slice(0, 4)}-${c.code.slice(4)}</p><p style="font-size:15px">Il sert pour une seule personne et reste valable jusqu'au ${O.dateCourte(O.jourLocal(new Date(c.expire_le)))}</p><div class="duo"><button data-a="copier" data-v="${c.code.slice(0, 4)}-${c.code.slice(4)}">Copier</button><button class="clair" data-a="code">Nouveau code</button></div>` : h`<p>Crée un code et donne-le à la personne qui vit avec toi.</p><button data-a="code">Créer un code</button>`}</section>
    <section class="pousse"><h2>Membres</h2><ul class="lignes">${[...D.membres].sort((a, b) => a.rejoint_le.localeCompare(b.rejoint_le)).map(m => h`<li><span class="pastille" aria-hidden="true">${[...nom(m.user_id)][0].toUpperCase()}</span><span class="nom pousse">${nom(m.user_id)}${m.user_id === moi.user_id && ' (toi)'}</span><span class="fin">${m.role === 'responsable' ? 'Responsable' : 'Membre'}</span>${moi.role === 'responsable' && m.user_id !== moi.user_id && h`<button class="croix" data-a="retirer" data-v="${m.user_id}" aria-label="Retirer ${nom(m.user_id)}">×</button>`}</li>`)}</ul></section>
    <button class="doux" data-a="exporter">Télécharger une copie de nos données</button><button class="doux" data-a="sortir">Me déconnecter</button><button class="rouge" data-a="quitter">Quitter la famille</button><button class="lien" style="color:var(--r)" data-a="supprimer">Supprimer mon compte</button></main>`;
  },
  ranger() {
    const l = D.liste.filter(l => l.coche).map(l => ({ ...l, lieu: etat.ranger[l.id]?.lieu ?? trier(l.nom) ?? 'frigo', date: etat.ranger[l.id]?.date ?? '' })), choix = [...LIEUX, AILLEURS];
    return h`${tete('fb', 'Ranger mes achats', 'J\'ai fait un premier tri, change ce qui ne va pas', ['liste', 'Liste'])}<main>${l.length ? h`<form data-f="ranger">${choix.map(([v, t]) => { const m = l.filter(x => x.lieu === v); return h`<section class="tri" data-lieu="${v}" ${brut(m.length ? '' : 'hidden')}><h2>${t}</h2><ul class="lignes">${m.map(x => h`<li class="arange" data-id="${x.id}"><span class="rang"><span class="nom">${x.nom}</span><a class="fin" href="#ajout-l-${x.id}">Ajouter le prix</a></span><span class="fin">${x.format ? `${nombre(x.quantite)} × ${x.format}` : `Quantité : ${nombre(x.quantite)}`}</span>
      <div class="duo"><label class="champ">Endroit<select name="lieu-${x.id}">${choix.map(([a, b]) => h`<option value="${a}" ${brut(a === x.lieu ? 'selected' : '')}>${b}</option>`)}</select></label>${champ(`date-${x.id}`, 'Péremption', `type="date" ${val(x.date)}`)}</div></li>`)}</ul></section>`; })}
    <p class="fin">La date est facultative. L'appli retient l'endroit que tu choisis pour la prochaine fois.</p><p class="erreur" role="alert" hidden></p><button>Tout ranger (${l.length})</button></form>` : h`<p class="vide">Coche d'abord dans ta liste ce que tu as acheté.</p>`}</main>${bas('liste')}`;
  },
  ajout(id) {
    const l = D.toutes.find(x => 'l-' + x.id === id), cat = id === 'cat' ? etat.cat.choix : null, place = cat?.lieu ?? ((l || cat) && trier((l ?? cat).nom)), ici = place === 'aucun' ? 'placard' : place || etat.lieu, dern = [...D.prix].sort((a, b) => b.note_le.localeCompare(a.note_le))[0];
    return h`${tete('fb', l ? 'Ranger un achat' : 'Ajouter un produit', 'Il sera visible par toute la famille', l ? ['liste', 'Liste'] : ['frigo', 'Frigo'])}<main>${!l && !cat && h`<button data-a="scancode">${brut(SCAN)}Scanner le produit</button>${photo('photoproduit', 'Photo du produit')}`}<div id="autres" hidden></div><form class="pousse" data-f="stock" data-v="${l?.id}">
    ${champ('nom', 'Produit', `required maxlength="80" list="noms" autocomplete="off" placeholder="Nom, ou numéro du code-barres" ${val(l?.nom ?? cat?.nom)}`)}
    <div class="duo">${champ('format', 'Format', `maxlength="40" autocomplete="off" placeholder="1 l, 500 g…" ${val(l?.format ?? cat?.format)}`)}${champ('quantite', 'Quantité', `required inputmode="decimal" autocomplete="off" ${val(l ? String(l.quantite).replace('.', ',') : cat?.q ?? '1')}`)}</div>
    <div class="avec">${champ('peremption', 'Date de péremption', 'type="date"')}<button type="button" class="doux" data-a="scandate">${brut(SCAN)}Lire la date</button></div><p class="fin" id="aidedate">Laisse vide si le produit n'en a pas.</p>
    <label class="champ">Emplacement<select id="emplacement" name="emplacement">${LIEUX.map(([v, t]) => h`<option value="${v}" ${brut(v === ici ? 'selected' : '')}>${t}</option>`)}</select></label>
    <div class="duo">${champ('prix', 'Prix d\'un seul (€)', 'inputmode="decimal" autocomplete="off" placeholder="Facultatif"')}${champ('magasin', 'Magasin', `maxlength="60" list="magasins" autocomplete="off" placeholder="Facultatif" ${val(l && dern?.releve_le === O.jourLocal() ? D.magasin.get(dern.magasin_id) : '')}`)}</div>
    <p class="unite" id="unite" aria-live="polite" hidden></p><p class="fin">Le prix sert à comparer les magasins et s'ajoute à tes dépenses du mois. Les noms trouvés au scan viennent d'Open Food Facts. Une photo reste sur ton téléphone : seuls quelques mots lus dessus servent à chercher le produit.</p><p class="erreur" role="alert" hidden></p><button>${l ? 'Ranger' : 'Ajouter'}</button></form>${suggestions()}</main>`;
  },
  depenses() {
    const auj = O.jourLocal(), m = O.mois(auj, etat.mois), d = O.depensesDuMois(D.depenses, m), av = O.depensesDuMois(D.depenses, O.mois(auj, etat.mois - 1)), max = d.magasins[0]?.total, ec = Math.round((d.total - av.total) * 100) / 100;
    return h`${tete('fv', 'Dépenses du mois', 'Pour toute la famille', ['', 'Accueil'])}<main><div class="rang"><button class="rond" data-a="mois" data-v="-1" aria-label="Mois précédent">‹</button><h2>${O.nomMois(m)}</h2><button class="rond" data-a="mois" data-v="1" aria-label="Mois suivant" ${brut(etat.mois >= 0 ? 'disabled' : '')}>›</button></div>
    <section class="carte fj"><p class="gros">${O.euros(d.total)}</p>${av.total > 0 && h`<p>${ec === 0 ? 'Autant qu\'en' : `${O.euros(Math.abs(ec))} de ${ec > 0 ? 'plus' : 'moins'} qu'en`} ${O.nomMois(O.mois(auj, etat.mois - 1))}${etat.mois === 0 && ' (mois entier)'}</p>`}</section>
    ${d.magasins.length > 0 && h`<section><h2 style="margin-bottom:12px">Par magasin</h2><ul style="display:grid;gap:12px">${d.magasins.map(x => h`<li class="top"><span class="rang"><span>${x.nom}</span><span>${O.euros(x.total)}</span></span><span class="barre" style="display:block"><i style="width:${x.total / max * 100}%"></i></span></li>`)}</ul></section>`}
    <div class="duo"><a class="bouton" href="#ticket">Ticket de caisse</a><a class="bouton doux" href="#depense">À la main</a></div>
    <section><h2>Détail</h2>${d.lignes.length ? h`<ul class="lignes">${d.lignes.map(x => h`<li><span class="pousse"><span class="nom">${x.libelle}</span><span class="fin">${sousNom(O.dateCourte(x.jour), x.magasin)}</span></span><span class="val">${O.euros(x.montant)}</span><button class="croix" data-a="oterdepense" data-v="${x.id}" aria-label="Supprimer ${x.libelle}, ${O.euros(x.montant)}">×</button></li>`)}</ul>` : h`<p class="vide">Aucune dépense ce mois-ci. Elles s'ajoutent quand tu ranges un achat avec son prix.</p>`}</section></main>`;
  },
  ticket() {
    const t = etat.ticket; if (!t) return h`${tete('fv', 'Ticket de caisse', 'Tes achats, leurs prix et la dépense en une fois', ['frigo', 'Frigo'])}<main><p>Prends ton ticket en photo, ou choisis une photo déjà prise.</p><ul class="conseils"><li>Pose-le bien à plat, dans une bonne lumière.</li><li>Remplis la photo avec le ticket, sans couper les prix.</li><li>S'il est long, prends plusieurs photos, de haut en bas.</li></ul>${photo('phototicket', 'Prendre en photo', true, true)}<p class="fin" id="lecture" role="status"></p><p class="fin">La photo reste sur ton téléphone. Tu vérifies tout avant d'enregistrer.</p></main>`;
    const choix = [...LIEUX, ['aucun', 'Pas dans le stock']];
    return h`${tete('fv', 'Vérifie ton ticket', pluriel(t.articles.length, 'article lu', 'articles lus'), ['frigo', 'Frigo'])}<main><form data-f="ticket"><div class="duo">${champ('magasin', 'Magasin', `maxlength="60" list="magasins" autocomplete="off" ${val(t.magasin)}`)}${champ('jour', 'Date d\'achat', `type="date" required max="${O.jourLocal()}" ${val(t.jour ?? O.jourLocal())}`)}</div>
    <p class="fin">Décoche ce que tu ne veux pas garder. Appuie sur un article pour corriger, choisir l'endroit ou mettre sa date de péremption.</p>
    <ul class="lignes">${t.articles.map((a, i) => h`<li class="article" data-i="${i}"><input type="checkbox" name="ok-${i}" aria-label="Garder ${a.nom}" ${brut(a.fait ? 'disabled' : a.ote ? '' : 'checked')}><details><summary><span class="pousse"><span class="nom">${a.nom}</span><span class="fin"></span></span><b class="val"></b></summary><div class="detail">${champ(`nom-${i}`, 'Produit', `maxlength="80" list="noms" autocomplete="off" ${val(a.nom)}`)}
      <div class="duo">${champ(`format-${i}`, 'Format', `maxlength="40" autocomplete="off" placeholder="1 L, 500 g…" ${val(a.format)}`)}${champ(`quantite-${i}`, 'Quantité', `inputmode="decimal" autocomplete="off" ${val(String(a.quantite).replace('.', ','))}`)}</div>
      <div class="duo">${champ(`prix-${i}`, 'Prix d\'un seul (€)', `inputmode="decimal" autocomplete="off" ${val(a.prix.toFixed(2).replace('.', ','))}`)}<label class="champ">Emplacement<select name="lieu-${i}">${choix.map(([v, l]) => h`<option value="${v}" ${brut(v === a.lieu ? 'selected' : '')}>${l}</option>`)}</select></label></div>${champ(`peremption-${i}`, 'Date de péremption', `type="date" ${val(a.peremption)}`)}</div></details></li>`)}</ul>
    <section class="carte fj"><div class="rang"><b>Total gardé</b><b id="somme" style="font-size:26px"></b></div><p id="ecart"></p></section>
    <p class="erreur" role="alert" hidden></p><button>Enregistrer les achats</button><p class="fin" id="lecture" role="status"></p>${h`<p class="fin">Il manque le bas du ticket ? Ajoute une autre photo.</p>${photo('phototicket', 'Photographier la suite', true)}`}<button type="button" class="lien" data-a="oterticket">Recommencer</button></form>${suggestions()}</main>`;
  },
  assistant() {
    return h`${tete('fv', 'Assistant', 'Il répond avec les données de ta famille', ['', 'Accueil'])}<main><div class="chat pousse" role="log" aria-label="Discussion">${!etat.chat.length && h`<div class="bulle"><p>Bonjour ! Demande-moi ce que tu veux savoir sur ton frigo, tes dates, tes prix, tes dépenses ou tes recettes.</p>${exemples(EXEMPLES)}</div>`}
    ${etat.chat.map(({ moi, r, faits }, i) => h`<p class="bulle moi">${moi}</p><div class="bulle"><p>${gras(r.texte)}</p>${r.lignes?.length > 0 && h`<ul>${r.lignes.map(([a, b]) => h`<li class="rang"><span>${a}</span><b>${b}</b></li>`)}</ul>`}${r.boutons?.map((b, j) => h`<button type="button" ${brut(faits.includes(j) ? 'disabled' : '')} data-a="chatfaire" data-v="${i}-${j}">${faits.includes(j) ? 'Fait : ' : ''}${b.texte}</button>`)}${r.liens?.map(([l, v]) => h`<a class="bouton doux" href="#${v}">${l}</a>`)}${r.exemples && exemples(r.exemples)}</div>`)}</div>
    <form class="ajout parler" data-f="chat"><input id="question" name="question" aria-label="Ta question" required maxlength="200" autocomplete="off" enterkeyhint="send" placeholder="Écris ta question"><button>Envoyer</button></form><p class="fin">Assistant simple, sans intelligence artificielle : il comprend des phrases courtes. Tes questions ne sont pas enregistrées.</p></main>`;
  },
  depense: () => h`${tete('fv', 'Ajouter une dépense', 'Pour un achat que tu n\'as pas rangé produit par produit', ['depenses', 'Dépenses'])}<main><form data-f="depense">${champ('libelle', 'Description', 'required maxlength="120" autocomplete="off" placeholder="Courses de la semaine"')}<div class="duo">${champ('montant', 'Montant (€)', 'required inputmode="decimal" autocomplete="off" placeholder="42,50"')}${champ('jour', 'Date', `type="date" required ${val(O.jourLocal())}`)}</div>${champ('magasin', 'Magasin', 'maxlength="60" list="magasins" autocomplete="off" placeholder="Facultatif"')}<p class="erreur" role="alert" hidden></p><button>Ajouter</button></form>${suggestions()}</main>`
};
const route = () => { const r = decodeURIComponent(location.hash.slice(1)), i = r.indexOf('-'); const n = i < 0 ? r : r.slice(0, i); return E[n] && !['compte', 'mdp', 'choix'].includes(n) ? [n, i < 0 ? '' : r.slice(i + 1)] : ['accueil', '']; };
let affiche = '';
function dessiner() {
  let v, cle;
  if (!db) { v = h`${tete('fv', 'Presque prêt', 'Il manque la connexion à la base de données')}<main><p>Remplis le fichier config.js avec l'adresse et la clé publique de ton projet Supabase.</p></main>`; cle = 'reglage'; }
  else if (nouveauMdp) { v = E.mdp(); cle = 'mdp'; }
  else if (!session) { v = E.compte(); cle = 'compte' + etat.compte; }
  else if (!D) { v = panne ? h`<main><p class="vide">Impossible de charger tes données. Vérifie ta connexion.</p><button data-a="reessayer">Réessayer</button><button class="lien" data-a="sortir">Me déconnecter</button></main>` : h`<p class="attente">Chargement…</p>`; cle = 'charge'; }
  else if (!D.foyer || !D.moi) { v = E.choix(); cle = 'choix'; }
  else { const [n, id] = route(); if (n === 'liste' && location.hash.includes('-')) { choisirListe(D.listes?.some(l => l.id === id) ? id : null); history.replaceState(null, '', '#liste'); } v = E[n](id); cle = n + id; }
  const foyer = document.activeElement?.id; app.innerHTML = ech(v);
  if (cle.startsWith('ticket')) compterTicket(); if (cle !== affiche) { affiche = cle; scrollTo(0, 0); } else if (foyer) document.getElementById(foyer)?.focus();
}

// ---------- Actions ----------
const sur = (id, liste) => liste.find(x => x.id === id);
const A = { // boutons
  async prendre(v) {
    const t = etat.trouve, p = v[0] === 'p' ? sur(v.slice(2), D.produits) : t.res[v.slice(2)]; await mettreEnListe(p.nom, p.format); finRecherche(); info(`${p.nom} est dans ${dansListe()}.`);
  },
  plustrouves() { etat.trouve.montre += 16; montrerTrouves(); },
  liste(v) { choisirListe(v); dessiner(); document.querySelector('.defile [aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); },
  nommer(v) { etat.nommer = v; dessiner(); $('#nomliste').focus(); }, pasnommer() { etat.nommer = null; dessiner(); },
  async finliste() { const id = etat.liste, n = D.liste.length; if (!confirm(`Supprimer la liste « ${nomListe(id)} »${n ? ` et ${n > 1 ? `ses ${n} produits` : 'son produit'}` : ''} pour toute la famille ?`)) return; await appel(db.from('listes').delete().eq('id', id)); choisirListe(null); info('Liste supprimée.'); },
  compte(v) { etat.compte = +v; dessiner(); }, lieu(v) { etat.lieu = v; dessiner(); }, mois(v) { etat.mois = Math.min(0, etat.mois + +v); dessiner(); },
  produit(v) { etat.produit = etat.produit === v ? null : v; dessiner(); }, reessayer() { panne = false; dessiner(); return actualiser(); },
  async oubli() { const m = $('#mail').value.trim(); if (!m) { info('Écris d\'abord ton adresse mail.'); $('#mail').focus(); return; } await appel(db.auth.resetPasswordForEmail(m, { redirectTo: location.origin + location.pathname })); info('Si un compte existe avec cette adresse, un mail vient de partir.'); },
  async sortir() { await db.auth.signOut({ scope: 'local' }); },
  async cocher(v) { const l = sur(v, D.toutes); l.coche = !l.coche; dessiner(); await appel(db.from('liste').update({ coche: l.coche }).eq('id', v)); },
  async oterliste(v) { const l = sur(v, D.liste); await appel(db.from('liste').delete().eq('id', v)); info(`${l.nom} retiré de la liste.`, 'Annuler', () => faire(() => mettreEnListe(l.nom, l.format, l.quantite, l.liste_id))); },
  async plus(v) { await rpc('changer_stock', { p_id: v, p_delta: 1 }); },
  async moins(v) { const s = sur(v, D.stock); await rpc('changer_stock', { p_id: v, p_delta: -1 }); if (s.quantite <= 1) info(`Plus de ${s.nom}.`, 'Mettre en liste', () => faire(() => mettreEnListe(s.nom, s.format))); },
  async enliste(v) { const p = sur(v, D.produits); await mettreEnListe(p.nom, p.format); info(`${p.nom} est dans ${dansListe()}.`); },
  async manque(v) { const r = O.recettesPossibles([sur(v, RECETTES)], D.stock)[0]?.manque ?? sur(v, RECETTES).ing.map(i => ({ nom: i[0] })); for (const i of r) if (!D.liste.some(l => !l.coche && O.simple(l.nom) === O.simple(i.nom))) await mettreEnListe(i.nom); info(`C'est dans ${dansListe()}.`, 'Voir', () => { location.hash = 'liste'; }); },
  async catliste(v) { const p = etat.cat.res[v]; await mettreEnListe(p.nom, p.format); info(`${p.nom} est dans ${dansListe()}.`, 'Voir', () => { location.hash = 'liste'; }); },
  catstock(v) { etat.cat.choix = etat.cat.res[v]; location.hash = 'ajout-cat'; },
  tri(v) { etat.tri = v; dessiner(); }, plusde() { etat.cat.montre += 20; dessiner(); },
  async zone(v) {
    const km = +$('#km').value; etat.cat.q = $('#q').value.trim() === etat.cat.q ? etat.cat.q : (etat.cat.res = null, $('#q').value.trim());
    if (v === 'moi') {
      try { const { coords: c } = await new Promise((ok, ko) => navigator.geolocation.getCurrentPosition(ok, ko, { timeout: 15000, maximumAge: 300000 })); etat.zone = { lat: c.latitude, lon: c.longitude, km, moi: true }; }
      catch (e) { info(e?.code === 1 ? 'Ta position est bloquée. Autorise-la dans les réglages du navigateur.' : 'Ta position n\'a pas été trouvée. Je garde la région parisienne.'); return; }
    } else etat.zone = { ...PARIS, km, moi: false };
    dessiner(); await remplir();
  },
  async demander(v) { await parler(v); },
  async chatfaire(v) {
    const [i, j] = v.split('-').map(Number), m = etat.chat[i], b = m.r.boutons[j]; if (m.faits.includes(j)) return;
    if (b.faire === 'catalogue') { etat.cat = { q: b.nom, enseigne: '', res: null, prix: null, montre: 20 }; location.hash = 'catalogue'; return remplir(); }
    if (b.faire === 'fiche') { etat.cat.choix = { nom: b.nom, format: b.format, q: b.q, lieu: b.lieu }; location.hash = 'ajout-cat'; return; }
    m.faits.push(j); try { if (b.faire === 'liste') await mettreEnListe(b.nom, b.format, b.q, sur(m.liste, D.listes ?? [])?.id ?? null); else await rpc('changer_stock', { p_id: b.id, p_delta: -b.q }); } catch (e) { m.faits = m.faits.filter(x => x !== j); throw e; } finally { if (route()[0] === 'assistant') dessiner(); }
  },
  oterticket() { etat.ticket = null; dessiner(); },
  autre(v) { const p = etat.autres[v], f = $('form[data-f=stock]'); f.nom.value = p.nom; if (p.format && !f.format.value) f.format.value = p.format; trierFiche(f); montrerUnite(); info(`${p.nom} choisi.`); },
  async code() { await rpc('nouveau_code'); },
  async copier(v) { try { await navigator.clipboard.writeText(v); info('Code copié.'); } catch { info('Appuie longtemps sur le code pour le copier.'); } },
  async retirer(v) { const n = D.profils.find(p => p.id === v)?.nom; if (confirm(`Retirer ${n} de la famille ? Cette personne ne verra plus rien.`)) await rpc('retirer_membre', { p_user: v }); },
  async quitter() { if (confirm(D.membres.length === 1 ? 'Tu es seul dans cette famille : la quitter efface définitivement le frigo, la liste, les prix et les dépenses. Continuer ?' : 'Quitter la famille ? Tu ne verras plus son frigo ni sa liste.')) { await rpc('quitter_foyer'); location.hash = ''; } },
  async supprimer() { if (confirm('Supprimer définitivement ton compte ?' + (D.membres.length === 1 ? ' Toutes les données de la famille seront effacées.' : '')) ) { await rpc('supprimer_mon_compte'); await db.auth.signOut({ scope: 'local' }); info('Ton compte est supprimé.'); } },
  async oterdepense(v) { const { libelle, montant, magasin, jour } = sur(v, D.depenses); await appel(db.from('depenses').delete().eq('id', v)); info('Dépense supprimée.', 'Annuler', () => faire(() => appel(db.from('depenses').insert({ libelle, montant, magasin, jour })))); },
  async scancode() { // le nom, puis la date, sans fermer l'appareil photo
    const f = $('form[data-f=stock]'); if (!f) return; let trouver = null;
    const lu = await scanner(['code', 'date'], c => {
      const connu = codes()[c]; trouver = connu ? Promise.resolve(connu) : chercherProduit(c).catch(() => undefined);
      return trouver.then(p => p ? sousNom(p.nom, p.format) : p === null ? 'Ce produit n\'est dans aucune base. Écris son nom une fois, il sera retenu.' : 'Le nom n\'a pas pu être cherché. Tu pourras l\'écrire.');
    });
    if (!f.isConnected || (lu.annule && !lu.code)) return; if (lu.date) poserDate(lu.date);
    if (!lu.code) { info('Écris le nom du produit, ou le numéro du code-barres.'); f.nom.focus(); return; }
    await remplirCode(f, lu.code, trouver, lu.date);
  },
  async scandate() { const { date } = await scanner(['date']); if (date && $('#peremption')) { poserDate(date); info(`Date lue : ${O.dateLongue(date)}. Vérifie-la.`); } },
  exporter() { const d = Object.fromEntries([...TABLES, 'listes'].filter(t => t !== 'invitations' && D[t]).map(t => [t, t === 'liste' ? D.toutes : D[t]])), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' })); a.download = `appli-course-${O.jourLocal()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
};
// Le prix d'un seul est arrondi à l'écran. S'il n'a pas été changé, on repart du montant payé (3 articles pour 2,36 €).
const prixExact = (a, q, p) => q === a.quantite && p === a.prix ? a.montant / a.quantite : p;
const besoin = (v, m) => { if (v == null || v <= 0) throw { clair: m }; return v; };
async function remplirCode(f, code, trouver, date) {
  $('#autres').hidden = true; f.dataset.code = code; info('Recherche du produit…'); const p = await trouver; if (!f.isConnected) return info();
  f.nom.value = p?.nom ?? ''; f.format.value = p?.format ?? ''; trierFiche(f);
  if (p) info(date ? `${p.nom}, ${O.dateLongue(date)}. Vérifie la date.` : `${p.nom} trouvé. Complète sa date et son prix.`);
  montrerUnite(); if (!p) { info(`Code ${code} inconnu. Écris le nom du produit, ce téléphone le retiendra.`); f.nom.focus(); }
}
// Prix au kilo ou au litre, dès que le prix ou le format change.
function montrerUnite() {
  const z = $('#unite'), prix = $('#prix'); if (!z || !prix) return; const p = O.lireNombre(prix.value), format = $('#format')?.value ?? prix.form.dataset.format ?? '', u = p ? O.prixUnite(p, format) : '';
  z.hidden = !p; z.textContent = u ? `Soit ${u}` : $('#format') ? 'Écris le format (1 L, 500 g, 6 x 25 cl) pour voir le prix au kilo ou au litre.' : 'Pas de prix au kilo : ce produit n\'a pas de poids ni de volume.';
}
// Relit les lignes du ticket à l'écran : résumé de chaque article, total et écart avec le total imprimé.
function compterTicket() {
  const f = $('form[data-f=ticket]'), t = etat.ticket; if (!f || !t) return; let c = 0;
  for (const li of f.querySelectorAll('.article')) {
    const i = li.dataset.i, v = n => f.elements[`${n}-${i}`].value, q = O.lireNombre(v('quantite')), p = prixExact(t.articles[i], q, O.lireNombre(v('prix'))), intact = q && p && Math.abs(q * p - t.articles[i].montant) < .005, garde = f.elements[`ok-${i}`].checked, un = p ? O.prixUnite(p, v('format')) : '';
    li.classList.toggle('ote', !garde); li.querySelector('.nom').textContent = v('nom'); li.querySelector('.val').textContent = q && p ? O.euros(Math.round(q * p * 100) / 100) : '?';
    li.querySelector('summary .fin').textContent = t.articles[i].fait ? 'Déjà enregistré' : sousNom(q !== 1 && q && p && `${nombre(q)} × ${O.euros(p)}`, un, intact && t.articles[i].remise > 0 && `réduction de ${O.euros(t.articles[i].remise)} comprise`, v('lieu') === 'aucun' ? 'pas dans le stock' : LIEUX.find(l => l[0] === v('lieu'))[1].toLowerCase(), v('peremption') && O.dateCourte(v('peremption')));
    if ((garde || t.articles[i].fait) && q && p) c += Math.round(q * p * 100);
  }
  $('#somme').textContent = O.euros(c / 100); const e = t.total == null ? null : Math.round(t.total * 100) - c;
  $('#ecart').textContent = e == null ? 'Le total imprimé n\'a pas été lu. Compare avec ton ticket.' : Math.abs(e) <= 3 ? `C'est bien le total du ticket (${O.euros(t.total)}).` : `Le ticket dit ${O.euros(t.total)}, soit ${O.euros(Math.abs(e) / 100)} de ${e > 0 ? 'plus. Un article manque ou un prix est mal lu' : 'moins. Un prix est mal lu ou un article est en trop'}.`;
}
// Noms corrigés sur un ticket, retenus sur ce téléphone : « LT 1/2 ECR » redevient ton nom la fois suivante.
const libelles = () => { try { return JSON.parse(localStorage.getItem('libelles') ?? '{}'); } catch { return {}; } };
const cleTicket = (m, brut) => O.simple(m + ' ' + brut);
async function lireTickets(fichiers) {
  const z = $('#lecture'), dire = x => { if (z.isConnected) z.textContent = x; }; const lus = [];
  try {
    for (const [n, f] of fichiers.entries()) {
      const quoi = fichiers.length > 1 ? `Photo ${n + 1} sur ${fichiers.length} : ` : ''; dire(quoi + 'préparation de la lecture…');
      const juger = x => { const r = lireTicket(x), k = r.articles.length; return !k ? 0 : r.total && Math.abs(r.total - r.somme) <= .02 ? 1 : Math.min(.9, k / 60 + (r.total ? .3 * Math.max(0, 1 - Math.abs(r.total - r.somme) / r.total) : 0)); };
      const r = lireTicket(await lirePhotoTicket(f, juger, i => dire(quoi + (i ? 'je relis pour vérifier…' : 'lecture du ticket…')))), m = r.magasin || etat.ticket?.magasin || lus[0]?.magasin || '', l = libelles();
      for (const a of r.articles) { const k = l[cleTicket(m, a.brut)], p = D.produits.filter(p => O.simple(p.nom) === O.simple(a.nom)); Object.assign(a, k ? { nom: O.simple(nomTicket(k.nom).nom) === O.simple(a.nom) ? a.nom : k.nom, format: a.format || k.format, lieu: k.lieu } : { lieu: trier(a.nom) ?? 'frigo', format: a.format || (p.length === 1 ? p[0].format : '') }); }
      lus.push(r);
    }
  } catch { dire('La lecture n\'a pas marché. Vérifie ta connexion, puis réessaie.'); return; }
  if (lus.every(r => !r.articles.length)) { dire('Je n\'ai lu aucun article. Reprends la photo plus près, bien à plat et sans ombre.'); return; }
  if (route()[0] !== 'ticket' || !session) return;
  const e = $('form[data-f=ticket]')?.elements, t = etat.ticket; // garde ce qui a déjà été corrigé à l'écran
  if (e && t) { t.magasin = e.magasin.value; t.jour = e.jour.value; t.articles.forEach((a, i) => {
    const x = n => e[`${n}-${i}`], change = n => x(n).value !== x(n).defaultValue, q = O.lireNombre(x('quantite').value), p = O.lireNombre(x('prix').value);
    if (change('nom')) a.nom = x('nom').value || a.nom; if (change('format')) a.format = x('format').value; a.lieu = x('lieu').value; a.peremption = x('peremption').value; a.ote = !x('ok').checked;
    if ((change('quantite') || change('prix')) && q && p) Object.assign(a, { quantite: q, prix: p, montant: Math.round(q * p * 100) / 100, corrige: true });
  }); }
  etat.ticket = lus.reduce((a, b) => a ? reunir(a, b) : b, t); dessiner(); scrollTo(0, 0);
}
async function lireProduit(fichier) {
  const f = $('form[data-f=stock]'), z = $('#autres'); if (!f) return; z.hidden = false; const dire = x => { z.replaceChildren(Object.assign(document.createElement('p'), { textContent: x })); z.setAttribute('role', 'status'); };
  try {
    dire('Je regarde la photo…'); const r = await lirePhotoProduit(fichier, e => dire(e === 'code' ? 'Je cherche un code-barres…' : 'Je lis l\'emballage…')); if (!f.isConnected) return;
    if (r.code) { const k = codes()[r.code]; await remplirCode(f, r.code, k ? Promise.resolve(k) : chercherProduit(r.code).catch(() => undefined)); return; }
    dire('Je cherche le produit…'); const p = await comprendreEmballage(r, D.produits); if (!f.isConnected) return; delete f.dataset.code;
    if (p.nom) { f.nom.value = p.nom.slice(0, 80); trierFiche(f); } if (p.format) f.format.value = p.format; if (p.date) poserDate(p.date); montrerUnite(); etat.autres = p.autres;
    z.innerHTML = ech(!p.nom ? h`<p>Je n'arrive pas à lire cet emballage. Reprends la photo de face et de plus près, ou écris le nom.</p>` : h`<p>${p.sur ? 'Fiche remplie d\'après la photo. Vérifie le nom et le format.' : 'Produit non trouvé dans la base. J\'ai mis les mots lus, corrige le nom.'}${!p.date && ' La date n\'est pas sur cette photo.'}</p>${p.autres.length > 0 && h`<p class="fin">Ce n'est pas ça ? Choisis :</p>${p.autres.map((x, i) => h`<button type="button" class="doux" data-a="autre" data-v="${i}">${x.nom}</button>`)}`}`);
  } catch { dire('La photo n\'a pas pu être lue. Vérifie ta connexion, puis réessaie.'); }
}
const poserDate = d => { $('#peremption').value = d; $('#aidedate').textContent = `Date lue : ${O.dateLongue(d)}. Vérifie-la sur l'emballage.`; };
// Noms déjà donnés à un code-barres sur ce téléphone.
const codes = () => { try { return JSON.parse(localStorage.getItem('codes') ?? '{}'); } catch { return {}; } };
const retenir = (c, p) => { try { localStorage.setItem('codes', JSON.stringify(Object.fromEntries([...Object.entries(codes()).filter(([k]) => k !== c), [c, p]].slice(-500)))); } catch { /* stockage plein ou bloqué */ } };
// Cherche les produits si besoin, puis leurs prix dans la zone choisie.
async function remplir() {
  const c = etat.cat, z = etat.zone, voir = () => { if (etat.cat === c && etat.zone === z && route()[0] === 'catalogue') dessiner(); }; if (!c.q) return;
  c.prix = c.france = null; const res = c.res ?? await chercherCatalogue(c.q, c.enseigne); if (c.res) voir();
  const cherche = prixReleves(res.map(p => p.code), z, c.enseigne).catch(() => ({})), pris = p => { c.prix = p; c.res = res.filter(x => !c.enseigne || !x.releve || p[x.code]).sort((a, b) => Math.floor(b.rang / 100) - Math.floor(a.rang / 100) || !!p[b.code] - !!p[a.code] || b.rang - a.rang); voir(); };
  const p = await Promise.race([cherche, new Promise(r => setTimeout(r, 5000))]); if (p) pris(p); else { c.res = res.filter(x => !c.enseigne || !x.releve); voir(); cherche.then(pris); }
  cherche.then(p => prixReleves(res.filter(x => !p[x.code]).slice(0, 60).map(x => x.code), null, c.enseigne)).then(f => { c.france = f; voir(); }).catch(() => {});
}
async function parler(texte) {
  // « … à la liste barbecue » : on répond avec cette liste, sinon avec celle qui est ouverte.
  const dite = D.listes?.length ? texte.match(/^(.*\bliste)\s+(?:de\s+|du\s+|des\s+|pour\s+|la\s+|le\s+|l['’]\s*|les\s+|d['’]\s*)*[«"]?\s*(.+?)\s*[»"]?\s*[?.!]*\s*$/i) : null, nommee = dite && [{ id: null, nom: PRINCIPALE }, ...D.listes].find(l => O.simple(l.nom) === O.simple(dite[2])), id = nommee ? nommee.id : etat.liste;
  const r = repondre(nommee ? dite[1] : texte, { ...D, liste: lignesDe(D, id) }, RECETTES), m = { moi: texte.trim(), r, faits: [], liste: id };
  if (D.listes?.length) { r.texte = r.texte.replace(/\b(?:ta|la) liste\b/g, dansListe(id)); r.liens = r.liens?.map(([t, l]) => [t, l === 'liste' ? `liste-${id ?? ''}` : l]); }
  for (const x of r.ajouter ?? []) await mettreEnListe(x.nom, x.format, x.q, id);
  if (r.oter) { const l = D.toutes.filter(x => r.oter.includes(x.id)); await appel(db.from('liste').delete().in('id', r.oter)); r.boutons = l.map(x => ({ texte: `Remettre ${x.nom}`, faire: 'liste', nom: x.nom, format: x.format, q: x.quantite })); }
  etat.chat = [...etat.chat, m].slice(-30); if (route()[0] !== 'assistant') return; dessiner(); [...document.querySelectorAll('.bulle.moi')].at(-1).scrollIntoView({ block: 'start' });
}
const F = { // formulaires
  async chat(x) { if (x.question.trim()) await parler(x.question); },
  async inscrire(x) { const d = await appel(db.auth.signUp({ email: x.mail.trim(), password: x.mdp, options: { data: { nom: x.nom.trim() }, emailRedirectTo: location.origin + location.pathname } })); if (!d.session) { etat.compte = 1; dessiner(); info('Regarde tes mails et confirme ton adresse, puis connecte-toi.'); } },
  async connecter(x) { await appel(db.auth.signInWithPassword({ email: x.mail.trim(), password: x.mdp })); },
  async changermdp(x) { await appel(db.auth.updateUser({ password: x.mdp })); nouveauMdp = false; info('Mot de passe enregistré.'); },
  async creer(x) { await rpc('creer_foyer', { p_nom: x.domicile }); await rpc('nouveau_code'); location.hash = 'famille'; },
  async rejoindre(x) { const r = await rpc('rejoindre_foyer', { p_code: x.code }); if (r !== 'ok') throw { clair: r === 'invalide' ? 'Ce code n\'est pas valable. Il a peut-être expiré ou déjà servi.' : 'Trop d\'essais. Réessaie dans une heure.' }; location.hash = ''; },
  async nommer(x, v) {
    const nom = x.nomliste.trim(); if (!nom) throw { clair: 'Écris un nom pour cette liste.' };
    if (O.simple(nom) === O.simple(PRINCIPALE) || D.listes.some(l => l.id !== v && O.simple(l.nom) === O.simple(nom))) throw { clair: 'Une liste a déjà ce nom. Choisis-en un autre.' };
    if (v) { await appel(db.from('listes').update({ nom }).eq('id', v)); etat.nommer = null; return; }
    await appel(db.from('listes').insert({ nom })); await charger(); choisirListe(D.listes.find(l => l.nom === nom)?.id); document.activeElement?.blur(); info(`Liste « ${nom} » créée. Ajoute ses produits.`);
  },
  async listeplus(x) { const p = D.produits.filter(p => O.simple(p.nom) === O.simple(x.nom)); await mettreEnListe(p[0]?.nom ?? x.nom, p.length === 1 ? p[0].format : ''); finRecherche(); },
  async catalogue(x) { etat.zone.km = +x.km; etat.cat = { q: x.q.trim(), enseigne: x.enseigne, res: null, prix: null, montre: 20 }; await remplir(); },
  async prix(x, v) { await rpc('noter_prix', { p_produit: v, p_magasin: x.magasin, p_prix: besoin(O.lireNombre(x.prix), 'Écris le prix comme ceci : 1,15'), p_jour: O.jourLocal() }); info('Prix noté.'); },
  async stock(x, v, f) {
    const q = besoin(O.lireNombre(x.quantite), 'La quantité doit être un nombre plus grand que 0.'), prix = x.prix.trim() ? besoin(O.lireNombre(x.prix), 'Écris le prix comme ceci : 1,15') : null;
    await rpc('ajouter_stock', { p_nom: x.nom, p_format: x.format, p_quantite: q, p_peremption: x.peremption || null, p_emplacement: x.emplacement, p_prix: prix, p_magasin: x.magasin, p_liste: v || null, p_jour: O.jourLocal() });
    if (f.dataset.code) retenir(f.dataset.code, { nom: x.nom.trim(), format: x.format.trim() });
    retenirLieu(x.nom, x.emplacement); etat.lieu = x.emplacement; await charger(); const suite = v && D.liste.some(l => l.coche); info(`${x.nom.trim()} est rangé.`); location.hash = suite ? 'ranger' : 'frigo';
  },
  async ranger(x, v, f) { // ligne par ligne : si la connexion coupe, ce qui est rangé quitte l'écran et la liste
    const l = [...f.querySelectorAll('.arange')]; let n = 0;
    for (const li of l) {
      const id = li.dataset.id, p = sur(id, D.toutes), lieu = x[`lieu-${id}`]; if (!p) { li.remove(); continue; }
      try {
        if (lieu === 'aucun') await appel(db.from('liste').delete().eq('id', id));
        else await rpc('ajouter_stock', { p_nom: p.nom, p_format: p.format, p_quantite: p.quantite, p_peremption: x[`date-${id}`] || null, p_emplacement: lieu, p_prix: null, p_magasin: '', p_liste: id, p_jour: O.jourLocal() });
      } catch (e) { throw { clair: `${expliquer(e).replace(' Rien n\'a été enregistré.', '')} ${n ? `${pluriel(n, 'produit est rangé', 'produits sont rangés')}. Appuie encore pour le reste.` : 'Rien n\'a été rangé.'}` }; }
      retenirLieu(p.nom, lieu); delete etat.ranger[id]; li.remove(); n++;
    }
    etat.lieu = 'tout'; info(`${pluriel(n, 'produit rangé', 'produits rangés')}.`); location.hash = 'frigo';
  },
  async ticket(x) {
    const t = etat.ticket, garde = t.articles.map((a, i) => [a, i]).filter(([a, i]) => x[`ok-${i}`] && !a.fait); if (!garde.length) throw { clair: 'Garde au moins un article.' };
    const achats = garde.map(([a, i]) => ({ a, nom: x[`nom-${i}`].trim() || a.nom, format: x[`format-${i}`].trim(), q: besoin(O.lireNombre(x[`quantite-${i}`]), `Vérifie la quantité de « ${a.nom} ».`), prix: prixExact(a, O.lireNombre(x[`quantite-${i}`]), besoin(O.lireNombre(x[`prix-${i}`]), `Vérifie le prix de « ${a.nom} ».`)), lieu: x[`lieu-${i}`], date: x[`peremption-${i}`] || null })), magasin = x.magasin.trim();
    try {
      for (const c of achats) {
        const meme = l => O.simple(l.nom) === O.simple(c.nom), l = D.liste.find(meme) ?? D.toutes.find(l => l.coche && meme(l)); // liste ouverte, sinon coché dans une autre
        if (c.lieu === 'aucun') {
          if (magasin) await rpc('noter_prix', { p_produit: await rpc('trouver_produit', { p_nom: c.nom, p_format: c.format }), p_magasin: magasin, p_prix: c.prix, p_jour: x.jour });
          await appel(db.from('depenses').insert({ libelle: c.nom, montant: Math.round(c.q * c.prix * 100) / 100, magasin, jour: x.jour })); if (l) await appel(db.from('liste').delete().eq('id', l.id));
        } else await rpc('ajouter_stock', { p_nom: c.nom, p_format: c.format, p_quantite: c.q, p_peremption: c.date, p_emplacement: c.lieu, p_prix: c.prix, p_magasin: magasin, p_liste: l?.id ?? null, p_jour: x.jour });
        c.a.fait = true; retenirLieu(c.nom, c.lieu); try { localStorage.setItem('libelles', JSON.stringify(Object.fromEntries([...Object.entries(libelles()), [cleTicket(magasin, c.a.brut), { nom: c.nom, format: c.format, lieu: c.lieu }]].slice(-800)))); } catch { /* stockage plein ou bloqué */ }
      }
    } catch (e) { // ce qui est déjà enregistré ne doit pas l'être deux fois
      document.querySelectorAll('.article').forEach(li => { if (t.articles[li.dataset.i].fait) { const b = li.querySelector('input[type=checkbox]'); b.checked = false; b.disabled = true; } }); compterTicket();
      const n = t.articles.filter(a => a.fait).length; throw { clair: `${/fetch|network|load failed/i.test(e?.message) ? 'La connexion a coupé.' : 'Ça n\'a pas marché.'} ${n ? `${pluriel(n, 'article est enregistré', 'articles sont enregistrés')}. Appuie encore pour le reste.` : 'Rien n\'a été enregistré.'}` };
    }
    etat.ticket = null; etat.lieu = 'tout'; info(`${pluriel(achats.length, 'achat enregistré', 'achats enregistrés')}. Pense aux dates de péremption.`); location.hash = 'frigo';
  },
  async depense(x) { await appel(db.from('depenses').insert({ libelle: x.libelle.trim(), montant: besoin(O.lireNombre(x.montant), 'Écris le montant comme ceci : 42,50'), magasin: x.magasin.trim(), jour: x.jour })); location.hash = 'depenses'; }
};
async function faire(f) { try { await f(); } catch (e) { info(expliquer(e)); } if (session) await actualiser(); }
app.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const { a, v } = b.dataset;
  if (['compte', 'lieu', 'mois', 'produit', 'copier', 'exporter', 'tri', 'plusde', 'plustrouves', 'oterticket', 'autre'].includes(a)) return A[a](v);
  if (b.tagName === 'BUTTON') b.disabled = true; await faire(() => A[a](v)); if (b.isConnected) b.disabled = false;
});
app.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector('button:not([type=button])'), err = f.querySelector('.erreur'); if (b.disabled) return;
  b.disabled = true; if (err) err.hidden = true;
  try { await F[f.dataset.f](Object.fromEntries(new FormData(f)), f.dataset.v, f); f.reset(); if (session) { document.activeElement?.blur(); await actualiser(); } }
  catch (x) { const m = x?.clair ?? expliquer(x); if (err) { err.textContent = m; err.hidden = false; } else info(m); } finally { b.disabled = false; }
});
app.addEventListener('input', e => { // recherche, et format repris du produit connu
  if (e.target.id === 'nouveau') chercherPourListe(e.target.value);
  if (e.target.id === 'cherche') { etat.cherche = e.target.value; const p = e.target.selectionStart; dessiner(); const c = $('#cherche'); c.focus(); c.setSelectionRange(p, p); }
  if (e.target.id === 'nom' && /^\s*(\d\s*){8,13}$/.test(e.target.value) && O.bonCode(e.target.value.replace(/\s/g, ''))) { const c = e.target.value.replace(/\s/g, ''), k = codes()[c]; remplirCode(e.target.form, c, k ? Promise.resolve(k) : chercherProduit(c).catch(() => undefined)); return; } // numéro du code-barres écrit à la main
  if (e.target.id === 'nom' && $('#format') && !$('#format').value) { const p = D.produits.filter(p => O.simple(p.nom) === O.simple(e.target.value)); if (p.length === 1) $('#format').value = p[0].format; }
});
app.addEventListener('input', e => { if (['prix', 'format', 'nom'].includes(e.target.id)) montrerUnite(); if (e.target.id === 'nom' && e.target.form.emplacement) trierFiche(e.target.form); if (e.target.form?.dataset.f === 'ticket') compterTicket(); });
app.addEventListener('change', async e => {
  const x = e.target; if (x.id === 'emplacement') x.dataset.choisi = 1;
  const li = x.closest('.arange'); if (li) { // garde les choix, et change le produit de groupe
    const [lieu, date] = li.querySelectorAll('select,input'), f = x.form; etat.ranger[li.dataset.id] = { lieu: lieu.value, date: date.value };
    if (x === lieu) { f.querySelector(`[data-lieu="${lieu.value}"] ul`).append(li); f.querySelectorAll('.tri').forEach(s => { s.hidden = !s.querySelector('li'); }); }
    return;
  }
  if (x.type !== 'file' || !x.files.length) return; const f = [...x.files]; x.value = ''; x.disabled = true;
  if (x.id.startsWith('phototicket')) await lireTickets(f); else if (x.id.startsWith('photoproduit')) await lireProduit(f[0]); x.disabled = false;
});
addEventListener('hashchange', () => { finRecherche(); dessiner(); if (location.hash === '#ajout-scan') { history.replaceState(null, '', '#ajout'); faire(A.scancode); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) actualiser(); });
addEventListener('online', () => actualiser());

// ---------- Démarrage ----------
if (db) db.auth.onAuthStateChange((ev, s) => {
  const avant = session?.user.id; session = s; if (ev === 'PASSWORD_RECOVERY') nouveauMdp = true;
  if (!s) { D = null; if (canal) { db.removeChannel(canal.c); canal = null; } Object.assign(etat, { cat: { q: '', enseigne: '', res: null, prix: null, montre: 20 }, zone: { ...PARIS, km: 20, moi: false }, ticket: null, chat: [], cherche: '', produit: null, mois: 0, lieu: 'frigo', ranger: {}, nommer: null, trouve: null }); dessiner(); }
  else if (s.user.id !== avant || !D) { D = null; dessiner(); setTimeout(actualiser); } // setTimeout : pas d'appel Supabase dans ce rappel
});
else dessiner();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
