// Plusieurs listes de course dans un navigateur, avant puis après l'installation de supabase/listes.sql.
// AVANT=1 : la base a été créée avec un ancien schéma (SCHEMA=… base-locale.sh), le test installe lui-même listes.sql.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import { demarrer } from './faux-supabase.mjs';
const { chromium, devices } = createRequire('/opt/node22/lib/node_modules/')('playwright'), T = '/tmp/site-listes', CAP = '/tmp/captures';
fs.mkdirSync(CAP, { recursive: true }); fs.cpSync(new URL('../docs', import.meta.url).pathname, T, { recursive: true, force: true });
fs.writeFileSync(T + '/config.js', "export const SUPABASE_URL='http://localhost:5607',SUPABASE_KEY='anon';"); const { s, pool } = await demarrer(5607, T);
let ko = 0, n = 0; const v = (m, ok, d) => { n++; if (!ok) ko++; console.log(ok ? 'ok   ' : 'ÉCHEC', m, ok ? '' : d ?? ''); }, err = [], { defaultBrowserType, ...tel } = devices['iPhone 13'];
const nav = await chromium.launch(), p = await (await nav.newContext({ ...tel, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris' })).newPage(); p.setDefaultTimeout(8000);
p.on('pageerror', e => err.push(e.message)); p.on('console', m => m.type() === 'error' && !/WebSocket|ws:|40\d|ERR_FAILED/.test(m.text()) && err.push(m.text())); p.on('dialog', d => d.accept());
const aller = h => p.evaluate(h => { location.hash = h; }, h), txt = () => p.innerText('main'), bt = t => p.getByRole('button', { name: t, exact: true }).click(), onglet = t => p.locator('.defile button', { hasText: t }).click();
const plus = async nom => { await p.fill('#nouveau', nom); await bt('Ajouter'); await p.locator('.lignes:not(.trouves) .nom', { hasText: nom }).waitFor(); };
const dis = async q => { const k = await p.locator('.bulle.moi').count(); await p.fill('#question', q); await bt('Envoyer'); await p.locator('.bulle.moi').nth(k).waitFor(); return p.locator('.bulle:not(.moi)').last().innerText(); };
const creer = async nom => { await onglet('Nouvelle liste'); await p.fill('#nomliste', nom); await bt('Créer'); };
try {
  await p.goto('http://localhost:5607/'); await p.fill('#nom', 'listes'); await p.fill('#mail', `listes.${crypto.randomUUID().slice(0, 8)}@essai.fr`); await p.fill('#mdp', 'motdepasse123'); await p.getByRole('button', { name: 'Créer mon compte' }).last().click();
  await p.fill('#domicile', 'Essai'); await bt('Créer et obtenir un code'); await p.locator('.code').waitFor(); await aller('liste'); await plus('Lait');
  if (process.env.AVANT) {
    v('sans installation : une seule liste, comme avant', await p.locator('.defile').count() === 0); const sql = fs.readFileSync(new URL('../supabase/listes.sql', import.meta.url), 'utf8');
    await pool.query(sql); await pool.query(sql); v('script relancé sans erreur', true); await p.reload(); await p.locator('.defile').waitFor();
  }
  v('les produits déjà notés restent dans Courses', (await txt()).includes('Courses (1)') && (await txt()).includes('Lait'), await txt());
  await creer('Barbecue'); await p.locator('.defile [aria-pressed=true]', { hasText: 'Barbecue (0)' }).waitFor(); await plus('Merguez'); await plus('Lait');
  v('le même produit dans deux listes', (await txt()).includes('Barbecue (2)') && (await txt()).includes('Courses (1)'), await txt()); await p.screenshot({ path: CAP + '/listes.png' });
  v('pas de débordement', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await creer('barbecue'); await p.getByText('Une liste a déjà ce nom').waitFor(); v('nom en double refusé', true); await bt('Annuler');
  await onglet('Courses'); v('chaque liste a ses produits', !(await txt()).includes('Merguez')); await onglet('Barbecue'); await p.reload(); await p.locator('.lignes .nom', { hasText: 'Merguez' }).waitFor(); v('liste ouverte retenue', true);
  await bt('Renommer'); await p.fill('#nomliste', 'Fête de l\'été'); await p.locator('form[data-f=nommer] button').first().click(); await p.locator('.defile button', { hasText: 'Fête de l\'été (2)' }).waitFor(); v('liste renommée', true);
  await onglet('Courses'); await aller('assistant'); let r = await dis('Ajoute du charbon à la liste fête de l\'été'); v('assistant : ajoute dans la liste nommée', r.includes('la liste Fête de l\'été') && r.includes('Charbon'), r);
  r = await dis('ajoute du pain à la liste'); v('assistant : sans nom, la liste ouverte', r.includes('la liste Courses'), r); await p.getByRole('link', { name: 'Voir la liste' }).first().click(); await p.locator('.lignes .nom', { hasText: 'Charbon' }).waitFor(); v('le lien ouvre la bonne liste', (await txt()).includes('Merguez') && !(await txt()).includes('Pain'), await txt());
  await aller(''); await p.locator('.tuiles').waitFor(); v('accueil : toutes les listes comptées', (await txt()).includes('5 produits à acheter, 2 listes'), await txt());
  await aller('liste'); await p.locator('.lignes input').first().click(); await p.getByRole('link', { name: /Ranger mes achats/ }).click(); await p.locator('.arange').waitFor(); const achat = await p.innerText('.arange .nom'); await bt('Tout ranger (1)'); await p.waitForFunction(() => location.hash === '#frigo');
  const reste = (await pool.query('select count(*)::int n from public.liste l join public.listes x on x.id = l.liste_id where x.nom like \'Fête%\'')).rows[0].n; v('achat rangé, retiré de sa liste seulement', achat === 'Merguez' && reste === 2, [achat, reste]);
  // Premier tri : plusieurs achats d'un coup, un choix corrigé puis retenu
  await aller('liste'); await onglet('Courses'); for (const x of ['Riz', 'Glace vanille', 'Yaourt', 'Lessive']) await plus(x); for (const x of ['Riz', 'Glace vanille', 'Yaourt', 'Lessive', 'Pain']) { await p.locator('.lignes li', { hasText: x }).locator('input').click(); await p.locator('.lignes li.fait', { hasText: x }).waitFor(); }
  await p.getByRole('link', { name: 'Ranger mes achats (5)' }).click(); await p.locator('.arange').nth(4).waitFor(); const groupe = v => p.locator(`.tri[data-lieu=${v}] .nom`).allInnerTexts().then(x => x.sort().join());
  v('premier tri', await groupe('frigo') === 'Yaourt' && await groupe('congelateur') === 'Glace vanille' && await groupe('placard') === 'Pain,Riz' && await groupe('aucun') === 'Lessive', [await groupe('frigo'), await groupe('placard'), await groupe('aucun')]); await p.screenshot({ path: CAP + '/ranger.png', fullPage: true });
  v('ranger : pas de débordement', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.locator('.arange', { hasText: 'Pain' }).locator('select').selectOption('congelateur'); v('choix corrigé : change de groupe', await groupe('congelateur') === 'Glace vanille,Pain'); await p.locator('.arange', { hasText: 'Yaourt' }).locator('input').fill('2027-01-09');
  let k = 0; const coupe = q => ++k === 2 ? q.abort() : q.continue(); await p.route('**/rpc/ajouter_stock', coupe); await bt('Tout ranger (5)'); await p.getByText('Appuie encore pour le reste').waitFor(); await p.unroute('**/rpc/ajouter_stock', coupe); await p.locator('form[data-f=ranger] > button').click(); await p.waitForFunction(() => location.hash === '#frigo');
  const st = (await pool.query("select p.nom, s.emplacement e, s.quantite::float q from public.stock s join public.produits p on p.id = s.produit_id join public.membres m on m.foyer_id = s.foyer_id join public.profils f on f.id = m.user_id where f.nom = 'listes' and p.nom <> 'Merguez' order by 1")).rows.map(r => `${r.nom} ${r.e} ${r.q}`).join('|');
  v('tout rangé une seule fois, au bon endroit', st === 'Glace vanille congelateur 1|Pain congelateur 1|Riz placard 1|Yaourt frigo 1', st);
  await aller('ajout'); await p.fill('#nom', 'Pain'); v('endroit retenu pour la prochaine fois', await p.inputValue('#emplacement') === 'congelateur'); await p.selectOption('#emplacement', 'frigo'); await p.fill('#nom', 'Riz'); v('choix à la main respecté', await p.inputValue('#emplacement') === 'frigo');
  await aller('liste'); await onglet('Fête'); await bt('Supprimer la liste'); await p.getByText('Liste supprimée').waitFor(); v('liste supprimée, Courses intacte', (await txt()).includes('Courses (1)') && !(await txt()).includes('Fête'), await txt());
} catch (e) { v('déroulement', false, e.message); await p.screenshot({ path: CAP + '/listes-echec.png' }); }
v('aucune erreur dans la page', !err.length, [...new Set(err)].slice(0, 4)); console.log(`${n - ko}/${n} réussis`); await nav.close(); s.close(); await pool.end(); process.exit(ko ? 1 : 0);
