// Appareil photo : code-barres et date de péremption. Les images restent sur le téléphone, rien n'est envoyé.
import { lireDate } from './outils.js';
const DOSSIER = new URL('lecteurs/', import.meta.url).href;
const scripts = {};
const script = f => scripts[f] ??= new Promise((ok, ko) => { const s = document.createElement('script'); s.src = DOSSIER + f; s.onload = ok; s.onerror = () => { delete scripts[f]; s.remove(); ko(Error('network')); }; document.head.append(s); });

// Chiffre de contrôle des codes EAN et UPC, pour écarter une mauvaise lecture.
const bonCode = c => /^(\d{8}|\d{12,13})$/.test(c) && [...c.slice(0, -1)].reverse().reduce((t, x, i) => t + x * (i % 2 ? 1 : 3), +c.at(-1)) % 10 === 0;
let lecteurPret; // chargé une seule fois, le lecteur n'accepte pas d'être réglé deux fois
const lecteurCode = () => lecteurPret ??= chargerCode().catch(e => { lecteurPret = null; throw e; });
let regle = false;
async function chargerCode() {
  let natif = null; // le lecteur du téléphone quand il existe (Android), très rapide
  try { if ((await window.BarcodeDetector?.getSupportedFormats())?.includes('ean_13')) natif = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }); } catch { /* absent */ }
  await script('zbar.js'); const Z = window.zbarWasm; if (!regle) { Z.setModuleArgs({ locateFile: f => DOSSIER + f }); regle = true; }
  await Z.scanImageData(new ImageData(8, 8)); // charge le lecteur tout de suite, pour signaler une panne au lieu de chercher sans fin
  return async toile => {
    if (natif) { const r = (await natif.detect(toile).catch(() => { natif = null; return []; })).find(r => bonCode(r.rawValue)); if (r) return r.rawValue; }
    const im = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height);
    return (await Z.scanImageData(im)).filter(r => /EAN13|EAN8|UPCA|ISBN13/.test(r.typeName)).map(r => r.decode()).find(bonCode);
  };
}
let ouvrier, ouvrierPret = false; // gardé d'un scan à l'autre : son démarrage est lent
async function lecteurDate() {
  await script('tesseract.min.js');
  ouvrier ??= window.Tesseract.createWorker('eng', 1, { workerPath: DOSSIER + 'worker.min.js', corePath: DOSSIER.slice(0, -1), langPath: DOSSIER.slice(0, -1), workerBlobURL: false })
    .then(async o => { await o.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '0123456789/.-: ABCDEFGHIJKLMNOPQRSTUVWXYZ' }); ouvrierPret = true; return o; }).catch(e => { ouvrier = null; throw e; });
  const o = await ouvrier; let tour = 0;
  return async toile => lireDate((await o.recognize(contraste(toile, tour++ % 2))).data.text);
}
// Gris bien étalés ; une fois sur deux un léger flou, qui relie les points des dates imprimées en pointillés.
function contraste(src, flou) {
  const l = Math.min(1000, Math.max(700, src.width)), t = document.createElement('canvas'); t.width = l; t.height = Math.round(src.height * l / src.width);
  const c = t.getContext('2d', { willReadFrequently: true }); c.drawImage(src, 0, 0, t.width, t.height);
  if (flou) { const p = document.createElement('canvas'); p.width = l / 3; p.height = t.height / 3; const k = p.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(t, 0, 0, p.width, p.height); c.imageSmoothingQuality = 'high'; c.drawImage(p, 0, 0, l, t.height); }
  const im = c.getImageData(0, 0, t.width, t.height), d = im.data, h = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { d[i] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; h[d[i]]++; }
  const seuil = d.length / 4 * .02; let a = 0, b = 255; for (let s = 0; a < 255 && (s += h[a]) < seuil;) a++; for (let s = 0; b > 0 && (s += h[b]) < seuil;) b--;
  const e = Math.max(30, b - a); for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, (d[i] - a) * 255 / e));
  c.putImageData(im, 0, 0); return t;
}

// Un léger zoom permet de tenir le téléphone plus loin : de trop près, l'image reste floue.
async function regler(piste) {
  const c = piste.getCapabilities?.() ?? {};
  if (c.focusMode?.includes?.('continuous')) await piste.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  if (c.zoom?.max >= 2) await piste.applyConstraints({ advanced: [{ zoom: Math.max(c.zoom.min, 2) }] }).catch(() => {});
}
const MODES = {
  code: { titre: 'Vise le code-barres', aide: 'Tiens le téléphone à 15 cm environ, pour que ce soit net', haut: .42, lecteur: lecteurCode, rate: 'Je ne vois pas de code-barres sur cette photo.', lent: 'Rien pour l\'instant. Éloigne-toi un peu jusqu\'à ce que ce soit net, ou appuie sur Photo.' },
  date: { titre: 'Vise la date', aide: 'Approche-toi : la date doit remplir le cadre', haut: .24, lecteur: lecteurDate, rate: 'Je n\'arrive pas à lire la date sur cette photo.', lent: 'Difficile à lire. Change l\'angle ou la lumière, ou passe et écris la date.' }
};
// Enchaîne les étapes demandées (« code », « date ») sans fermer l'appareil photo. Renvoie ce qui a été lu : { code, date }.
// surCode(code) est appelé dès que le code est lu et renvoie le texte à montrer pendant l'étape suivante.
export function scanner(etapes, surCode) {
  const d = document.createElement('dialog'); d.className = 'scan'; d.setAttribute('aria-labelledby', 'scan-titre');
  d.innerHTML = `<video playsinline muted autoplay></video><div class="cadre"></div><div class="scan-haut"><h2 id="scan-titre" aria-live="polite"></h2><p role="status">Ouverture de l'appareil photo…</p><p class="trouve" aria-live="polite" hidden></p></div><div class="scan-bas"><label class="bouton clair">Photo<input type="file" accept="image/*" capture="environment"></label><button type="button"></button></div>`;
  document.body.append(d); d.showModal();
  const $ = s => d.querySelector(s), video = $('video'), etat = $('p'), trouve = $('.trouve'), dire = t => { if (etat.textContent !== t) etat.textContent = t; }, toile = document.createElement('canvas'), ctx = toile.getContext('2d', { willReadFrequently: true });
  return new Promise(rendre => {
    const lu = {}, prets = {}; let i = 0, tour = 0, m, fini = false, flux = null, vu = null, enPhoto = false, debut = 0, ouvert = false;
    const pret = e => { if (!prets[e]) { prets[e] = MODES[e].lecteur(); prets[e].catch(() => { delete prets[e]; }); } return prets[e]; };
    const finir = () => { if (fini) return; fini = true; flux?.getTracks().forEach(t => t.stop()); document.removeEventListener('visibilitychange', cache); removeEventListener('hashchange', finir); d.close(); d.remove(); rendre(lu); };
    const cache = () => { if (document.hidden && !enPhoto) finir(); };
    const etape = () => { m = MODES[etapes[i]]; vu = null; debut = Date.now(); $('h2').textContent = m.titre; $('.cadre').style.aspectRatio = `1/${m.haut}`; $('button').textContent = i ? 'Passer' : 'Fermer'; pret(etapes[i]).catch(() => {}); if (ouvert) dire(m.aide); };
    const noter = v => { lu[etapes[i]] = v; navigator.vibrate?.(60); if (etapes[i] === 'code' && surCode) { trouve.hidden = false; trouve.textContent = 'Recherche du produit…'; surCode(v).then(t => { trouve.textContent = t; }); } if (++i < etapes.length) etape(); else finir(); };
    $('button').onclick = finir; d.oncancel = e => { e.preventDefault(); finir(); };
    document.addEventListener('visibilitychange', cache); addEventListener('hashchange', finir); etape();
    const dessine = (src, x, y, l, h, max) => { const k = Math.min(1, max / l); toile.width = Math.round(l * k); toile.height = Math.round(h * k); ctx.drawImage(src, x, y, l, h, 0, 0, toile.width, toile.height); };
    $('input').onclick = () => { enPhoto = true; }; $('input').oncancel = () => { enPhoto = false; };
    $('input').onchange = async e => { // solution de secours : une photo prise avec l'appli photo
      const f = e.target.files[0]; e.target.value = ''; if (!f) { enPhoto = false; return; } dire('Lecture de la photo…');
      try {
        const lire = await pret(etapes[i]), im = await createImageBitmap(f); let v;
        for (const part of etapes[i] === 'date' ? [1, .6, .35] : [1, .6, .35]) for (let n = 0; n < 2 && !v && !fini; n++) { const l = im.width * part, h = im.height * part; dessine(im, (im.width - l) / 2, (im.height - h) / 2, l, h, n && etapes[i] === 'code' ? 700 : 1600); v = await lire(toile); }
        im.close(); if (fini) return; if (v) noter(v); else dire(m.rate + ' Réessaie de plus près.');
      } catch { dire('Cette photo ne peut pas être lue. Réessaie.'); } finally { enPhoto = false; }
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Error('absent');
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (fini) { s.getTracks().forEach(t => t.stop()); return; } flux = s; video.srcObject = s; await video.play(); regler(s.getVideoTracks()[0]);
      } catch (e) { if (!fini) dire(e?.name === 'NotAllowedError' ? 'L\'appareil photo est bloqué. Autorise-le dans les réglages du navigateur, ou prends une photo.' : 'L\'appareil photo ne s\'ouvre pas ici. Prends une photo à la place.'); return; }
      ouvert = true; dire('Préparation du lecteur…');
      while (!fini) {
        const e = i; let lire; try { lire = await pret(etapes[e]); } catch { dire('Le lecteur n\'a pas pu se charger. Vérifie ta connexion, puis réessaie.'); return; }
        if (fini) return; if (e !== i) continue; if (etat.textContent === 'Préparation du lecteur…') { dire(m.aide); debut = Date.now(); }
        const L = video.videoWidth, H = video.videoHeight;
        if (L && !enPhoto && !document.hidden) { // ce qui est affiché (la vidéo est recadrée par object-fit: cover) : le cadre pour une date, tout l'écran pour un code-barres
          const k = Math.max(d.clientWidth / L, d.clientHeight / H), code = etapes[i] === 'code', l = Math.min(L, d.clientWidth * (code ? 1 : .88) / k), h = Math.min(H, (code ? d.clientHeight : d.clientWidth * .88 * m.haut * 1.15) / k);
          dessine(video, (L - l) / 2, (H - h) / 2, l, h, code && tour++ % 2 ? 700 : 1280);
          const v = await lire(toile).catch(() => null); if (fini) return; if (enPhoto || e !== i) continue;
          if (v && (v === vu || (code && v.length > 8))) { noter(v); if (fini) return; if (etapes[i] === 'date' && !ouvrierPret) dire('Préparation du lecteur…'); continue; } if (v) vu = v; // deux lectures identiques, sauf pour les codes longs, déjà contrôlés
          if (!v && Date.now() - debut > 15000) dire(m.lent);
        }
        await new Promise(r => setTimeout(r, 80));
      }
    })();
    if (etapes[1]) pret(etapes[1]).catch(() => {}); // le lecteur de date se prépare pendant l'étape du code
  });
}

// Nom et format du produit, depuis la base ouverte Open Food Facts. Seul le numéro du code-barres est envoyé.
export async function chercherProduit(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name_fr,product_name,quantity`, { signal: AbortSignal.timeout?.(8000), credentials: 'omit' });
  if (r.status === 404) return null; if (!r.ok) throw Error('network');
  const p = (await r.json()).product, nom = String(p?.product_name_fr || p?.product_name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return nom ? { nom: nom[0].toUpperCase() + nom.slice(1), format: String(p.quantity ?? '').replace(/\s*[e℮]\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 40) } : null;
}
