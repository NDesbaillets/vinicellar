# Team Sciboz · espace public et espace membres (contrat)

Même règles que `02-contrat.md` : HTML + JS vanilla, aucun build, rien du reste de Vinicellar (`app.css`, `core.js`) importé, charte `systeme-visuel.md` (pas de dégradé ni d'ombre décorative, texte blanc plein sur bleu, rouge ≤ 5 %), données privées uniquement dans Supabase, jamais dans le dépôt (pas de noms, d'e-mails ni de téléphones en dur).

## Arborescence
| URL | Fichier | Accès |
|---|---|---|
| `/sciboz/` | `sciboz/index.html` | public, français |
| `/sciboz/en/` | `sciboz/en/index.html` | public, anglais |
| `/sciboz/membres/` | `sciboz/membres/index.html` | connexion (onglet « Espace membres » de l'accueil), mot de passe oublié |
| `/sciboz/nouveau-mot-de-passe.html` | idem | retour du lien de réinitialisation |
| `/sciboz/studio/` | `sciboz/studio/index.html` + `p-index.js`, `gabarits/`, `vendor/` | membres (générateur actuel, déplacé) |
| `/sciboz/planning/` | `sciboz/planning/index.html` + `p-planning.js` | membres |
| `/sciboz/compte/` | `sciboz/compte/index.html` + `p-compte.js` | membres |

Fichiers partagés : `sciboz/base.css` (tokens, en-tête `.app-entete`, formulaires, boutons, mouvement), `sciboz/membre.js` (session, navigation, saison), `sciboz/sciboz.css` (gabarits, studio seulement), `sciboz/assets/`.
Les pages membres chargent `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.js` puis `/assets/js/config.js` (clé publique) puis un module ES. CSP calquée sur `sciboz/index.html` actuel.
Accueil public et pages membres : ni session ni appel Supabase sur l'accueil public.

## Base (script `supabase/sciboz-planning.sql`, appliqué seulement avec l'accord de Nicolas)
Colonnes ajoutées à `sciboz_members` : `prenom text`, `nom text`, `telephone text`, `langue text check (langue in ('fr','en')) default 'fr'`, `poste text`.
- `sciboz_events(id uuid pk, titre text not null, type text check in ('competition','entrainement','autre') default 'competition', debut date not null, fin date not null check (fin >= debut), lieu text, notes text, url text, created_by uuid references auth.users on delete set null, created_at, updated_at)`. Lecture : membres. Écriture : owner.
- `sciboz_presence(event_id uuid references sciboz_events on delete cascade, user_id uuid references auth.users on delete cascade, statut text check in ('present','absent','peut_etre') not null, note text, updated_at, primary key (event_id, user_id))`. Lecture : membres. Écriture : chaque membre sur sa propre ligne (insert, update, delete), l'owner sur toutes.
- `sciboz_feed_tokens(user_id uuid pk references auth.users on delete cascade, token uuid not null unique default gen_random_uuid())`. RLS : chacun lit et supprime sa ligne ; personne d'autre.
- RPC (security definer, search_path public, exécutables par `authenticated`) : `sciboz_mon_profil_maj(p_prenom text, p_nom text, p_telephone text, p_langue text)` met à jour la ligne du membre appelant uniquement ; `sciboz_flux_token()` renvoie le jeton de l'appelant (le crée au besoin) ; `sciboz_flux_token_renouveler()` en génère un nouveau.
- Les comptes « exclusifs » restent des membres Sciboz : les tables `sciboz_*` sont exclues de la restriction existante.

## Flux agenda
Edge function `sciboz-ics` (`verify_jwt = false`, authentifiée par jeton) : `GET /functions/v1/sciboz-ics?t=<token>` renvoie `text/calendar; charset=utf-8` (VCALENDAR 2.0, `X-WR-CALNAME:Team Sciboz`, un VEVENT par événement, dates entières, `UID` stable `<id>@sciboz.vinicellar.ch`, `DTSTAMP` = `updated_at`, `LOCATION`, `DESCRIPTION` avec notes, lien et liste « Présents : … / Absents : … / À confirmer : … » en prénoms). Jeton inconnu : 404 sans détail. Cache court (`Cache-Control: max-age=300`). Pas de données hors événements.
L'URL d'abonnement (https et variante `webcal://`) s'affiche sur la page Mon compte et sur le planning.

## Planning (page membres)
Trois vues, bascule en haut : **Mois** (grille lundi-dimanche, flèches mois précédent/suivant, aujourd'hui), **Fenêtre glissante** (liste chronologique à partir d'aujourd'hui, 8 semaines, flèches ±1 semaine), **Saison** (du 1er septembre au 31 août, groupée par mois). Chaque événement : titre, type, dates JJ.MM.AAAA, lieu, notes, et « Qui y va » (présents, absents, à confirmer, par prénom) avec trois boutons pour sa propre présence (immédiat, annulable). L'owner crée, modifie, supprime des événements (formulaire simple ; suppression annulable pendant quelques secondes). Responsive 320 à 1440 px, cibles 44 px, `prefers-reduced-motion` respecté. Mode `?demo=1` avec événements fictifs, sans connexion.

## Mon compte (page membres)
Prénom, nom, téléphone, langue, poste (lecture seule ou modifiable selon le champ : `poste` modifiable par l'owner seulement) ; e-mail affiché ; changement de mot de passe (`sb.auth.updateUser({ password })`, 10 caractères minimum, confirmation, comme `/nouveau-mot-de-passe.html` de Vinicellar) ; flux agenda (URL copiable, bouton « Renouveler le lien », avertissement : le lien donne accès en lecture au planning) ; déconnexion. Mot de passe oublié : `resetPasswordForEmail` avec `redirectTo = <origine>/sciboz/nouveau-mot-de-passe.html`.

## Accueil public (FR et EN)
Contenu limité aux faits du dossier de performance (cycle olympique 2026-2030, frise 2024-2030 avec « vice-champions de France 2026 », objectifs présentés comme objectifs, jamais comme acquis) ; aucun nom de joueur, e-mail, téléphone ni photo ; aucun logo de partenaire ni de la Ville de Mulhouse ; pas d'anneaux olympiques ni de logo fédéral. Un onglet « Espace membres » / « Members » mène à `/sciboz/membres/`. Sélecteur de langue FR / EN, `<html lang>`, `hreflang` croisés, `<title>` et description propres. Indexable (contrairement aux pages membres : `noindex`).
