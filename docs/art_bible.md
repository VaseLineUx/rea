# Le Marchand — Bible artistique (1 page)

## Intention
**« Une carte de portulan vivante. »** Le joueur ouvre un document précieux du XIVᵉ siècle qui s'anime :
la mer ondule, les convois avancent, l'encre est vivante. Rien de criard, rien de « fantasy ».

## Palette (tokens CSS dans `game/ui/theme.css`)
| Rôle | Nom | Hex | Usage |
|------|-----|-----|-------|
| Terre claire | Vélin | `#E9D8B0` | fond des panneaux, terres |
| Terre | Ocre | `#C89B5A` | reliefs, bordures de terres |
| Terre sombre | Terre de Sienne | `#8A4B26` | contours, routes |
| Mer | Indigo profond | `#1E2A4A` | mers |
| Mer claire | Indigo de lavis | `#3A4C78` | vagues, rhumbs |
| Encre | Noir de fumée | `#2A2118` | texte principal |
| Accent 1 | Vermillon | `#B8322A` | villes, alertes, sceaux |
| Accent 2 | Or | `#C9A227` | argent, réussite, cadres enluminés |
| Positif | Vert-de-gris | `#3F7A5A` | gains (toujours doublé d'un signe « + » ou d'une flèche) |

Règle d'accessibilité : **aucune information par la couleur seule** (flèches ▲▼, signes +/−, mots).

## Typographie
- **Titres** : *Pirata One* (gothique lisible, OFL). Jamais pour les chiffres ni le texte courant.
- **Texte et chiffres** : *EB Garamond* (OFL), chiffres **tabulaires** (`font-variant-numeric: tabular-nums lining-nums`), alignés à droite.
- Tailles de base : 16 px texte, 13 px notes. Le réglage « taille du texte » (80–150 %) agit sur `--ui-scale`.

## La carte
- Mer indigo avec lignes de rhumbs (32 directions) depuis une ou plusieurs roses des vents dorées.
- Terres en vélin/ocre, côtes au trait sépia doublé d'un lavis plus clair.
- Villes : pastille vermillon + tour stylisée, nom en Pirata One. Ville actuelle : halo doré pulsant.
- Routes : pointillés sépia ; épaisseur selon l'importance ; couleur et motif selon le danger (couche « dangers »).
- Animations lentes (vagues, nuages) ; désactivables via « réduire les animations ».

## Les panneaux (UI)
- Feuille de vélin avec un liseré double (or + sépia) et une lettrine enluminée sur les titres de section.
- Boutons : cartouches de cuir sombre, texte vélin ; état survolé = liseré or ; désactivé = encre délavée.
- Tableaux : lignes séparées par un filet sépia fin, alternance très légère, en-têtes triables (▲▼).
- Infobulles : petite feuille de vélin, texte court, chiffres expliqués ligne par ligne.

## Retours visuels et sonores (« juice »)
| Action | Visuel | Son |
|--------|--------|-----|
| Vente | pièces qui volent vers la bourse | tintement de pièces |
| Achat | caisses qui glissent vers la charrette | pièces + bois |
| Départ | sceau de cire sur le registre | coup sourd du sceau |
| Voyage | convoi qui avance, poussière | roues et sabots |
| Événement | carte qui se déplie | coup de plume |
| Arrivée | cloches de la ville | cloche |

## Ton des textes
Court, vivant, un sourire en coin. Une ligne vaut mieux que trois. Jamais de cours d'histoire.

## Interdits
Pas de dégradés « néon », pas d'ombres portées modernes épaisses, pas de police fantasy illisible,
aucun asset sous droits. Toute ressource externe est notée dans `docs/credits.md`.
