# Mods

1. Crée un dossier `public/mods/<mon_mod>/` avec :
   - `data.json` : listes à ajouter ou remplacer (par `id`) : `goods`, `cities`, `routes`, `vehicles`, `recipes`, `events`, `milestones`, `rivals`, et `balance` (fusion profonde).
   - `strings.csv` (facultatif) : mêmes colonnes que `game/localization/strings.csv`.
2. Ajoute `"<mon_mod>"` à la liste `mods` de `manifest.json`.
3. Au démarrage, les données fusionnées sont vérifiées ; si elles sont incohérentes, le mod est refusé (voir la console).

Exemple : `example_paris_foire/` (non activé) rend le carême encore plus gourmand en hareng.

## Ajouter une ville

Une ville n'a pas besoin de chiffres de production : on dit ce qu'elle produit (niveau 1 à 3) et ce qu'elle demande
plus que la normale (multiplicateur). Le jeu calcule le reste à partir de la population et garde le monde équilibré.

```json
{
  "cities": [{
    "id": "bourges", "lon": 2.4, "lat": 47.08, "population": 15000, "region": "france", "faction": "france",
    "tax": 0.04, "port": false, "landmark": "spire", "fairs": [],
    "produces": { "laine": 1, "drap": 1 }, "demands": { "epices": 1.2 }, "recipes": []
  }],
  "routes": [{ "id": "paris-bourges", "a": "paris", "b": "bourges", "type": "land", "km": 240, "toll": 4,
    "danger": 1, "terrain": "plaine", "path": [] }]
}
```

Textes à fournir dans `strings.csv` : `city.bourges`, `origin.bourges`. Routes : `type` vaut `land`, `river`
(avec `"downstream": "a"` ou `"b"`) ou `sea` (les deux villes doivent avoir `"port": true`, `"winterClosed": true` pour une mer gelée l'hiver).
