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

## Avenant du 10.12.2026 : planning ouvert à tous les membres, notifications
Décision de Nicolas : **tout membre** peut ajouter et modifier un événement et dire **qui y joue** ; les membres sont **notifiés dans l'application** des modifications.
- **Événements** : insert et update pour tout membre ; delete par l'auteur (`created_by`) ou l'owner. Un membre ne peut pas se faire passer pour un autre auteur : `created_by` vaut `auth.uid()` (check à l'insertion).
- **Présences (« qui y joue »)** : tout membre peut écrire la présence de **n'importe quel membre** (insert, update, delete), pour composer l'équipe d'un événement. La ligne doit viser un membre Sciboz et un événement existant.
- **Table `sciboz_notifications`** : `id uuid pk`, `user_id uuid` (destinataire, `references auth.users on delete cascade`), `event_id uuid references sciboz_events on delete set null`, `type text check in ('event_created','event_updated','event_deleted','presence_changed')`, `message text not null` (phrase complète en français, prénom de l'auteur, titre et dates JJ.MM.AAAA de l'événement ; instantané : reste lisible si l'événement est supprimé), `actor_id uuid references auth.users on delete set null`, `created_at timestamptz default now()`, `read_at timestamptz`. Index `(user_id, created_at desc)`. RLS : chacun lit **ses** lignes ; aucune policy insert/update/delete pour les clients (rien n'est écrit depuis le navigateur) ; marquage lu par la RPC `sciboz_notifs_lues(p_ids uuid[] default null)` (security definer, ne touche que les lignes de l'appelant, `null` = toutes les non lues) ; purge des lignes de plus de 90 jours dans les triggers ou par la RPC.
- **Émission par triggers** (after, security definer, search_path public, jamais d'erreur bloquante pour l'écriture d'origine) : création d'événement → tous les membres sauf l'auteur ; modification réelle (titre, type, dates, lieu, notes ou lien différents) → tous sauf l'auteur, avec la liste des champs modifiés dans le message ; suppression → tous sauf l'auteur ; changement de présence → **seulement le membre concerné**, et seulement si l'auteur est quelqu'un d'autre (pas de bruit pour les changements sur soi-même). Anti-bruit : plusieurs modifications du même événement par le même auteur dans les 5 minutes mettent à jour la notification non lue existante au lieu d'en créer une. L'auteur est `auth.uid()` ; hors session (SQL direct, chargement de la saison) aucune notification.
- **Interface** (toutes les pages membres : studio, planning, compte) : `membre.js` exporte `monterNotifications(sb, user, langue)` qui ajoute dans l'en-tête un bouton « Notifications » avec pastille du nombre de non lues, ouvre un panneau accessible (liste, date JJ.MM.AAAA HH:MM, lien vers `/sciboz/planning/?evenement=<id>` quand l'événement existe, « Tout marquer comme lu »), recharge au chargement, au retour de visibilité de l'onglet et toutes les 60 s tant que la page est visible. Le planning ouvre directement l'événement donné par `?evenement=`.
- **Planning** : « Ajouter un événement », modifier, supprimer (annulable 6 s, réservé à l'auteur et à l'owner : bouton absent sinon) ouverts à tous les membres ; dans le détail d'un événement, section « Qui y joue » listant **tous les membres** (prénom nom) avec Présent / Absent / À confirmer pour chacun, changement immédiat et annulable.
