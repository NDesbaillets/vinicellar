-- Classement et distinctions des adresses du recueil.
begin;
alter table public.sorties_idees
  add column if not exists type_etablissement text check (type_etablissement in ('restaurant', 'hotel')),
  add column if not exists type_restaurant text check (type_restaurant in ('cafe','brunch','street-food','bistronomique','gastronomique')),
  add column if not exists styles_cuisine text[],
  add column if not exists etoiles_michelin smallint check (etoiles_michelin between 1 and 3),
  add column if not exists bib_gourmand boolean,
  add column if not exists note_gault_millau numeric(3,1) check (note_gault_millau between 0 and 20),
  add column if not exists note_google numeric(2,1) check (note_google between 1 and 5);
grant select (type_etablissement, type_restaurant, styles_cuisine, etoiles_michelin, bib_gourmand, note_gault_millau, note_google),
  insert (type_etablissement, type_restaurant, styles_cuisine, etoiles_michelin, bib_gourmand, note_gault_millau, note_google),
  update (type_etablissement, type_restaurant, styles_cuisine, etoiles_michelin, bib_gourmand, note_gault_millau, note_google)
  on public.sorties_idees to authenticated;
commit;
