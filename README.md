# Le Marchand

> 1350. Tu pars de rien avec une charrette et 250 écus. En trois générations, ta famille prêtera de l'argent aux rois.

Jeu de commerce médiéval (gestion / stratégie), en TypeScript + Vite + PixiJS, jouable dans le navigateur.
Design : [`docs/game_design.md`](docs/game_design.md) · Style : [`docs/art_bible.md`](docs/art_bible.md) ·
Décisions : [`docs/decisions.md`](docs/decisions.md) · Équilibrage : [`docs/balance_log.md`](docs/balance_log.md).

## Lancer le jeu

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # version statique dans dist/ (déployable telle quelle)
```

## Contrôles

| Touche | Action |
|---|---|
| M / V / N / E / J | Marché, Voyager, Nouvelles, Écurie, Journal |
| ↑ ↓ | Choisir une marchandise |
| ← → (Maj : ×10) | Quantité |
| Entrée | Valider l'achat ou la vente (Maj + clic : tout) |
| A / S | Mode achat / vente |
| C | Continuer un voyage en plusieurs étapes |
| + / − (molette, pincer, glisser) | Zoomer et déplacer la carte |
| Espace, 1 à 4 | Pause, vitesse ×1 ×2 ×4 ×8 pendant un voyage |
| 1 à 4 | Choix d'un événement |
| Échap | Menu (sauvegarder, charger, réglages) |
| F12 ou Ctrl+Maj+D, ou bouton ♛ | Mode admin (à activer dans Réglages → Mode admin, aussi sur téléphone) : argent, temps, téléportation, marchandises et véhicule gratuits, tous les prix, voyages sans événements, ruiner un rival, déclencher un événement |

## Outils

```bash
npm test                                       # tests (économie, déterminisme, sauvegardes, voyage, performance)
npm run validate                               # vérifie les données et les textes (mods compris)
npm run balance -- --games 1000 --years 5      # parties jouées par une IA → tools/out/balance_report.md
npx tsx tools/price_table.ts [graine]          # prix moyens de chaque ville sur un an
npx tsx tools/price_stats.ts [graine]          # prix au plafond/plancher, quantiles, bilan des rivaux
npx tsx tools/build_map.ts                     # régénère game/data/geo.json (côtes Natural Earth)
```

## Organisation

```
game/
  core/          horloge et calendrier julien, RNG à graine, bus d'événements, sauvegardes, localisation, données + mods
  sim/           économie, routes et saisons (routing.ts), maisons rivales (rivals.ts) — tourne sous Node
  gameplay/      joueur, commerce, voyage, événements, conseiller, jalons
  ui/            interface DOM, carte-portulan PixiJS, effets visuels, thème
  audio/         sons et musique synthétisés (WebAudio)
  data/          villes, marchandises, routes, véhicules, événements, équilibrage, géographie (JSON)
  localization/  strings.csv (une colonne par langue)
  tests/
docs/            design, bible artistique, décisions, équilibrage, crédits
tools/           simulation d'équilibrage, vérification des données
public/mods/     mods (voir public/mods/README.md)
```

Ajouter une ville : une entrée dans `game/data/cities.json` (ce qu'elle produit, niveau 1 à 3, et ce qu'elle
demande ; les chiffres du marché sont calculés), ses routes dans `routes.json`, ses textes dans `strings.csv`,
puis `npm run validate`. Exemple complet dans `public/mods/README.md`.

---

## Étape 1 — Vertical Slice 0 : bilan

**Fait**
- 5 villes (Paris, Rouen, Bruges, Gand, Anvers), 8 marchandises, 6 routes terrestres, 3 véhicules.
- Simulation des prix : stock, production, consommation, stock idéal ; courbe douce bornée ;
  chaînes laine → drap (Gand) et blé → bière (Bruges, Anvers) ; saisons (moisson, vendanges, tonte, pêche) ;
  carême calculé sur le calendrier julien ; 4 foires datées ; chocs d'offre lents ; commerce de fond entre villes.
- Marché : tableau triable, tendance sur 7 jours, meilleur prix connu ailleurs avec son âge,
  aperçu de l'impact avant de valider (« le prix passera de 52 à 41 »), infobulle « pourquoi ce prix ? »,
  historique sur 60 jours, curseur, ±1, ±10 (Maj), Max, raccourcis clavier.
- Conseiller : 3 bonnes affaires connues, quantité optimale, frais de route réservés (désactivable).
- Brouillard d'information : prix connus par visite ou nouvelles, avec leur âge.
- Voyage : durée, frais, danger affiché (points, mots, % de risque), pourriture des denrées,
  convoi animé, vitesses ×1 à ×8, pause ; 10 événements avec choix, probabilités et effets affichés.
- Sauvegardes : auto à chaque arrivée (et après les actions en ville), 10 emplacements, version + migrations.
- Jalons, journal filtrable, statistiques, nouvelles (carême, foires, pénuries).
- Carte-portulan animée, vues de ville selon la saison et la prospérité, sons et musique adaptative synthétisés.
- Réglages : taille du texte 80–150 %, volumes, réduction des animations, couche « dangers ». Mise en page jusqu'à 390 px de large.
- Mods par fichiers de données, validation automatique.

**Vérifié**
- 24 tests automatiques : aucun prix négatif sur 5 ans, aucune boucle achat-revente gagnante, déterminisme
  (même graine + mêmes actions = même état), aller-retour de sauvegarde, migration, voyage exact, absence de blocage.
- Performance : 40 villes × 24 marchandises × 365 jours simulés en ~0,2 s (cible < 2 s).
- Simulation d'équilibrage (300 parties × 5 ans) : fortune médiane 2 263 écus à 1 an, 5 986 à 5 ans,
  meilleures routes à 16–23 % de marge médiane (pointes 30–50 %), aucune route > 150 % sans risque.
- Parties jouées dans Chromium (dev et build de production) : aucune erreur console, aucun débordement de texte
  à 100 %, 150 % et sur téléphone.

**Reste à faire (étapes suivantes)**
- Étape 2 : faite (voir plus bas).
- Manette et changement des touches (étape 8), seconde langue, scènes de ville peintes, voix.

**Bugs connus**
- Aucun bug bloquant connu. La touche F12 peut être capturée par le navigateur : utiliser Ctrl+Maj+D.
- Le « 20 minutes de plaisir » ne peut être jugé que par un humain : c'est le test à faire maintenant.

**Comment tester**
1. `npm install && npm run dev`, ouvrir http://localhost:5173.
2. Nouvelle partie (Bruges conseillé), suivre le conseiller : acheter, onglet Voyager, Partir.
3. Pendant le voyage : ×8, répondre aux événements. À l'arrivée, vendre (onglet Marché).
4. Recharger la page : « Continuer » reprend la partie là où elle en était.

## Étape 2 — Le monde : bilan

**Fait**
- 37 villes de Bergen à Alexandrie, en 7 régions (Hanse, Empire, Flandres, France, Ibérie, Italie, Orient) :
  les 32 villes demandées (Beyrouth pour « Acre ou Beyrouth ») + Cologne, Bâle, Ratisbonne et Vienne comme
  relais du Rhin et du Danube, et Troyes (foires de Champagne).
- 27 marchandises en 4 rangs (base, artisanal, luxe, rare), chacune avec son poids, sa saison, sa pourriture
  et sa demande par région. Marchés calculés à partir de la population et de « ce que la ville produit »
  (décision 24), donc équilibrés d'office, mods compris.
- 82 routes : terre, fleuve (Rhin, Rhône, Seine, Danube ; plus rapide dans le sens du courant) et mer
  (fret payé au départ). Baltique et Bergen fermées de décembre à février ; mer et cols plus dangereux l'hiver.
  Événements propres à la mer (tempête, pirates, calme plat) et au fleuve (banc de sable).
- Voyages en plusieurs étapes : chemin le plus court qui évite les routes fermées, arrêt à chaque escale
  (vendre, acheter, changer d'avis), touche C pour continuer.
- Brouillard d'information : au départ on ne connaît que sa région ; en arrivant on apprend les prix des
  voisins, vieux du temps de trajet ; un courrier payant rapporte les prix d'une ville lointaine (âge affiché partout).
- 14 maisons rivales (Bardi, Datini, Veckinchusen, de la Pole…) : mêmes règles que le joueur (prix, taxes,
  frais, pertes en route), connaissance limitée, peuvent se ruiner et sont remplacées ; leurs fanions sont
  sur la carte et leurs achats dans les Nouvelles. Leurs achats font vraiment monter les prix.
- Carte : vraies côtes (Natural Earth), 22 fleuves, zoom (molette, pincer, boutons), déplacement, noms
  qui ne se chevauchent pas, routes fermées barrées, navire en mer et charrette sur terre.
- Interface : filtre par rang au marché, carte de voyage étape par étape, connaissances par région avec bouton courrier,
  nouvelle partie par région, 8 nouveaux monuments dans les vues de ville, 19 nouvelles icônes.
- Sauvegardes v2 : historique des prix compressé (< 250 Ko par partie), migration des parties de l'étape 1
  (le monde est reconstruit avec la même graine jusqu'au même jour).

**Vérifié**
- 40 tests automatiques (16 nouveaux : données, fleuve, hiver, fret, escales, événements de mer, brouillard,
  courrier, rivaux, déterminisme, compression, taille, migration).
- Performance : 40 villes × 27 marchandises × 365 jours avec rivaux en ~0,8 s (cible < 2 s).
- Prix : 0 % au plafond et au plancher sur un an (contre 21 % au plafond avant réglage, voir journal d’équilibrage).
- Équilibrage (60 parties × 5 ans) : fortune médiane 2 720 écus à 1 an, 16 607 à 5 ans ; marge médiane 19 % ; aucune route > 150 % sans risque.
- Parties jouées dans Chromium (bureau et téléphone 390 px) : aucune erreur console.

**Reste à faire**
- Étape 3 : navires et équipages propres au joueur (aujourd'hui on paie le fret).
- Danube au-delà de Vienne, routes caravanières vers l'Orient.
- Safran et encens ne sont jamais achetés par l’IA d’équilibrage, ambre, sucre et verre presque jamais : chers et lointains,
  ils demanderont des capitaux et des comptoirs (étapes suivantes).

**Bugs connus**
- Aucun bug bloquant connu.
- Sur un très petit écran, les noms de villes secondaires n'apparaissent qu'en zoomant (voulu, pour éviter les chevauchements).

**Comment tester**
1. `npm install && npm run dev`, nouvelle partie : choisir une région, puis une ville.
2. Onglet Voyager : cliquer une ville lointaine sur la carte, « Partir (N étapes) », puis C à chaque escale.
3. En hiver (décembre–février), essayer Lübeck → Visby : la route de mer est barrée.
4. Onglet Nouvelles : acheter un courrier pour Venise ; regarder les achats des maisons rivales.
5. Charger une sauvegarde de l'étape 1 : elle est convertie.

## Captures

| Écran titre | Marché et conseiller |
|---|---|
| ![Titre](docs/screenshots/titre.jpg) | ![Marché](docs/screenshots/marche.jpg) |
| **Choisir une route** | **Événement de voyage** |
| ![Voyager](docs/screenshots/voyager.jpg) | ![Événement](docs/screenshots/evenement.jpg) |
