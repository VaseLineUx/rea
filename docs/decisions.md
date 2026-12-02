# Journal des décisions

Chaque décision non précisée par le cahier des charges, avec sa raison (une ligne).

| # | Date | Décision | Pourquoi |
|---|------|----------|----------|
| 1 | 2026-12-02 | Moteur : **TypeScript + Vite + PixiJS** (version navigateur prévue par le cahier des charges) au lieu de Godot. | Choix du commanditaire : jouable et testable automatiquement dans le cloud, déployable en site statique. |
| 2 | 2026-12-02 | Panneaux d'interface en **DOM/CSS**, carte en **PixiJS** (fond peint en Canvas 2D + couche animée WebGL). | Le texte DOM est net, accessible (lecteurs d'écran, taille réglable) et traduisible ; Pixi garde l'animation fluide. |
| 3 | 2026-12-02 | 5 villes de l'étape 1 : **Paris, Rouen, Bruges, Gand, Anvers**. | Toutes reliées par la route, distances variées (50 à 290 km), spécialités complémentaires. |
| 4 | 2026-12-02 | 8 marchandises : blé, sel, hareng, laine, bière, drap, vin, épices. | Deux chaînes de production (laine → drap, blé → bière), un produit de luxe, deux périssables. |
| 5 | 2026-12-02 | Départ le **2 février 1350** (Chandeleur), calendrier **julien**, Pâques calculée (Meeus). | Le carême commence 8 jours plus tard : la première occasion (hareng) se voit dans les nouvelles. |
| 6 | 2026-12-02 | Prix : `base × (stock/idéal)^-0,9`, borné à [0,35 ; 3] × base. Consommation proportionnelle au stock. | Courbe douce, équilibre stable, pas de saut ; chaque ville converge vers son propre niveau de prix. |
| 7 | 2026-12-02 | Achat à +4 %, vente à −4 % moins la taxe ; les lots se cotent unité par unité. | Garantit qu'aucune boucle achat-revente dans une même ville ne rapporte (testé). |
| 8 | 2026-12-02 | **Commerce de fond** : les marchands invisibles rapprochent les prix de deux villes reliées dès que l'écart dépasse `0,85 + 0,0015 × km`. | Sans lui, Anvers → Gand rapportait 100 % en 3 jours ; c'est aussi le « monde qui vit » avant les rivaux IA (étape 2). |
| 9 | 2026-12-02 | Le **conseiller** réserve les frais de route et propose la quantité qui rapporte le plus (rendements décroissants). | La simulation d'équilibrage montrait des joueurs ruinés en suivant un conseil « tout acheter ». |
| 10 | 2026-12-02 | Nourriture payée **seulement en voyage** ; en ville, « Attendre » est gratuit et « Travailler » rapporte 4 écus/jour. | Empêche tout blocage définitif sans argent (pilier : pas de malheur imprévisible). |
| 11 | 2026-12-02 | Un événement de voyage n'est tiré que si au moins un de ses choix est jouable. | Bug bloquant trouvé par la simulation (douanier avec charrette vide). |
| 12 | 2026-12-02 | Chaque choix d'événement affiche ses probabilités et effets, générés depuis les données. | Pilier 2 : le risque est toujours choisi ; aucun texte de risque à maintenir à la main. |
| 13 | 2026-12-02 | Le risque d'incident d'une route = `3 % + 3 % × danger` par jour, affiché en % par jour et sur tout le trajet. | Lisible et vérifiable par le joueur. |
| 14 | 2026-12-02 | Brouillard d'information : connaissances initiales de chaque ville vieilles de 8 à 30 jours ; l'historique des prix **local** est public. | On peut comparer dès le départ, mais l'âge de l'information compte. |
| 15 | 2026-12-02 | Denrées périssables : la pourriture garde le coût total (le coût moyen monte), en unités entières. | La perte se voit au moment de vendre, sans fractions d'unités à l'écran. |
| 16 | 2026-12-02 | Sauvegarde auto à chaque arrivée **et** après les actions en ville / à la fermeture de la page. | Les tests de jeu ont montré qu'un rechargement faisait perdre les ventes faites après l'arrivée. |
| 17 | 2026-12-02 | Debug : **F12** (et **Ctrl+Maj+D** si le navigateur garde F12 pour ses outils). | F12 est réservé aux outils de développement dans certains navigateurs. |
| 18 | 2026-12-02 | Sons et musique **100 % synthétisés** en WebAudio (luth Karplus-Strong en mode dorien, bourdon de vièle). | Aucun asset sous droits ; musique adaptative (ville / voyage / événement) dès l'étape 1. |
| 19 | 2026-12-02 | Localisation en **CSV** (`key,fr,…`) ; les données référencent des clés (`good.sel`, `city.bruges`). | Ajouter une langue = ajouter une colonne ; un mod peut fournir ses propres textes. |
| 20 | 2026-12-02 | Mods : `public/mods/manifest.json` + `data.json` fusionné par `id` ; refusés si la validation échoue. | Un non-programmeur peut ajouter une ville sans casser le jeu. |
| 21 | 2026-12-02 | Vues de ville en **SVG génératif** (silhouette, saison, bannières selon la prospérité) pour l'étape 1. | Les scènes 2.5D peintes à la main sont prévues à l'étape 8 ; on garde l'idée « la prospérité se voit ». |
