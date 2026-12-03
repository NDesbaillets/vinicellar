# Vinicellar

Site statique (GitHub Pages, vinicellar.ch) + Supabase (projet « vinicellar », Zurich). HTML + JS vanilla, aucun build. `main` est publié en production à chaque push : travailler sur une branche.

## ARÔMES V&N (/recettes/)

ARÔMES V&N : recueil personnel de recettes, hébergé sur vinicellar.ch/recettes/. Même domaine, même projet Supabase, même session d'auth que Vinicellar. Identité visuelle propre (`docs/recettes/systeme-visuel.md` : Jost 300 + EB Garamond, fond #FBF8F2, encre #2A221E, or #AA864F du logo) ; ne jamais importer `assets/css/app.css` ni `core.js`. Aucun framework, aucun build : HTML + JS vanilla + supabase-js UMD, comme le reste du site.

### Rôle de la session principale (Opus) : coordinateur
- Tu planifies, découpes, revois. Tu n'écris toi-même que le code d'architecture (schéma SQL, contrats entre modules) et les arbitrages.
- Délègue chaque tâche de code à un sous-agent avec un brief autonome : fichiers concernés, contrat attendu, critère de fin vérifiable.
- `front-dev` (Sonnet) : pages et JS du dossier `recettes/`.
- `supabase-dev` (Sonnet) : migrations SQL, RLS, edge functions.
- `ui-reviewer` (Sonnet) : captures Playwright mobile + desktop, écarts au système visuel.
- `petites-taches` (Haiku) : renommages, textes, traductions, JSON de données (saisons), recherches dans le code.
- Lance en parallèle les tâches indépendantes. Relis chaque diff avant commit.

### Règles invariantes
- Tables préfixées `recipe_` dans `public`, RLS activée dès la création. Droits par appartenance au carnet et par rôle (`owner`, `member`, `reader`), sur le modèle de `supabase/sharing.sql` : fonctions `is_book_member(book)`, `is_book_editor(book)`, `is_book_owner(book)`.
- Jamais de clé secrète côté client. Les appels Apify, Gemini et Claude passent par des edge functions (secrets APIFY_TOKEN, GEMINI_API_KEY, ANTHROPIC_API_KEY) qui journalisent dans `public.ai_calls` (kind = 'recipe-*') et appliquent une limite quotidienne, comme `sommelier`. Import en arrière-plan, relances automatiques et modèle de repli pour Gemini.
- Ne jamais modifier les tables ou fonctions existantes de la cave sans le demander.
- Interface en français, dates JJ.MM.AAAA, unités métriques.
- Le cadrage fonctionnel fait foi : `docs/recettes/01-cadrage.md`. Toute décision qui s'en écarte se pose au propriétaire du projet.

## Graphify (navigation seulement)

Un graphe de connaissances optionnel peut exister dans `graphify-out/` (non versionné, propre à chaque session ou machine). Il aide à s'orienter ; il n'est jamais la source de vérité.

- **Quand l'utiliser en premier** (si `graphify-out/graph.json` existe) : questions d'architecture, dépendances entre modules, impact transversal (« qui appelle ou dépend de X »), orientation dans une zone inconnue. Commandes : `graphify query "<question>"`, `graphify path "<A>" "<B>"`, `graphify explain "<X>"`.
- **Quand ne pas s'y fier** : implémentation, correction de bug, relecture, validation, SQL et droits d'accès, sécurité, chiffres et références. Lire alors les fichiers sources : le graphe localise, le code fait foi. Toute affirmation du graphe qui fonde une décision (suppression, droits, schéma) se vérifie dans le fichier. Les arêtes INFERRED et AMBIGUOUS sont des hypothèses.
- **Si le graphe est absent, périmé, ou si la commande `graphify` n'existe pas** : travailler normalement avec Grep, Glob et Read. Ne jamais bloquer une tâche pour cela ni lancer une construction complète sans demande.
- **Mises à jour** : incrémentales seulement, `graphify update .` (AST, sans coût API), après une série de modifications de code et non après chaque édition. Pas de `/graphify .` complet, ni `graphify extract`, ni `--force`, ni `graphify hook install` sans accord de Nicolas : l'extraction sémantique envoie le contenu des fichiers à un LLM et coûte des tokens.
- `graphify-out/` ne se commite pas. Les exclusions (secrets, données, dépendances, médias) sont dans `.graphifyignore` ; ne pas les assouplir sans accord.
- **Règles de production** : `main` est publié à chaque push et aucune migration ne s'applique sans accord ; le graphe n'y change rien.
