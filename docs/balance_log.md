# Journal d'équilibrage

Toutes les valeurs sont dans `game/data/balance.json` (et `cities.json` pour les marchés).
Outil : `npm run balance -- --games 300 --years 5` (rapport dans `tools/out/balance_report.md`).

## 2026-12-02 — Vertical Slice 0

| Paramètre | Avant | Après | Raison |
|---|---|---|---|
| `economy.backgroundTrade` | — | rate 0,05, bande 0,30 + 0,001/km | Les villes voisines avaient des écarts de ×1,5 à ×2 : Anvers → Gand (sel) rapportait ~100 % en 3 jours. |
| `backgroundTrade.rate` | 0,05 | 0,15 | Trop lent : les écarts dépassaient encore la bande en moyenne annuelle. |
| `backgroundTrade.bandBase` | 0,30 | 0,50 → 0,65 → **0,85** | Avec 0,30, les frais (écart 8 %, taxe 3–5 %, nourriture) mangeaient tout : marge réalisée médiane 8 %, fortune médiane bloquée. |
| `backgroundTrade.bandPerKm` | 0,001 | **0,0015** | Les longues routes doivent payer davantage (jours de nourriture, danger, pourriture). |
| Conseiller | quantité max | quantité optimale, frais de route réservés | Le « tout acheter » laissait le joueur sans de quoi partir (voir décision 9). |

### Résultats (300 parties × 5 ans, IA « meilleure affaire connue »)

| | p10 | médiane | p90 |
|---|---:|---:|---:|
| Fortune à 1 an | 1 604 | 2 263 | 2 979 |
| Fortune à 5 ans | 4 154 | 5 986 | 7 904 |

- Charrette à cheval : médiane jour 26 (≈ 4 étapes) · Chariot : médiane jour 146 (≈ 29 étapes).
- Meilleures routes : marge médiane 16–23 %, pointes à 30–50 % (carême, foires, chocs d'offre). Aucune route > 150 % sans risque.
- Toutes les marchandises sont échangées ; les épices restent rares (luxe, peu de volume) — c'est voulu.
- À surveiller à l'étape 2 : la fortune croît encore à 5 ans sans frais fixes ; les comptoirs, salaires et taxes (15–30 % des revenus) viendront la freiner.

## 2026-12-03 — Étape 2 : le monde (37 villes, 27 marchandises, rivaux)

Les marchés sont désormais calculés (décision 24) ; les réglages portent sur les formules, pas ville par ville.

| Paramètre | Avant | Après | Raison |
|---|---|---|---|
| `economy.priceCeiling` | 3,0 | **4,0** | Avec 37 villes, 21 % des prix touchaient le plafond : les écarts lointains (épices à Bergen) étaient écrasés. |
| `economy.derive.localShare` | — | base 0,5 · artisanal 0,25 · luxe 0 · rare 0 | Chaque ville produit une part de ses besoins courants ; sans cela le blé manquait partout sauf dans 4 villes. |
| `economy.consRatioMax` / `surplusLoss` | — | 1,3 / 0,1 au-delà de 2× l'idéal | La consommation ne s'emballe plus quand les prix s'effondrent ; les surplus se perdent (pourriture, contrebande). |
| `backgroundTrade.bandBase` | 0,85 | 0,2 → **0,6** | 0,2 : fortune médiane 178 écus à 1 an, marge médiane 9 %. 0,6 : 1 966 écus, 16 %. |
| `backgroundTrade.bandPerKm` | 0,0015 | **0,001** × type (terre 1, fleuve 0,5, mer 0,3) | L'eau coûte moins cher au kilomètre ; le fret est payé à part. |
| `backgroundTrade.valueMin/Max` | — | 0,35 / 1,6 (√(10 × poids / prix)) | Les épices voyagent sur de plus longues distances que le blé pour le même écart de prix. |
| Débit du commerce de fond | × min(idéaux) | **× max(idéaux)** | Voir décision 39 : laine Londres → Gand 136 % → 74 %, prix au plafond 2 % → 0 %. |
| `rivals.lossPerDanger`, `houseCostRate` | — | 0,035 / 0,002 par jour au-delà de 1 500 | Aucune maison ne faisait faillite (0/420). Maintenant ~6 faillites par partie de 5 ans (14 maisons). |
| IA d'équilibrage | — | revend son cheval à sec ; achète un véhicule avec 150 de réserve | 1 partie sur 10 restait bloquée à 150 écus (un cheval à nourrir, plus de fonds) : défaut de l'IA, pas du jeu (le joueur peut revendre à l'écurie). |

### Résultats (60 parties × 5 ans, ville de départ tirée au hasard parmi les 37)

| | p10 | médiane | p90 |
|---|---:|---:|---:|
| Fortune à 1 an | 873 | 2 720 | 6 181 |
| Fortune à 5 ans | 7 614 | 16 607 | 23 435 |

- Charrette à cheval : médiane jour 71 (≈ 11 étapes) · Chariot : médiane jour 221 (≈ 37 étapes).
- Marge médiane de tous les voyages : 19 %. Routes phares : laine Londres → Gand 73 % (2 étapes dont une en mer, danger 2),
  laine Rouen → Florence 54 %, épices Florence → Paris 36 % (danger 5). Aucune route > 150 % sans risque.
- Prix sur un an : 0 % au plafond, 0 % au plancher ; médianes entre 1,0 et 1,8 × le prix de base.
- Rivaux : fortune médiane 3 271 écus après 5 ans, ~6 faillites par partie.
- Parties les plus pauvres : départs d'Orient (Constantinople, Caffa) ou d'Italie du Sud, ruinées par des voyages en mer lointains : risque voulu.
- À surveiller :
  - la fortune à 5 ans croît plus vite qu'à l'étape 1 (monde plus riche, plus de routes) ; les frais fixes des comptoirs,
    salaires et navires (étapes 3–4) devront la ramener vers 8 000–12 000 ;
  - safran et encens ne sont jamais achetés par l'IA, ambre, sucre et verre presque jamais : biens de capital, ils prendront
    leur place avec les navires et le crédit.
