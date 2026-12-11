# TEAM SCIBOZ · Contrat entre modules (V1)

Complète `01-cadrage.md`. Cet accord lie `supabase-dev` et `front-dev`. Toute entorse se pose à Nicolas.

## 1. Base de données : `supabase/sciboz.sql` (supabase-dev)

Script unique, idempotent (`if not exists`, `drop policy if exists`), même style que `supabase/sharing.sql`. **Écrit, jamais appliqué** : aucune migration ne s'exécute sans accord de Nicolas. Ne touche à aucune table ou fonction existante de la cave ou des recettes.

| Objet | Contrat |
|---|---|
| `sciboz_members` | `user_id uuid pk → auth.users on delete cascade`, `role text check in ('owner','member')`, `created_at`. RLS : un membre lit les lignes de la table ; seul un `owner` insère, modifie, supprime. |
| `is_sciboz_member()` / `is_sciboz_owner()` | `security definer`, `stable`, `set search_path = public`, sans argument, sur `auth.uid()`. |
| `sciboz_config` | `key text pk`, `value jsonb not null`, `updated_at`. Lecture : membres. Écriture : owner. Clés : `instructions` (`{"texte": "..."}`), `effectif` (liste de `{prenom, nom, poste, annees, profession}`), `encadrement`, `contacts`, `hashtags` (`["#roadto2030", ...]`). **Aucune valeur n'est insérée par le script** : les données privées sont saisies par Nicolas après coup. |
| `sciboz_posts` | `id uuid pk default gen_random_uuid()`, `user_id uuid default auth.uid()`, `gabarit text`, `format text check in ('post','story')`, `donnees jsonb`, `legende text`, `motif text check in ('roue','maison','roue+maison','aucun')`, `created_at`. Lecture : membres. Insert : membres, `user_id = auth.uid()`. Update/delete : auteur ou owner. |
| Bucket Storage `sciboz` | privé, 5 Mo max, `image/png`, `image/jpeg`, `image/webp`, `image/svg+xml`. Chemins : `partenaires/<slug>.<ext>`, `joueurs/<slug>.<ext>`, `photos/<uuid>.<ext>`. Lecture : membres. Écriture : membres. |
| `ai_calls` | inchangée ; la fonction y écrit `kind = 'sciboz-caption'`. |

## 2. Edge function `supabase/functions/sciboz-caption/index.ts` (supabase-dev)

Calquée sur `recipe-studio` et `sommelier` : CORS sur vinicellar.ch, JWT revérifié dans la fonction, journal et limite quotidienne par personne (`AI_SCIBOZ_DAILY_LIMIT`, défaut 30 par 24 h), Gemini (`GEMINI_API_KEY`) avec modèle de repli et relances. Refuse si l'appelant n'est pas dans `sciboz_members`.

Entrée (POST JSON) : `{ "gabarit": string, "donnees": object }`.
Prompt système : `sciboz_config['instructions'].texte` lu en base (via service role), plus les contraintes de légende : 1re ligne = info clé, 2 à 4 lignes, hashtags de `sciboz_config['hashtags']`, 0 à 2 emoji, typographie française, ne jamais inventer un résultat, un score, un adversaire ou une citation ; champ absent ou `[À COMPLÉTER…]` = le dire dans la légende par `[À COMPLÉTER : …]`.
Sortie : `{ "legende": string }`. Erreurs : `{ "error": "<code>" }` avec 401 (non connecté), 403 (pas membre), 429 (limite), 502 (modèle).
En-tête de fichier en français, déploiement et secrets documentés comme dans `recipe-studio`.

## 3. Front : `sciboz/` (front-dev)

Fichiers : `sciboz/studio/index.html`, `sciboz/sciboz.css`, `sciboz/studio/p-index.js`, `sciboz/studio/gabarits/*.js`, `sciboz/studio/vendor/` (bibliothèque d'export vendue, voir §5). Connexion : même session que Vinicellar (même client supabase-js UMD, même clé publique, même mécanisme que `recettes/`). Page `noindex`. Si l'utilisateur n'est pas dans `sciboz_members` : message « Accès réservé à l'équipe » et rien d'autre.

Identité : `docs/sciboz/01-cadrage.md` et `docs/sciboz/systeme-visuel.md` (tokens `--ts-*`). Interdit d'importer `assets/css/app.css`, `core.js` ou quoi que ce soit de `recettes/`.

### Contrat d'un gabarit

Chaque fichier `sciboz/studio/gabarits/<id>.js` exporte (module ES) :

```js
export default {
  id: 'resultat',                 // = valeur de sciboz_posts.gabarit
  nom: 'Résultat',
  champs: [ { cle, libelle, type: 'text'|'date'|'photo'|'partenaires'|'liste', requis, aide } ],
  rendre(donnees, ctx) -> HTMLElement   // 1080 × 1350, position:relative, fond et contenu inclus
}
```

`ctx = { format: 'post'|'story', motif: 'roue'|'maison'|'roue+maison'|'aucun', assets: {...URL des assets...}, signer(chemin) -> Promise<URL signée Storage> }`.
Règles appliquées par le code, pas par l'utilisateur : le gabarit choisit lui-même la version de logo selon son fond ; une seule roue, tronquée (25 à 50 % hors cadre), sans texte dessus ; marges ≥ 72 px ; monogramme TS ~100 px en coin ; rouge réservé au segment du logo (jamais un chiffre : le score est en blanc) ; texte à gauche, jamais justifié ; aucun drapeau, aucun marqueur bleu-blanc-rouge.

Champ vide ou `[À COMPLÉTER : …]` : affiché tel quel dans l'aperçu. Le bouton « Exporter » reste désactivé tant qu'un tel champ subsiste.
Helpers communs dans `sciboz/studio/gabarits/_commun.js` : typographie française (espaces insécables avant `: ; ! ?`, `7–4`, `2026–2027`, guillemets « »), `nomJoueur(prenom, nom)` → `Prénom NOM` (Book + Bold capitales), détection de `[À COMPLÉTER`.

### Gabarits V1

1. `resultat` : fond bleu, surtitre compétition, « VICTOIRE » / « DÉFAITE » en capitales, score géant en blanc plein, jamais en rouge, filet, adversaire et lieu.
2. `portrait` : photo plein cadre, bandeau bleu en bas avec poste, `Prénom NOM`, statut. Sans photo : placeholder rayé gris clair avec légende en monospace décrivant la photo attendue, jamais d'illustration.
3. `programme` : fond glace (variante bleu), maison décadrée en coin ou roue tronquée, surtitre, titre en capitales, tableau à filets (date / épreuve / lieu), bloc « Avec le soutien de » optionnel. Reproduit les trois visuels de référence (planning, lancement de saison, premier entraînement).
4. `partenaire` : fond blanc, logo partenaire centré, « Merci à … » en Book, logo Team Sciboz en pied.

### Page

Colonne gauche : choix du gabarit, formulaire généré depuis `champs`, choix du motif (par défaut : différent du dernier post de `sciboz_posts`). Colonne droite : aperçu à l'échelle (le DOM reste 1080 × 1350, mis à l'échelle par `transform`). Boutons : « Générer la légende » (appelle `sciboz-caption`, champ éditable ensuite), « Copier la légende », « Exporter en PNG » (nom `teamsciboz-<gabarit>-<AAAA-MM-JJ>.png`), « Enregistrer » (insère dans `sciboz_posts`). Responsive : usable sur mobile.

## 4. Critères de fin vérifiables

- `sciboz.sql` : se lit sans erreur de syntaxe (`psql` ou `pglast` si disponible), toutes les tables ont `enable row level security`, aucune écriture hors objets `sciboz_*` et du bucket `sciboz`, aucune donnée privée en clair.
- `sciboz-caption` : `deno check` passe, aucune clé en dur.
- Gabarits : chaque gabarit rend un nœud de 1080 × 1350 en Chromium (Playwright) avec des données d'exemple fictives et un jeu avec `[À COMPLÉTER]` ; l'export PNG produit un fichier 1080 × 1350.
- Aucun texte, logo ou monogramme ne chevauche la roue ; aucun pixel `#CE1327` hors segment du logo (le score est en blanc).

## 5. Contraintes techniques

- CSP déjà en place sur le site : `script-src 'self' https://cdn.jsdelivr.net`, polices via Google Fonts. Pas d'inline script.
- Polices : Montserrat 400 et 700 (Google Fonts). **Gotham n'est pas dans le repo** (licence). Attendre `document.fonts.ready` avant l'export.
- Export PNG : `html-to-image` (une dépendance, vendue dans `sciboz/studio/vendor/`, version épinglée, licence notée en tête de fichier). Si le rendu Chromium ou le chargement des polices échoue, le dire et ne pas contourner par une autre bibliothèque sans me consulter.
- Photos et logos partenaires : lus depuis le bucket privé `sciboz` par URL signée ; rien de privé dans le repo. Les logos de la marque Team Sciboz sont dans `sciboz/assets/`.
- Données d'exemple pour les tests : entièrement fictives (pas de vrais noms, scores ou adversaires), marquées comme telles.
