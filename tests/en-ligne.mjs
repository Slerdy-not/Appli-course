// Parcours sur le site en ligne et le vrai Supabase, avec deux comptes fictifs supprimés à la fin.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import { createClient } from '@supabase/supabase-js'; import { SUPABASE_URL as U, SUPABASE_KEY as K } from '../docs/config.js';
const { chromium, devices } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const SITE = 'https://slerdy-not.github.io/Appli-course/', CAP = '/tmp/captures-ligne', t = Date.now(), mdp = 'Essai-' + crypto.randomUUID(); fs.mkdirSync(CAP, { recursive: true });
let ko = 0, n = 0; const v = (m, ok, d) => { n++; if (!ok) ko++; console.log(ok ? 'ok   ' : 'ÉCHEC', m, ok ? '' : d ?? ''); };
const nav = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}), erreurs = [], ws = [], mails = []; const { defaultBrowserType, ...tel } = devices['iPhone 13'];
const ouvrir = async () => { const c = await nav.newContext({ ...tel, locale: 'fr-FR', timezoneId: 'Europe/Paris' }), p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => erreurs.push(e.message)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text())); p.on('websocket', w => w.on('framereceived', () => ws.push(1))); await p.goto(SITE); return p; };
const bt = (p, x) => p.getByRole('button', { name: x, exact: true }).click(), aller = (p, h) => p.evaluate(h => { location.hash = h; }, h), txt = p => p.innerText('#app');
const inscrire = async (p, nom) => { const mail = `essai.${nom}.${t}@example.com`; mails.push(mail); await p.fill('#nom', nom); await p.fill('#mail', mail); await p.fill('#mdp', mdp); await bt(p, 'Créer mon compte'); await p.getByText('Je crée ma famille').waitFor(); };
try {
  const a = await ouvrir(); await a.locator('#mail').waitFor(); v('site ouvert', (await a.title()).includes('Appli course'), await a.title()); await a.screenshot({ path: CAP + '/1.png' });
  await inscrire(a, 'alice'); v('inscription', true); await a.fill('#domicile', 'Essai'); await bt(a, 'Créer et obtenir un code'); const code = await a.locator('.code').innerText(); v('code famille', /^.{4}-.{4}$/.test(code));
  const m = await ouvrir(); await inscrire(m, 'mina'); await m.fill('#code', code); await bt(m, 'Rejoindre la famille'); await m.getByText('À manger en premier').waitFor(); v('famille rejointe', true);
  await aller(m, 'frigo'); await m.waitForTimeout(3000);
  await aller(a, 'ajout'); await a.locator('#peremption').waitFor(); await a.fill('#nom', 'Lait'); await a.fill('#quantite', '2'); await a.fill('#peremption', new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10)); await a.fill('#prix', '1,15'); await a.fill('#magasin', 'Magasin test'); await bt(a, 'Ajouter'); await a.locator('.lignes').waitFor(); v('produit ajouté', (await txt(a)).includes('Lait'));
  v('apparaît seul chez Mina', await m.locator('.lignes .nom', { hasText: 'Lait' }).waitFor({ timeout: 15000 }).then(() => true, () => false), 'messages reçus : ' + ws.length); await a.screenshot({ path: CAP + '/2.png' });
  await aller(a, 'depenses'); await a.getByText('2,30').first().waitFor(); v('dépenses 2,30 €', true); await aller(a, 'recettes'); await a.locator('article').first().waitFor(); v('recettes', true); await a.screenshot({ path: CAP + '/3.png' });
  await a.reload(); await a.locator('article').first().waitFor(); v('reste connecté après rechargement', true);
  v('installable', await a.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()) && (await fetch(document.querySelector('link[rel=manifest]').href)).ok && (await fetch(document.querySelector('link[rel=apple-touch-icon]').href)).ok));
} catch (e) { v('déroulement', false, e.message); }
v('aucune erreur dans la page', !erreurs.length, [...new Set(erreurs)].slice(0, 5));
for (const email of mails) { const c = createClient(U, K, { auth: { persistSession: false }, realtime: { transport: class { close() {} } } }); const { error: e1 } = await c.auth.signInWithPassword({ email, password: mdp }); const { error } = e1 ? { error: e1 } : await c.rpc('supprimer_mon_compte'); v('compte fictif supprimé', !error, error?.message); }
console.log(`${n - ko}/${n} réussis`); await nav.close(); process.exit(ko ? 1 : 0);
