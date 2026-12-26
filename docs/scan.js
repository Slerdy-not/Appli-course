// Appareil photo : code-barres et date de péremption. Les images restent sur le téléphone, rien n'est envoyé.
import { lireDate, bonCode } from './outils.js';
const DOSSIER = new URL('lecteurs/', import.meta.url).href;
const scripts = {};
const script = f => scripts[f] ??= new Promise((ok, ko) => { const s = document.createElement('script'); s.src = DOSSIER + f; s.onload = ok; s.onerror = () => { delete scripts[f]; s.remove(); ko(Error('network')); }; document.head.append(s); });

let lecteurPret; // chargé une seule fois, le lecteur n'accepte pas d'être réglé deux fois
const lecteurCode = () => lecteurPret ??= chargerCode().catch(e => { lecteurPret = null; throw e; });
let regle = false;
async function chargerCode() {
  let natif = null; // le lecteur du téléphone quand il existe (Android), très rapide
  try { if ((await window.BarcodeDetector?.getSupportedFormats())?.includes('ean_13')) natif = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }); } catch { /* absent */ }
  await script('zbar.js'); const Z = window.zbarWasm; if (!regle) { Z.setModuleArgs({ locateFile: f => DOSSIER + f }); regle = true; }
  await Z.scanImageData(new ImageData(8, 8)); // charge le lecteur tout de suite, pour signaler une panne au lieu de chercher sans fin
  let autre; // second lecteur (1 Mo), chargé seulement si le premier ne trouve rien : il lit mieux les petits objets ronds et les images sombres
  const zxing = () => autre ??= script('zxing.js').then(() => { window.ZXingWASM.prepareZXingModule({ overrides: { locateFile: f => DOSSIER + f } }); return window.ZXingWASM; }).catch(() => { autre = null; });
  // n choisit le traitement : image brute, éclairage égalisé, égalisé en petit (n = 2, l'image est déjà réduite), second lecteur.
  return async (toile, n = 0) => {
    if (natif) { const r = (await natif.detect(toile).catch(() => { natif = null; return []; })).find(r => bonCode(r.rawValue)); if (r) return r.rawValue; }
    if (n % 4) egaliser(toile, 22, 2.5, 128); const im = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height);
    if (n % 4 === 3) return (await (await zxing())?.readBarcodes(im, { formats: ['EAN13', 'EAN8', 'UPCA'], tryHarder: true, maxNumberOfSymbols: 1 }))?.map(r => r.text).find(bonCode);
    return (await Z.scanImageData(im)).filter(r => /EAN13|EAN8|UPCA|ISBN13/.test(r.typeName)).map(r => r.decode()).find(bonCode);
  };
}
let ouvrier, ouvrierPret = false; // gardé d'un scan à l'autre : son démarrage est lent
async function reglerTexte(o, mode, signes) { if (o.mode !== mode) { await o.setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: signes }); o.mode = mode; } }
async function lecteurTexte() {
  await script('tesseract.min.js');
  ouvrier ??= window.Tesseract.createWorker('eng', 1, { workerPath: DOSSIER + 'worker.min.js', corePath: DOSSIER.slice(0, -1), langPath: DOSSIER.slice(0, -1), workerBlobURL: false })
    .then(o => { ouvrierPret = true; return o; }).catch(e => { ouvrier = null; throw e; });
  return ouvrier;
}
// Gris au contraste renforcé, sur place : l'étiquette devient blanche, les chiffres restent.
function durcir(toile, force) {
  const c = toile.getContext('2d'), im = c.getImageData(0, 0, toile.width, toile.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, ((d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) / 256 - 128) * force + 128));
  c.putImageData(im, 0, 0); return toile;
}
// Les chiffres écrits sous le code-barres restent lisibles quand les barres sont trop floues.
async function lireChiffres(toile, force) {
  const o = await ouvrier; await reglerTexte(o, '7', '0123456789 ');
  const t = (await o.recognize(durcir(toile, force))).data.text.replace(/\D/g, '');
  // Les longues barres de repère, après le 1er et le 7e chiffre, sont parfois prises pour des chiffres : on essaie aussi sans elles.
  const c = new Set();
  for (let i = 0; i < t.length; i++) for (const a of [0, 1, 2]) for (const b of [0, 1]) { const x = t[i] + t.slice(i + 1 + a, i + 7 + a) + t.slice(i + 7 + a + b, i + 13 + a + b); if (x.length === 13 && bonCode(x)) c.add(x); }
  return [...c];
}
async function lecteurDate() {
  const o = await lecteurTexte(); let tour = 0;
  return async toile => { await reglerTexte(o, '11', '0123456789/.-: ABCDEFGHIJKLMNOPQRSTUVWXYZ'); return lireDate((await o.recognize(contraste(toile, tour++))).data.text); };
}
// Chaque point est comparé à la moyenne autour de lui, ce qui efface ombres et reflets. Sur place, en gris.
function egaliser(toile, part, gain, base) {
  const l = toile.width, ht = toile.height, c = toile.getContext('2d'), im = c.getImageData(0, 0, l, ht), d = im.data, g = new Float32Array(l * ht), S = new Float64Array((l + 1) * (ht + 1)), r = Math.round(l / part);
  for (let y = 0, i = 0; y < ht; y++) for (let x = 0, som = 0; x < l; x++, i++) { g[i] = (d[4 * i] * 77 + d[4 * i + 1] * 150 + d[4 * i + 2] * 29) / 256; som += g[i]; S[(y + 1) * (l + 1) + x + 1] = S[y * (l + 1) + x + 1] + som; }
  for (let y = 0, i = 0; y < ht; y++) { const h = Math.max(0, y - r) * (l + 1), b = Math.min(ht, y + r); for (let x = 0; x < l; x++, i++) { const m = Math.max(0, x - r), n = Math.min(l, x + r), moy = (S[b * (l + 1) + n] - S[h + n] - S[b * (l + 1) + m] + S[h + m]) / ((n - m) * (b - h / (l + 1))); d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = Math.max(0, Math.min(255, base + (g[i] - moy) * gain)); } }
  c.putImageData(im, 0, 0);
}
// Pour une date : un léger flou relie les points des dates imprimées en pointillés.
function contraste(src, tour) {
  const l = [800, 600][(tour >> 1) % 2], ht = Math.round(src.height * l / src.width), flou = [1.6, 3][tour % 2], toile = (a, b) => { const t = document.createElement('canvas'); t.width = a; t.height = b; const c = t.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; return [t, c]; };
  const [t, c] = toile(l, ht), [p, k] = toile(l / flou, ht / flou); c.drawImage(src, 0, 0, l, ht); k.drawImage(t, 0, 0, p.width, p.height); c.drawImage(p, 0, 0, l, ht); egaliser(t, 16, 2.2, 200); return t;
}

// Un léger zoom permet de tenir le téléphone plus loin : de trop près, l'image reste floue.
async function regler(piste) {
  const c = piste.getCapabilities?.() ?? {};
  if (c.focusMode?.includes?.('continuous')) await piste.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  if (c.zoom?.max >= 2) await piste.applyConstraints({ advanced: [{ zoom: Math.max(c.zoom.min, 2) }] }).catch(() => {});
}
const MODES = {
  code: { titre: 'Vise le code-barres', aide: 'Tiens le téléphone à 15 cm environ, pour que ce soit net', haut: .42, lecteur: lecteurCode, rate: 'Je ne vois pas de code-barres sur cette photo.', lent: 'Rien pour l\'instant. Éloigne-toi jusqu\'à ce que ce soit net. Sinon, écris le numéro ou le nom.', sans: 'Écrire' },
  date: { titre: 'Vise la date', aide: 'Approche-toi : la date doit remplir le cadre', haut: .24, lecteur: lecteurDate, rate: 'Je n\'arrive pas à lire la date sur cette photo.', lent: 'Difficile à lire. Change l\'angle ou la lumière, ou écris la date.', sans: 'Écrire la date' }
};
// Lit le code (« code ») puis laisse le choix : scanner la date ou compléter la fiche. scanner(['date']) lit seulement la date. Renvoie { code, date }.
// surCode(code) est appelé dès que le code est lu et renvoie le texte à montrer avec ce choix.
export function scanner(etapes, surCode) {
  const d = document.createElement('dialog'); d.className = 'scan'; d.setAttribute('aria-labelledby', 'scan-titre');
  d.innerHTML = `<video playsinline muted autoplay></video><div class="cadre"></div><div class="scan-haut"><h2 id="scan-titre" aria-live="polite"></h2><p role="status">Ouverture de l'appareil photo…</p><p class="trouve" aria-live="polite" hidden></p></div><a class="scan-x" role="button" tabindex="0" aria-label="Fermer">×</a><div class="scan-bas"><label class="bouton clair">Photo<input type="file" accept="image/*" capture="environment"></label><button type="button" class="torche" aria-pressed="false" hidden>Lampe</button><button type="button" class="sans"></button></div><div class="scan-bas choix" hidden><button type="button" class="versdate">Scanner la date</button><button type="button" class="clair complete">Compléter les informations</button></div>`;
  document.body.append(d); d.showModal();
  const $ = s => d.querySelector(s), video = $('video'), etat = $('p'), trouve = $('.trouve'), dire = t => { if (etat.textContent !== t) etat.textContent = t; }, toile = document.createElement('canvas'), ctx = toile.getContext('2d', { willReadFrequently: true });
  return new Promise(rendre => {
    const lu = {}, prets = {}, chiffres = new Map(); let i = 0, tour = 0, essai = 0, m, fini = false, flux = null, lus = {}, enPhoto = false, debut = 0, ouvert = false, choix = false;
    const pret = e => { if (!prets[e]) { prets[e] = MODES[e].lecteur(); prets[e].catch(() => { delete prets[e]; }); } return prets[e]; };
    const finir = () => { if (fini) return; fini = true; flux?.getTracks().forEach(t => t.stop()); document.removeEventListener('visibilitychange', cache); removeEventListener('hashchange', finir); d.close(); d.remove(); rendre(lu); };
    const cache = () => { if (document.hidden && !enPhoto) finir(); };
    const etape = () => { m = MODES[etapes[i]]; lus = {}; debut = Date.now(); $('h2').textContent = m.titre; $('.cadre').style.aspectRatio = `1/${m.haut}`; chiffres.clear(); $('.sans').textContent = m.sans; pret(etapes[i]).catch(() => {}); if (ouvert) dire(m.aide); };
    const noter = v => {
      const e = etapes[i]; lu[e] = v; navigator.vibrate?.(60); if (++i >= etapes.length) return finir();
      choix = true; $('h2').textContent = 'Code-barres lu'; dire(v); $('.cadre').hidden = $('.scan-bas').hidden = true; $('.choix').hidden = false;
      trouve.hidden = false; trouve.textContent = 'Recherche du produit…'; surCode(v).then(t => { trouve.textContent = t; });
    };
    $('.versdate').onclick = () => { choix = false; $('.cadre').hidden = $('.scan-bas').hidden = false; $('.choix').hidden = true; etape(); if (!ouvrierPret && ouvert) dire('Préparation du lecteur…'); }; $('.complete').onclick = () => finir();
    $('.torche').onclick = () => { const b = $('.torche'), on = b.getAttribute('aria-pressed') !== 'true'; flux.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }).then(() => b.setAttribute('aria-pressed', on)).catch(() => { b.hidden = true; }); };
    const annuler = () => { lu.annule = true; finir(); };
    $('.sans').onclick = finir; $('.scan-x').onclick = annuler; $('.scan-x').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') annuler(); }; d.oncancel = e => { e.preventDefault(); annuler(); };
    document.addEventListener('visibilitychange', cache); addEventListener('hashchange', finir); etape();
    const dessine = (src, x, y, l, h, max, agrandir) => { const k = agrandir ? max / l : Math.min(1, max / l); toile.width = Math.round(l * k); toile.height = Math.round(h * k); ctx.drawImage(src, x, y, l, h, 0, 0, toile.width, toile.height); };
    $('input').onclick = () => { enPhoto = true; }; $('input').oncancel = () => { enPhoto = false; };
    $('input').onchange = async e => { // solution de secours : une photo prise avec l'appli photo
      const f = e.target.files[0]; e.target.value = ''; if (!f) { enPhoto = false; return; } dire('Lecture de la photo…');
      try {
        const lire = await pret(etapes[i]), im = await createImageBitmap(f); let v;
        for (const part of etapes[i] === 'date' ? [1, .6, .35] : [1, .6, .35]) for (let n = 0; n < 4 && !v && !fini; n++) { const l = im.width * part, h = im.height * part; dessine(im, (im.width - l) / 2, (im.height - h) / 2, l, h, n === 2 && etapes[i] === 'code' ? 700 : 1600); const x = await lire(toile, n); if (x) { lus[x] = (lus[x] ?? 0) + 1; if (lus[x] > (etapes[i] === 'code' ? 1 : 0)) v = x; } }
        v ??= Object.keys(lus)[0];
        im.close(); if (fini) return; if (v) noter(v); else dire(m.rate + ' Réessaie de plus près.');
      } catch { dire('Cette photo ne peut pas être lue. Réessaie.'); } finally { enPhoto = false; }
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Error('absent');
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
        if (fini) { s.getTracks().forEach(t => t.stop()); return; } flux = s; video.srcObject = s; await video.play(); regler(s.getVideoTracks()[0]); $('.torche').hidden = !s.getVideoTracks()[0].getCapabilities?.().torch;
      } catch (e) { if (!fini) dire(e?.name === 'NotAllowedError' ? 'L\'appareil photo est bloqué. Autorise-le dans les réglages du navigateur, ou prends une photo.' : 'L\'appareil photo ne s\'ouvre pas ici. Prends une photo à la place.'); return; }
      ouvert = true; dire('Préparation du lecteur…');
      while (!fini) {
        if (choix) { await new Promise(r => setTimeout(r, 100)); continue; }
        const e = i; let lire; try { lire = await pret(etapes[e]); } catch { dire('Le lecteur n\'a pas pu se charger. Vérifie ta connexion, puis réessaie.'); return; }
        if (fini) return; if (e !== i || choix) continue; if (etat.textContent === 'Préparation du lecteur…') { dire(m.aide); debut = Date.now(); }
        const L = video.videoWidth, H = video.videoHeight;
        if (L && !enPhoto && !document.hidden) { // ce qui est affiché (la vidéo est recadrée par object-fit: cover) : le cadre pour une date, tout l'écran pour un code-barres
          const k = Math.max(d.clientWidth / L, d.clientHeight / H), code = etapes[i] === 'code', l = Math.min(L, d.clientWidth * (code ? 1 : .88) / k), h = Math.min(H, (code ? d.clientHeight : d.clientWidth * .88 * m.haut * 1.15) / k);
          dessine(video, (L - l) / 2, (H - h) / 2, l, h, code && tour % 4 === 2 ? 700 : 1280);
          const v = await lire(toile, Date.now() - debut < 1500 ? tour++ % 3 : tour++).catch(() => null); if (fini) return; if (enPhoto || choix || e !== i) continue;
          if (v) { lus[v] = (lus[v] ?? 0) + 1; if (lus[v] > 1 && Object.entries(lus).every(([x, n]) => x === v || n < lus[v])) { noter(v); continue; } } // deux lectures identiques : une image floue peut donner un faux code
          if (!v && code && ouvrierPret && Date.now() - debut > 1500) { // une bande du cadre à la fois, de bas en haut
            const lc = d.clientWidth * .88 / k, hc = lc * m.haut, n = essai++, b = lc * (n % 2 ? .118 : .137), y = (H + hc) / 2 - b - (n * .382) % 1 * .7 * (hc - b);
            dessine(video, (L - lc) / 2, y, lc, b, n % 4 < 2 ? 950 : 800, true); const c = await lireChiffres(toile, n % 2 ? 2 : 1.5).catch(() => []); if (fini) return; if (enPhoto || choix || e !== i) continue;
            for (const x of c) chiffres.set(x, (chiffres.get(x) ?? 0) + 1);
            const [un, deux] = [...chiffres].sort((x, y) => y[1] - x[1]); if (un?.[1] >= 3 && un[1] - (deux?.[1] ?? 0) >= 2) { noter(un[0]); continue; } // lu 3 fois, nettement devant les autres
          }
          if (!v && Date.now() - debut > 10000) dire(m.lent);
        }
        await new Promise(r => setTimeout(r, 80));
      }
    })();
    if (etapes[1]) pret(etapes[1]).catch(() => {}); // le lecteur de date se prépare pendant l'étape du code
  });
}

// ---------- Photos : ticket de caisse et emballage ----------
let lecteurFr; // données françaises, pour les accents
const lecteurFrancais = () => lecteurFr ??= script('tesseract.min.js').then(() => window.Tesseract.createWorker('fra', 1, { workerPath: DOSSIER + 'worker.min.js', corePath: DOSSIER.slice(0, -1), langPath: DOSSIER.slice(0, -1), workerBlobURL: false })).catch(e => { lecteurFr = null; throw e; });
const enToile = (im, l, agrandir) => { const k = Math.min(agrandir ? 2 : 1, l / im.width, Math.sqrt(6e6 / (im.width * im.height))), t = document.createElement('canvas'); t.width = Math.round(im.width * k); t.height = Math.round(im.height * k); const c = t.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, t.width, t.height); return t; };
// Essaie plusieurs traitements jusqu'à ce que juger(texte) renvoie 1, et garde le meilleur texte.
export async function lirePhotoTicket(fichier, juger, dire = () => {}) {
  const im = await createImageBitmap(fichier), o = await lecteurFrancais(); let mieux = { note: -1, texte: '' };
  try { for (const [i, [l, part, gain, base, mode]] of [[1600, 24, 2.2, 205, '4'], [1200, 16, 1.8, 200, '6'], [2000, 30, 2.6, 215, '6']].entries()) {
    dire(i); const t = enToile(im, l, true); egaliser(t, part, gain, base); await o.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '1' });
    const texte = (await o.recognize(t)).data.text, note = juger(texte); if (note > mieux.note) mieux = { note, texte }; if (note >= 1) break;
  } } finally { im.close(); } return mieux.texte;
}
const tourner = (t, sens) => { const r = document.createElement('canvas'), c = r.getContext('2d', { willReadFrequently: true }); r.width = t.height; r.height = t.width; c.translate(r.width / 2, r.height / 2); c.rotate(sens * Math.PI / 180); c.drawImage(t, -t.width / 2, -t.height / 2); return r; };
// Code-barres s'il est visible, sinon les mots de l'emballage avec leur taille.
export async function lirePhotoProduit(fichier, dire = () => {}) {
  const im = await createImageBitmap(fichier);
  try {
    dire('code'); const lire = await lecteurCode(), vus = {};
    for (const part of [1, .6]) for (let n = 0; n < 4; n++) { const t = document.createElement('canvas'), l = im.width * part, h = im.height * part, k = Math.min(1, (n === 2 ? 900 : 1600) / l); t.width = Math.round(l * k); t.height = Math.round(h * k); t.getContext('2d', { willReadFrequently: true }).drawImage(im, (im.width - l) / 2, (im.height - h) / 2, l, h, 0, 0, t.width, t.height); const c = await lire(t, n).catch(() => null); if (c && (vus[c] = (vus[c] ?? 0) + 1) > 1) return { code: c }; }
    dire('texte'); const o = await lecteurFrancais(); let mots = [], texte = ''; await o.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '0' });
    // Petites images : les très grands titres ne se lisent qu'une fois réduits. Sens suivants : objet photographié couché.
    for (const sens of [0, 90, 270]) {
      const m = [];
      for (const [l, egal] of sens ? [[1000, true], [500, false]] : [[1300, false], [1000, true], [550, false], [500, true]]) {
        let t = enToile(im, l * (sens ? im.width / im.height : 1), true); if (sens) t = tourner(t, sens); if (egal) egaliser(t, 8, 1.8, 150);
        const { data } = await o.recognize(t, {}, { text: true, blocks: true }); texte += data.text + '\n';
        for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const g of p.lines) for (const w of g.words) m.push({ texte: w.text, sur: w.confidence, haut: (w.bbox.y1 - w.bbox.y0) / Math.max(t.width, t.height) });
      }
      const force = l => l.filter(w => w.sur > 70 && /\p{L}{4,}/u.test(w.texte)).reduce((a, w) => a + w.texte.length, 0); if (force(m) > force(mots)) mots = m; if (force(mots) > 24) break;
    }
    return { mots, texte };
  } finally { im.close(); }
}
