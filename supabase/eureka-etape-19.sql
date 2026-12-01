-- Le choix « Activité » est explicite, même si l’IA propose une catégorie restaurant.
begin;
alter table public.sorties_idees drop constraint if exists sorties_idees_type_etablissement_check;
alter table public.sorties_idees add constraint sorties_idees_type_etablissement_check
  check (type_etablissement in ('activite', 'restaurant', 'hotel'));
commit;
