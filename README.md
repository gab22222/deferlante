# Déferlante

Un jeu de surf en 3D à jouer d'un pouce dans Safari, sur iPhone : https://gab22222.github.io/deferlante/

## Jouer

- Glisser à droite : remonter la vague. À gauche : redescendre.
- Prendre de la vitesse en bas, puis remonter à fond : décoller.
- En l'air : glisser vers le bas pour un backflip, vers le haut pour un frontflip, sur les côtés pour tourner. Un petit coup suffit pour un salto ; en gardant le doigt appuyé, le surfeur en fait deux s'il en a le temps.
- Glisser vers le bas : freiner et laisser le tube rattraper le surfeur.

Au clavier : les flèches ou ZQSD, P ou Échap pour la pause, M pour couper le son.

## Fichiers

Rien à installer ni à compiler : la page se sert telle quelle (WebGL 2, sans bibliothèque).

- `index.html` : les écrans et leur mise en page
- `js/main.js` : démarrage, commandes, score affiché
- `js/game.js` : déroulement d'une session, figures, caméra
- `js/wave.js` : forme de la vague, commune à la physique et à l'image
- `js/water.js`, `js/sky.js`, `js/spray.js`, `js/trail.js`, `js/post.js`, `js/render.js` : le rendu
- `js/surfer.js` : le surfeur et sa planche
- `js/textures.js`, `js/audio.js` : textures et sons, calculés au chargement
- `assets/sky.webp` : ciel, nuages et îles, reconstitués à partir des rendus 3D d'origine (les nuages du côté qu'ils ne montrent pas sont calculés)
- `assets/surfer.json` : maillage du surfeur

Pour une mise à jour : changer aussi le numéro `?v=` partout dans `index.html`, sinon l'iPhone peut garder d'anciens fichiers quelques minutes.

Pour voir comment un téléphone s'en sort : ouvrir https://gab22222.github.io/deferlante/?mesure (images par seconde, pire délai, taille de l'image).

Pour l'essayer sur un ordinateur : lancer `python3 -m http.server` dans ce dossier, puis ouvrir http://localhost:8000

## Crédits

Corps du surfeur : maillage de base MakeHuman (CC0). Police : Kanit (Google Fonts).
