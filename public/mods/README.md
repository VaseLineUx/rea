# Mods

1. Crée un dossier `public/mods/<mon_mod>/` avec :
   - `data.json` : listes à ajouter ou remplacer (par `id`) : `goods`, `cities`, `routes`, `vehicles`, `recipes`, `events`, `milestones`, et `balance` (fusion profonde).
   - `strings.csv` (facultatif) : mêmes colonnes que `game/localization/strings.csv`.
2. Ajoute `"<mon_mod>"` à la liste `mods` de `manifest.json`.
3. Au démarrage, les données fusionnées sont vérifiées ; si elles sont incohérentes, le mod est refusé (voir la console).

Exemple : `example_paris_foire/` (non activé) rend le carême encore plus gourmand en hareng.
