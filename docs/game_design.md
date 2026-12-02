# Le Marchand — Résumé de design

> Document de référence, 2 pages. Le détail vit dans les données (`game/data/`) et dans `docs/decisions.md`.

## Pitch
1350. La Peste noire vient de passer. Tu as une charrette, 250 écus et un nom que personne ne connaît.
En trois générations, ta famille prêtera de l'argent aux rois.

## Les 5 piliers (filtre de chaque fonctionnalité)
| # | Pilier | Ce que ça veut dire concrètement |
|---|--------|----------------------------------|
| 1 | Une économie qu'on peut lire | Chaque prix a une explication en infobulle (stock, saison, foire, pénurie). L'impact d'un achat se voit **avant** de valider. |
| 2 | Un risque qu'on choisit | Chaque route affiche son niveau de danger. Chaque choix d'événement affiche ses probabilités. Les grands malheurs sont annoncés par des rumeurs. |
| 3 | Un monde qui vit | Toutes les villes produisent, consomment et réagissent chaque jour, vues ou non. |
| 4 | Une progression visible | Charrette à bras → charrette à cheval → chariot → navire → comptoir. Chaque palier change l'écran. |
| 5 | Une authenticité historique | Vraies villes, vraies marchandises, vraies routes, dates réelles (carême, foires). Textes courts. |

## Les boucles
- **Base (2–5 min)** : arriver → lire marché et nouvelles → vendre → acheter → choisir une route → voyager (événements) → arriver.
- **Moyenne (30–60 min)** : ouvrir une route rentable → comptoir → facteur → automatiser → nouveau marché.
- **Longue (10–40 h)** : guilde → privilèges → dynastie → financer des princes → politique → héritier.
- **Fins** : Fortune, Politique (bourgmestre / doge), Dynastie (3 générations en 1450), Bac à sable.

## L'économie (cœur du jeu)
- **Modèle par ville et par marchandise** : `stock`, `production/jour`, `consommation/jour`, `stock idéal`.
- **Prix de référence** : `P = base × clamp((stock / idéal)^-élasticité, plancher, plafond)` — courbe douce, sans saut.
- **Achat et vente** : on achète au-dessus du prix de référence et on vend en dessous (écart du marché + taxe de la ville).
  Chaque unité déplace le stock, donc le prix : le coût d'un lot est la somme des prix unitaires successifs.
  Conséquence voulue : **acheter puis revendre au même endroit fait toujours perdre de l'argent**.
- **Chaînes** : une recette (ex. laine → drap) consomme le stock d'entrée. Une pénurie d'entrée réduit la production,
  le stock de sortie baisse lentement, et le prix monte avec plusieurs semaines de retard.
- **Saisons et calendrier** : multiplicateurs de production et de consommation (récolte d'automne, carême, foires).
- **Bruit déterministe** : petits aléas quotidiens tirés d'un RNG à graine.
- **Brouillard d'information** : le joueur ne voit que les prix relevés lors de sa visite (ou par nouvelles), avec leur âge.

## Le transport et le voyage
- Les routes sont des arêtes avec : type (terre / fleuve / mer), distance, péage, danger (0–5).
- Durée = distance / vitesse du véhicule (± terrain, saison). Coût = entretien/jour + péage.
- Les denrées périssables se gâtent pendant le voyage (taux/jour affiché).
- **Événements de voyage** : tirés selon le danger de la route ; 2 à 4 choix ; chaque choix affiche
  coût certain et probabilités. Certains choix demandent une condition (argent, véhicule, cargaison).

## Progression (étape 1)
- Véhicules achetables : charrette à bras (départ) → charrette à cheval → chariot.
- Paliers de fortune affichés en jalons (« Premier cheval », « 1000 écus »…).

## Architecture
- `game/core` : horloge, RNG à graine, bus d'événements, sauvegarde/migration, localisation, chargeur de données + mods.
- `game/sim` : économie et monde, **aucune dépendance à l'affichage**. Tourne sous Node pour les tests et l'équilibrage.
- `game/gameplay` : joueur, commerce, voyage, événements de voyage, conseiller.
- `game/ui` : DOM pour les panneaux (texte net, accessibilité), PixiJS pour la carte-portulan animée.
- `game/audio` : sons synthétisés en WebAudio (aucun fichier sous droits), musique générative de luth.
- `game/data` : JSON (villes, marchandises, routes, véhicules, événements, équilibrage). `public/mods/` peut surcharger.

## Plan de production
1. **Vertical Slice 0** : 5 villes, 8 marchandises, prix simulés, voyage terrestre avec événements, marché, sauvegarde. ← *en cours*
2. Le monde : 30 villes, 24 marchandises, fleuves et mers, rivaux IA.
3. Le voyage : navires, convois, 40 événements, combats tactiques, escorte.
4. La progression : réputation, guildes, factions, contrats, banques.
5. L'empire : comptoirs, ateliers, facteurs, routes automatiques, graphiques.
6. La dynastie : compétences, traits, famille, succession.
7. L'histoire : campagne en 5 actes, 15 personnages, 80 événements.
8. Le polish : DA finale, animations, musique adaptative, tutoriel, accessibilité, succès.
9. La sortie : équilibrage sur 1000 parties, menus complets, exports.
