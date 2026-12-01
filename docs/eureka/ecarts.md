# Écarts de l’étape 1

- **Retour après connexion.** Eurêka redirige vers `/recettes/connexion.html` avec l’adresse demandée. Cette page accepte uniquement les destinations sous `/recettes/`. Après connexion, rouvrir `/eureka/` ou la fiche d’origine. La session est déjà partagée.
- **Trigrammes.** Le schéma possède un index sur le titre normalisé, mais ne publie aucune fonction de recherche par similarité. PostgREST expose la recherche plein texte et la normalisation via `sorties_unaccent`. Si la recherche plein texte ne donne aucun résultat dans les filtres actifs, le navigateur compare les trigrammes des titres de l’espace chargé.
- **Visuels.** Une URL HTTPS dans `image_path` est affichée directement. Le schéma Eurêka ne déclare ni bucket ni politiques de stockage pour les chemins privés. Un chemin de bucket ou une image inaccessible laisse la place au visuel Atelier. L’import de photos est prévu à l’étape 2.
- **Planification.** Le schéma permet d’insérer une occurrence et de modifier l’idée séparément. Si le créneau est créé mais que l’actualisation échoue, la fiche le signale et permet de réessayer. Les créneaux prévus déjà connus pour cette date sont réutilisés. Le schéma ne garantit pas l’unicité d’une date en cas de créations simultanées.

## Contrôle des politiques de lecture des étapes 3 et 4

| Politique | Verdict | Contrôle d’accès |
| --- | --- | --- |
| `sorties_occupation_perso` | Corrigée | La politique compare directement `c.user_id` à `auth.uid()` et exige toujours un calendrier actif et disponible. |
| `sorties_calendriers_perso` | Justifiée | La ligne doit appartenir à l’utilisateur connecté, et sa liaison d’agenda doit être active. |
| `sorties_creneaux_perso` | Justifiée | La sous-requête vérifie déjà que le calendrier appartient à l’utilisateur connecté. La liaison d’agenda de l’espace est également exigée. |
| `sorties_rappels_lecture` | Justifiée | La ligne doit appartenir à l’utilisateur connecté, qui doit aussi être membre de l’espace. |
| `sorties_reglages_lecture` | Justifiée | La ligne doit appartenir à l’utilisateur connecté, qui doit aussi être membre de l’espace. |
| `sorties_suivis_lecture` | Justifiée | La demande est lisible par son auteur ou par le destinataire principal désigné. Pour ce second cas, `sorties_gere_suivis` vérifie le droit d’édition et compare explicitement l’identifiant du destinataire à `auth.uid()`. |

Dans PostgreSQL en mémoire, un second membre du même espace obtient zéro calendrier et zéro plage de l’autre membre. En ajoutant temporairement une politique qui rend les calendriers lisibles par tous les comptes authentifiés, le second membre voit les calendriers mais toujours aucune plage ni aucun titre.

## Suppression définitive d’une fiche

- **Ordre du nettoyage.** La suppression de la fiche enregistre les chemins des photos rattachées dans une file au sein de la même transaction. Le navigateur efface ensuite les fichiers via l’API Storage. Un refus de suppression laisse la fiche et ses photos intactes. Toute photo qui reste à effacer pourra être reprise lors de la prochaine visite d’un éditeur de l’espace. La file est acquittée uniquement lorsque l’objet a disparu du bucket.
- **Dépendances.** Les scores, options, occurrences et leurs notes, liens vers les personnes, suivis, rappels et liens de photos sont supprimés en cascade. Lorsqu’elle est installée, l’étape 3 supprime aussi les notifications associées aux rappels. La migration de l’étape 5 supprime également l’entrée d’import liée. Une autre fiche qui pointait vers la fiche supprimée lors d’une fusion est conservée et son lien est vidé.
- **Créneau iCloud.** L’étape 4 garde temporairement la référence de retrait avec `rappel_id` à `NULL`. Le calendrier est nettoyé par le cron iCloud déjà prévu, sans appel supplémentaire depuis la page. Le retrait dépend du bon fonctionnement de la liaison. Un événement modifié dans iCloud ou devenu inaccessible est signalé comme conflit pour vérification manuelle.
- **Mise en service.** Claude doit appliquer uniquement [`supabase/eureka-etape-5.sql`](../../supabase/eureka-etape-5.sql), après `eureka.sql` et `eureka-etape-2.sql`, puis publier les pages. Les migrations et le cron des étapes 3 et 4 restent les prérequis du retrait iCloud. Aucune Edge Function à redéployer pour ce correctif.

## Photos d’une fiche existante

L’illustration ajoutée par un éditeur devient la couverture. Les autres illustrations restent dans la fiche. Les photos souvenirs sont rattachées à la même fiche dans une galerie distincte et ne changent pas la couverture. Tous les fichiers restent dans le bucket privé. Les photos importées avant cette mise à jour sont classées comme illustrations.

Le formulaire accepte les JPEG, PNG et WebP de 5 Mo maximum, comme l’ajout rapide. Pour activer les formulaires et le nettoyage des nouveaux chemins de photos, appliquer ou rejouer [`supabase/eureka-etape-5.sql`](../../supabase/eureka-etape-5.sql) avant la publication du site. Cette fonctionnalité photo ne demande aucun redéploiement de fonction. Le redéploiement de `sorties-enrich` reste nécessaire pour le correctif des reels.

## Activités à prévoir chaque année

Dans la fiche à modifier, choisir **Récurrence → Chaque année**, puis les premier et dernier mois de la saison. Une saison peut traverser le Nouvel An. Deux mois identiques correspondent à un seul mois. Les récurrences exprimées en nombre de mois restent disponibles.

L’accueil liste les saisons à planifier. Une occurrence prévue dans la période, ou une occurrence réalisée pendant celle-ci, satisfait la tâche annuelle. Les occurrences annulées restent dans l’historique et ne satisfont pas la tâche. L’année suivante, la fiche retrouve une nouvelle période à planifier. Cet affichage fonctionne dans l’application et n’ajoute aucun envoi de notification.

Pour mettre en service, appliquer [`supabase/eureka-etape-6.sql`](../../supabase/eureka-etape-6.sql) avant la publication du site. La migration ajoute deux mois à la fiche et laisse les politiques RLS en place. Aucun redéploiement de fonction n’est nécessaire pour la récurrence annuelle.

## Créneaux de planification et météo

- Les fiches existantes et les brouillons d’import restent consultables. Il faut confirmer la durée d’activité, les deux durées de trajet depuis et vers Nyon, l’heure de début et les jours possibles avant de programmer une nouvelle occurrence. Pour un week-end, le samedi sert de date de référence, avec départ le vendredi soir facultatif et retour possible jusqu’au vendredi suivant.
- Le créneau couvre toute l’absence. Les anciennes occurrences prévues sans horaires bloquent leur journée entière. L’agenda vérifie aussi les plages iCloud que le compte connecté a choisi de rendre disponibles. Les créneaux de rappel automatiques ne changent pas.
- La météo utilise les coordonnées de la fiche. En Suisse, les cinq premiers jours privilégient les modèles ICON-CH1 et ICON-CH2 de [MétéoSuisse Open Data](https://www.meteosuisse.admin.ch/services-et-publications/service/open-data.html), distribués par l’API [Open-Meteo](https://open-meteo.com/en/docs) avec le modèle `meteoswiss_icon_seamless`. L’API générale d’Open-Meteo fournit les autres dates et lieux et sert de secours si les données suisses manquent. Chaque date indique sa source lorsque les deux sont utilisées. Au-delà de l’horizon de prévision, la date reste visible avec un état d’indisponibilité.
- Sélection du modèle par les coordonnées et une frontière indicative embarquée, extraite du jeu public [Natural Earth Admin 0 au 1:10 millions](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/) via [Geo Countries, révision ca3b715](https://github.com/datasets/geo-countries/tree/ca3b7150caa5d3cc3fb108a87fc6e3d57bd97d99).
- Déploiement par le propriétaire. Appliquer `supabase/eureka-etape-7.sql`, redéployer l’Edge Function `sorties-enrich`, puis publier la branche. Les règles RLS existantes sont conservées.

La demi-journée flexible occupe quatre heures d’activité. Le calendrier cherche un début par pas de 30 minutes, entre 8 h et 16 h, en comptant les deux trajets dans la recherche de disponibilité. L’heure retenue est enregistrée sur l’occurrence. Appliquer `supabase/eureka-etape-8.sql` après l’étape 7 et avant la publication du site.

## Suggestions par période

La planification vérifie les créneaux, les trajets et les plages occupées synchronisées avant d’afficher ses suggestions. Pour une demi-journée, les suggestions se limitent à 60 minutes de trajet aller depuis Nyon. Le délai minimal pour réserver est distinct du préavis de rappel. Une fiche sans renseignement de réservation reste éligible avec la mention « Réservation non renseignée ». En dehors de la période synchronisée par iCloud, Eurêka indique que la disponibilité est inconnue.

Appliquer `supabase/eureka-etape-10.sql` avant de publier l’interface. Aucun changement des règles RLS ni redéploiement de fonction.

## Suggestions de Claude pour la saison et les conditions

La complétion d’une fiche existante peut proposer une saison, les mois propices, les jours d’ouverture, un délai de réservation, les trajets et des conditions comme l’enneigement. L’enregistrement valide les valeurs encore présentes dans le formulaire. Les mois propices influencent la planification. Les conditions restent visibles dans les suggestions, et la météo en direct est consultable dans le calendrier.

Appliquer `supabase/eureka-etape-10.sql` puis `supabase/eureka-etape-11.sql` si ces scripts ne sont pas encore installés, redéployer `sorties-enrich` depuis la branche et publier le site.

## Découvertes autour de Nyon

Dans Planification, « Chercher des sorties » lance sur demande une recherche pour l’horizon affiché. Eurêka conserve uniquement les événements datés dans la période dont l’URL a été renvoyée par la recherche web. Les résultats qui correspondent à une fiche existante par source ou par titre et ville sont écartés. « Ajouter au recueil » ouvre une fiche préremplie que l’utilisateur peut enregistrer. La recherche ne transmet aucun titre d’agenda ni détail du recueil, et utilise le plafond IA de l’espace.

Cette fonctionnalité ne nécessite aucun SQL supplémentaire. Pour publier l’ensemble de la branche, vérifier que les étapes 10 et 11 sont appliquées, puis redéployer `sorties-enrich`.

## Lieux de départ

Les fiches ont un lieu de départ dans leur espace. L’étape 12 rattache les fiches existantes à Nyon et ajoute La Saint Cantène et Zermatt à l’espace de Viviane et Nicolas. Chaque compte peut définir son lieu principal. La Planification mémorise le dernier lieu affiché sur l’appareil, comme le sélecteur de caves. Elle filtre le recueil et les découvertes selon ce lieu. Le calendrier garde toutes les sorties de l’espace. Changer l’origine d’une fiche remet à compléter ses durées de trajet.

Appliquer `supabase/eureka-etape-12.sql` après les étapes précédentes, puis redéployer `sorties-enrich` depuis la branche. Claude reçoit la ville et le pays du lieu choisi pour les trajets et les découvertes.

Les découvertes privilégient les agendas locaux proposés dans le panneau « Sources de recherche ». Les éditeurs peuvent y ajouter jusqu’à trois agendas publics par lieu sur leur appareil. « Chercher d’autres sorties » écarte les événements déjà vus. Chaque recherche reste dans le plafond IA de l’espace et seules les pages renvoyées par la recherche web peuvent figurer dans les résultats. Redéployer `sorties-enrich` pour activer ces options.

Dans « Ajouter une idée », la section « Suggestions » lance une recherche à la demande pour le lieu choisi. Elle présente jusqu’à dix idées, y compris des activités permanentes sans date imposée, et exclut les doublons du recueil. Les sites de référence et les sources ajoutées dans Planification sont réutilisés. Pour activer cette recherche, redéployer `sorties-enrich`.

## Imports prêts à planifier

À la fin d’un nouvel import, Eurêka propose par défaut 3 h d’activité et un début à 10 h lorsque les valeurs manquent. Les jours viennent de la source ou de la période annoncée, avec le week-end par défaut. Une fiche indique les valeurs par défaut utilisées. Les trajets aller et retour sont calculés séparément en voiture, hors trafic en direct, par Google Maps Routes API. Sans itinéraire disponible, l’import garde le créneau en brouillon. Un créneau complet devient éligible aux suggestions selon les agendas et les règles habituelles.

Appliquer `supabase/eureka-etape-13.sql`, configurer le secret Supabase `GOOGLE_MAPS_ROUTES_API_KEY` avec une clé Google Cloud autorisée pour Routes API, puis redéployer `sorties-enrich`. Les imports passés gardent leurs valeurs tant qu’ils ne sont pas repris.

## Recherche Tavily

Quand le secret `TAVILY_API_KEY` est configuré, Tavily cherche des sources pour les découvertes, les fiches à compléter et les imports qui passent par la vérification web. Claude utilise ces résultats comme pistes et garde la recherche existante en secours. Tavily est comptabilisé dans le plafond de l’espace sous `sorties-tavily`, avec une réservation de 0,02 CHF par recherche (ajustable via `EUREKA_TAVILY_MAX_CHF`).

Appliquer `supabase/eureka-etape-13.sql` puis `supabase/eureka-etape-14.sql`, et redéployer `sorties-enrich` depuis la branche.

Pour afficher la carte Google Maps standard dans les fiches, activer Google Maps Embed API, créer une clé navigateur restreinte à cette API et aux référents `https://vinicellar.ch/*` et `https://www.vinicellar.ch/*`, puis configurer `GOOGLE_MAPS_EMBED_API_KEY` dans Supabase. La clé est publique dans l’iframe et doit être distincte de `GOOGLE_MAPS_ROUTES_API_KEY`, qui reste côté serveur. Redéployer `sorties-enrich`. En l’absence de clé d’affichage, les fiches utilisent OpenStreetMap. Aucun SQL supplémentaire pour cette carte.

## Destination à choisir en planification

« Journée de ski depuis Nyon » propose les stations de la fiche dans un menu, depuis la fiche ou Planification. L’aller et le retour Google Maps sont calculés séparément pour l’accès retenu. Le créneau contrôle les chevauchements avec ces deux durées et la météo utilise les coordonnées de la station. La sortie confirmée garde le nom de la destination dans le calendrier. Les fiches sans option géographique suivent le parcours habituel.

Appliquer `supabase/eureka-etape-15.sql` puis redéployer `sorties-enrich`. Le script enregistre les huit options de la fiche de ski de Viviane et Nicolas. Le calcul réutilise `GOOGLE_MAPS_ROUTES_API_KEY`.

## Week-ends libres

Dans Planification, « Week-ends libres · 4 mois » liste les week-ends sans conflit connu du vendredi à 18 h au dimanche soir, pour le lieu de départ sélectionné. La disponibilité reste à vérifier lorsque le miroir iCloud est ancien, absent ou trop court. Les propositions viennent du recueil et tiennent compte des jours autorisés, des temps de trajet et des échéances de réservation renseignées.

Pour étendre la vérification à quatre mois, appliquer `supabase/eureka-etape-16.sql`, redéployer `sorties-calendrier`, puis synchroniser les agendas depuis Eurêka. L’étendue réelle de chaque synchronisation est conservée sans modifier la RLS.

## Planifier rapidement depuis une fiche

Le premier créneau libre est calculé à partir des horaires de la fiche, de la saison sélectionnée, des trajets, des échéances de réservation et de la couverture iCloud. L’IA compare sur demande jusqu’à un créneau par semaine et recommande jusqu’à trois dates. Chaque date affiche la semaine du calendrier et les prévisions du jour quand elles sont disponibles. Elle reçoit les créneaux libres et quelques champs de la fiche. La sélection est revérifiée avant insertion. Aucun SQL supplémentaire. Redéployer `sorties-enrich` pour activer la recommandation.

Si Claude répond avec une liste JSON dans le texte, la recherche d’idées peut la récupérer et appliquer les mêmes contrôles de dates et de sources. Une réponse inexploitable est signalée dans les journaux par son état et ses types de blocs. Redéployer `sorties-enrich` pour activer ce correctif.

Dans « Ajouter une idée », les suggestions acceptent aussi une ville ou région saisie et « Près de moi ». La géolocalisation se lance sur demande. Le navigateur transmet des coordonnées arrondies à Photon pour retrouver la commune, puis seuls le nom de la commune et le pays servent à la recherche. Une zone ponctuelle ne modifie pas les lieux de départ enregistrés. Redéployer `sorties-enrich` pour activer la recherche par zone.

## Restaurants et hôtels par destination

Les deux sections utilisent les fiches et l’import existants. Le type de restaurant, les cuisines et les notes Michelin, Gault & Millau et Google sont saisis dans l’éditeur. Le recueil affiche ces distinctions dans la liste, sur la carte et sur la fiche. La carte utilise Leaflet et OpenStreetMap, avec géocodage des établissements non localisés quand une correspondance fiable existe.

Les week-ends donnent accès aux adresses du recueil dans la ville concernée. Les restaurants utilisent le lien de réservation enregistré, notamment Zenchef ou aleno. Booking.com reçoit les dates connues et deux adultes. La disponibilité est vérifiée sur le site de réservation. Aucune API partenaire de réservation n’est configurée.

Appliquer `supabase/eureka-etape-17.sql` puis redéployer `sorties-enrich`. Le SQL ajoute les champs des établissements et leurs droits de colonne. La RLS existante continue à s’appliquer.

## Illustrations et menus

L’import examine les métadonnées et images des pages d’origine et de réservation, puis les miniatures déjà obtenues. Les candidats retenus sont liés à leur source. Une couverture existante garde la priorité. Les fiches peuvent aussi lancer « Chercher des illustrations » et choisir une couverture. La recherche ajoute le lien vers le menu officiel et jusqu’à trois images identifiées comme plats lorsque la page le permet. Les images distantes restent des liens. Les fichiers que l’utilisateur peut réutiliser peuvent être ajoutés via l’import de photos existant.

Appliquer `supabase/eureka-etape-18.sql`, puis redéployer `sorties-enrich` avant publication. La migration enregistre les sources et réunit la création et le classement des imports restaurant/hôtel dans une même transaction.

## Carte interactive Google Maps

La carte du recueil essaie Google Maps JavaScript avec la clé navigateur `GOOGLE_MAPS_JS_API_KEY`, ou avec la clé Embed existante si elle est aussi autorisée pour Maps JavaScript API. Configurer dans Google Cloud les restrictions de référent `https://vinicellar.ch/*` et `https://www.vinicellar.ch/*`, ainsi que Maps JavaScript API. La clé Routes demeure côté serveur. Si Google Maps refuse le chargement, la carte utilise OpenStreetMap. La liste reste accessible si aucun fond de carte ne répond.

Redéployer `sorties-enrich` pour exposer la clé navigateur dédiée. Aucun SQL supplémentaire.

La carte cherche d’abord une correspondance exacte en séparant l’adresse du nom de la fiche. Si elle ne trouve pas les coordonnées, elle affiche un repère indicatif dans la commune ou, pour une fiche sans destination, au lieu de départ. Les options géographiques sont affichées séparément avec leur libellé, notamment les stations de ski.

## Choix de la section lors de l’ajout

L’ajout rapide demande le type de fiche. Les entrées « Ajouter » des sections Restaurants et Hôtels présélectionnent le type et le sélecteur guide aussi les suggestions. Le classement choisi est conservé à l’import. L’import d’un restaurant ou d’un hébergement ne crée pas de format d’activité ou de créneau par défaut.

Appliquer `supabase/eureka-etape-19.sql`, puis redéployer `sorties-enrich` avant de publier l’interface. Cette migration autorise la valeur explicite `activite` sur le champ de classement, sans modifier la RLS.
