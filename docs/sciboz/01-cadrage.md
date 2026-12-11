# TEAM SCIBOZ · Générateur de posts Instagram (/sciboz/studio/)

Statut : proposition du 09.12.2026, à valider par Nicolas. Aucun code écrit. Source de vérité visuelle et éditoriale : les instructions du projet Claude dédié (stockées dans Supabase, pas dans le repo) et la charte `.pptx`.

## Périmètre

Outil privé, pas un site public : on saisit un événement, on choisit un gabarit, on obtient un PNG 1080 × 1350 (ou 1080 × 1920 pour une story) et une légende prête à copier. Le site web Team Sciboz du chapitre « Site web » des instructions est hors périmètre.

Même domaine et même projet Supabase que Vinicellar, mais **session d'auth séparée** (`storageKey` propre, page de connexion propre) et accès restreint : un compte Team Sciboz « exclusif » n'a accès ni aux caves, ni aux recettes, ni à Eureka (voir `supabase/sciboz-restriction.sql`). Identité propre : ne jamais importer `assets/css/app.css` ni `core.js` (même règle que `/recettes/`).

## Architecture

1. **Pages** : `sciboz/studio/index.html` + `sciboz/studio/p-index.js` (formulaire, aperçu, export). Aucun build, JS vanilla.
2. **Gabarits** : un fichier JS par gabarit dans `sciboz/studio/gabarits/`, fonction `(données) => nœud DOM 1080 × 1350`. Quatre en V1, ceux des instructions : Résultat, Portrait joueur, Programme/annonce, Partenaire. Les trois visuels de référence (planning, lancement de saison avec et sans partenaires, premier entraînement) sont des variantes de « Programme/annonce » sur fond glace ou bleu.
3. **Export PNG** dans le navigateur (HTML → canvas), polices chargées avant rendu. Pas de rendu serveur.
4. **Légende** : edge function `sciboz-caption` (Gemini, clé `GEMINI_API_KEY`, journal `ai_calls` kind = `sciboz-caption`, limite quotidienne, modèle de repli, comme `sommelier`). Prompt système lu en base (chapitres 1, 5 et « Instagram » des instructions, sans réécriture). Accès réservé aux membres Sciboz.
5. **Données privées dans Supabase, code dans GitHub.** Le repo ne contient que du code et les assets de marque publics (logos, roues). Tout le reste est en base, tables `sciboz_*`, RLS activée dès la création, droits sur le modèle de `supabase/sharing.sql` :
   - `sciboz_config(key, value jsonb)` : instructions/prompt, effectif et encadrement, contacts.
   - `sciboz_members(user_id, role)` : qui accède (`owner`, `member`) ; fonction `is_sciboz_member()`.
   - `sciboz_posts` : historique (gabarit, données saisies, légende, motif utilisé pour alterner).
   - Bucket Storage privé `sciboz` : logos partenaires et photos des joueurs, URL signées.
   Le script `supabase/sciboz.sql` sera écrit par `supabase-dev` ; aucune migration n'est appliquée sans ton accord.

## Tokens (extraits de la charte)

`--ts-bleu #1D2B4E`, `--ts-blanc #FFFFFF`, `--ts-glace #EEF1F5`, `--ts-acier #A9B0BA`, `--ts-ardoise #4E5970`, `--ts-rouge #CE1327` (signature uniquement, ≤ 5 %). Typographie : Gotham Bold 700 / Book 400, repli Montserrat 400 / 700. Marges ≥ 72 px, monogramme TS ~100 px sur chaque visuel.

## Règles de la charte appliquées dans le code, pas seulement dans le prompt

- Le gabarit choisit lui-même le logo selon le fond (blanc → bleu, bleu → blanc) ; l'utilisateur ne peut pas recolorer ni recadrer.
- Une seule roue par composition, toujours tronquée (25 à 50 % hors cadre), aucun texte dessus. Maison (cercles 1 px) en motif de fond. Le choix du motif alterne par défaut selon les posts précédents (principe « varier les motifs »).
- Rouge interdit sauf segment du logo. Les chiffres (score des victoires et défaites compris) sont en blanc plein sur bleu, jamais en rouge (consigne du 11.12.2026).
- Champ manquant = `[À COMPLÉTER : …]` affiché dans l'aperçu, et **export bloqué** tant qu'il en reste. Aucune donnée inventée par la légende : l'edge function ne reçoit que les champs saisis.
- Typographie française automatique : espaces insécables avant `: ; ! ?`, `7–4`, `2026–2027`, `Prénom NOM`.
- Légende : 1re ligne = info clé, 2 à 4 lignes, puis `#roadto2030 #teamsciboz #curling #curlingfrance`, 0 à 2 emoji.

## Assets déjà rangés dans `sciboz/assets/`

`logo-complet-bleu.png`, `logo-complet-blanc-transparent.png`, `logo-simple-bleu-transparent.png`, `logo-simple-blanc-transparent.png`, `roue-acier.png`, `roue-bleu.png`, `roue-blanc.png`, extraits du `.pptx` sans modification.

## Points à trancher avant d'écrire du code

1. **Licence Gotham.** Gotham est une police commerciale. Ce dépôt sert un site public (GitHub Pages) : y committer les `.ttf`/`.otf` revient à les redistribuer. Recommandation : ne pas les committer, servir Montserrat (repli prévu par la charte) sur le site, et réserver Gotham à un export local si tu as une licence web. À confirmer avec ta licence.
2. **Logos partenaires.** Borini et Alpiren sont arrivés comme images collées dans le chat, pas comme fichiers : je ne peux pas les copier dans le repo. Il faut des fichiers PNG (idéalement SVG) de chaque partenaire, y compris Asham et COM (visibles sur le planning), et une version fond sombre si elle existe.
3. **Incohérences dans les visuels fournis.**
   - Le visuel « Premier entraînement » porte un tiret blanc et un tiret rouge devant le hashtag : lecture bleu-blanc-rouge, que les instructions interdisent (marqueur tricolore). Je ne le reproduis pas, sauf demande contraire.
   - Le planning écrit `2026-2027` avec un trait d'union ; les instructions imposent `2026–2027`.
   - Le hashtag est en minuscules gras sur le planning, en capitales espacées sur les autres : je retiens les capitales espacées, majoritaires.
4. **Accès** : toi seul, ou aussi les équipiers (dans ce cas, une table `sciboz_members` avec RLS plutôt qu'un secret) ?

## Exécution (après validation)

1. Coordinateur : `docs/sciboz/systeme-visuel.md` et contrat JSON des gabarits.
2. `front-dev` : page, 4 gabarits, export PNG.
3. `supabase-dev` : `sciboz-caption`.
4. `ui-reviewer` : captures Playwright des gabarits comparées aux 4 visuels de référence. Test Safari iOS de l'export à faire à la main.

Branche `claude/nifty-hypatia-zxvy4v`. Rien ne part vers `main` sans accord.
