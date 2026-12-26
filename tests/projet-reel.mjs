// Contrôle du vrai projet avec la clé publique seulement : réglages, tables présentes, rien de lisible sans connexion.
import { SUPABASE_URL as U, SUPABASE_KEY as K } from '../docs/config.js';
const g = async (p, o = {}) => { const r = await fetch(U + p, { ...o, headers: { apikey: K, 'content-type': 'application/json' } }); return [r.status, await r.text()]; };
const [st, s] = await g('/auth/v1/settings'); const c = st === 200 ? JSON.parse(s) : {};
console.log('auth', st, 'confirmation par mail :', c.mailer_autoconfirm ? 'désactivée' : 'ACTIVE', '| inscriptions :', c.disable_signup ? 'FERMÉES' : 'ouvertes');
for (const t of ['profils', 'foyers', 'membres', 'invitations', 'magasins', 'produits', 'stock', 'prix', 'liste', 'depenses', 'table_inexistante']) { const [a, b] = await g(`/rest/v1/${t}?select=*&limit=1`); console.log(t, a, b.slice(0, 130)); }
for (const f of ['nouveau_code', 'quitter_foyer', 'supprimer_mon_compte']) { const [a, b] = await g('/rest/v1/rpc/' + f, { method: 'POST', body: '{}' }); console.log(f, a, b.slice(0, 130)); }
