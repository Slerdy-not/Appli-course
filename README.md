# Appli course

Liste de course, frigo avec dates de péremption, prix par magasin, recettes et dépenses, partagés par foyer.

- `docs/` : le site (sans étape de construction), publié par GitHub Pages.
- `docs/scan.js` et `docs/lecteurs/` : scan du code-barres et de la date, faits sur le téléphone. Seul le numéro du code-barres part vers Open Food Facts, puis Open Prices s'il y est inconnu. Après un changement dans `lecteurs/`, augmenter `V` dans `docs/sw.js`.
- `docs/catalogue.js` : recherche de produits par enseigne (Open Food Facts) et prix relevés par des bénévoles (Open Prices) dans une zone (région parisienne, ou position arrondie à 1 km), licence ODbL.
- `docs/lecture.js` : comprend le texte lu sur un ticket de caisse ou un emballage (sans affichage). Les photos restent sur le téléphone ; pour un emballage, quelques mots lus partent vers Open Food Facts. Tests : `tests/photos.mjs`.
- `docs/assistant.js` : assistant à règles simples, sans IA. Phrases comprises : `tests/assistant.mjs` ; écran : `tests/chat.mjs`.
- `supabase/schema.sql` : la base et ses règles d'accès, à exécuter une fois sur un projet neuf.
- `tests/` : `npm ci`, puis `bash base-locale.sh` avant `node securite.mjs` ou `node parcours.mjs` ; `node unites.mjs` seul.

`docs/config.js` ne contient que l'adresse et la clé « publishable », faites pour être publiques. Ne jamais y mettre une clé secrète.
