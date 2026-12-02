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
