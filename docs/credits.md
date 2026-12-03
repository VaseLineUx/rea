# Crédits et licences

## Créé pour le projet
- Code, données, textes, icônes vectorielles, vues de ville SVG, carte-portulan (dessinée par le code).
- Effets sonores et musique : synthétisés en temps réel (WebAudio), aucun échantillon externe.

## Ressources externes
| Ressource | Auteur | Licence | Source |
|---|---|---|---|
| Police *Pirata One* | Rodrigo Fuenzalida, Nicolas Massi | SIL Open Font License 1.1 | Google Fonts, via le paquet npm `@fontsource/pirata-one` |
| Police *EB Garamond* | Georg Duffner, Octavio Pardo | SIL Open Font License 1.1 | Google Fonts, via `@fontsource/eb-garamond` |
| PixiJS 8 | PixiJS team | MIT | https://pixijs.com |
| Vite, Vitest, TypeScript, tsx | leurs auteurs | MIT / Apache-2.0 | npm |

## Données historiques
Positions des villes et des côtes approximées à la main d'après des cartes du domaine public.
Dates de foires et du carême : sources historiques générales (foire du Lendit, foire Saint-Romain, Saint-Bavon, foire de mai de Bruges).

## Étape 2
| Ressource | Auteur | Licence | Source |
|---|---|---|---|
| Traits de côte *Natural Earth* 1:50m | Natural Earth | Domaine public | https://www.naturalearthdata.com, via le paquet npm `world-atlas` (ISC) |
| `topojson-client` (outil de génération de la carte, non livré dans le jeu) | Mike Bostock | ISC | npm |

Les côtes sont simplifiées par `tools/build_map.ts` dans `game/data/geo.json`. Les fleuves, les noms latins, les routes
et les positions des villes sont tracés à la main pour le projet. Les maisons rivales portent les noms de familles marchandes
historiques du XIVᵉ siècle (Bardi, Peruzzi, Datini, Spinola, Veckinchusen…) ; leurs actions dans le jeu sont fictives.
