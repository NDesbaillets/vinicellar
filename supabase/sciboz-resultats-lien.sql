-- TEAM SCIBOZ · lien vers la page des résultats d'une compétition. APPLIQUÉ le 11.12.2026 (migration « sciboz_resultats_lien », approuvée par Nicolas).
-- Ajoute deux colonnes à sciboz_events (table Sciboz, aucune table de la cave ni de recettes) : url_resultats (https, trouvée par la fonction
-- sciboz-resultats, modifiable) et resultats_cherche_le (dernière recherche de la page, pour ne pas relancer plus d'une fois par 24 h).
alter table public.sciboz_events add column if not exists url_resultats text check (url_resultats is null or (url_resultats ~ '^https://[^[:space:]]+$' and length(url_resultats) <= 500));
alter table public.sciboz_events add column if not exists resultats_cherche_le timestamptz;
