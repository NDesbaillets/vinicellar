# TEAM SCIBOZ · Système visuel (extrait de la charte 2026–2027)

La charte `.pptx` et les instructions du projet Claude font foi ; ce fichier n'en retient que ce que le générateur applique.

```css
:root {
  --ts-bleu:    #1D2B4E; /* principal, valeur exacte des logos */
  --ts-blanc:   #FFFFFF;
  --ts-glace:   #EEF1F5; /* fond secondaire */
  --ts-acier:   #A9B0BA; /* filets */
  --ts-ardoise: #4E5970; /* texte secondaire sur fond clair */
  --ts-rouge:   #CE1327; /* signature : segment du logo, indicateur « en direct ». Jamais un chiffre : le score est en blanc (11.12.2026) */
  --ts-font: Gotham, "Gotham Book", Montserrat, "Helvetica Neue", Arial, sans-serif;
}
```

Proportions : 60 % bleu, 25 % blanc, 10 % glace, ≤ 5 % rouge. Rouge jamais en fond, titre, bouton, lien ni chiffre (le score d'une victoire ou d'une défaite est en blanc). Pas de dégradé, d'ombre décorative ni d'autre couleur. Texte sur bleu : blanc plein ; sur blanc ou glace : bleu ou ardoise.

## Typographie

Montserrat 700 (titres, noms de famille, chiffres) et 400 (texte, surtitres, légendes) ; Gotham n'est pas redistribué dans le repo. Titres en capitales Bold, interlettrage 0 à +2 %. Surtitres en capitales Book, +24 %, petite taille. Joueurs : `Prénom` Book + `NOM` Bold capitales. Interligne 1,5 à 1,65, texte à gauche.

## Logos (`sciboz/assets/`)

Taille modifiable, contenu jamais : pas de recadrage dans le dessin, de recoloration, d'ombre. Complet bleu : fond blanc uniquement (sur glace : `mix-blend-mode: multiply`). Complet blanc et monogramme blanc : fonds bleus. Monogramme TS : petits formats, ~100 px en coin sur chaque visuel Instagram. Zone de protection X = hauteur des lettres « SCIBOZ ». Les PNG ont une marge transparente : dimensionner le conteneur, ne pas recadrer le fichier.

## Éléments graphiques (un ou deux par composition)

- **Roue à aube** (`roue-acier`, `roue-bleu`, `roue-blanc`) : acier sur fond bleu ; bleu ou acier sur fond clair à 12–20 % d'opacité. Toujours tronquée : entre un quart et la moitié hors cadre. Une seule par composition, environ 25–35 % de la largeur. Aucun texte, logo ou monogramme ne la chevauche.
- **Marqueur roue** : roue entière, 20–40 px, à côté du hashtag, une seule par composition.
- **Maison** : cercles concentriques de la cible, filets de 1 px (blanc 10–22 % sur bleu, bleu 12 % sur clair), décadrés hors page, jamais remplis. Le texte peut les chevaucher.
- **Filet** : 1 px, sépare un titre de son contexte.

Varier les motifs d'un post à l'autre : roue, maison ou les deux, sans répéter la même combinaison sur plusieurs posts consécutifs.

## Interdits

Drapeau, bande ou marqueur bleu-blanc-rouge ; logo sur rouge ou sur photo chargée ; illustration dessinée à la place d'une photo (placeholder rayé gris clair avec légende monospace) ; donnée inventée (champ `[À COMPLÉTER : …]`).

## Instagram

Post 1080 × 1350, story 1080 × 1920, marges intérieures ≥ 72 px. Légende : 1re ligne = info clé, 2 à 4 lignes, hashtags en fin, 0 à 2 emoji.

## Compléments (fiche « Team Sciboz Assets », 10.12.2026)

- Bleu = Pantone 282 C. Le rouge est le « rouge Mulhouse » (#CE1327), 5 % au plus.
- Gotham Book 400 et Gotham Bold 700 sont sous licence : fiche privée, jamais dans le dépôt public (Montserrat en remplacement sur le web).
- Logo de la Ville de Mulhouse : uniquement dans un bloc « avec le soutien de », avec l'accord de la Ville. Pas de logo Ville dans le dépôt tant que cet accord n'est pas confirmé.
- Variantes carrées 1000 px des logos et fichier `ville-mulhouse-blanc-*.png` : cités par la fiche, absents du dépôt (seule la fiche HTML a été transmise, sans les images).
