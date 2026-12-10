-- TEAM SCIBOZ · calendrier de la saison 2026-2027 (tableau « Dates curling », corrigé dès février 2027 d'après la ligne « NICO · Curling » du planning d'absences). APPLIQUÉ le 10.12.2026 (chargé sur le projet vinicellar) : à jouer après supabase/sciboz-planning.sql.
-- Rejouable : une ligne n'est insérée que si le même titre existe déjà à la même date de début.
-- Contient seulement des compétitions et entraînements (aucun nom de joueur : les présences se renseignent depuis la page Planning).
insert into public.sciboz_events (titre, type, debut, fin, lieu)
select v.titre, v.type, v.debut::date, v.fin::date, v.lieu
from (values
  ('Entraînement',            'entrainement', '2026-09-26', '2026-09-27', null),
  ('Swiss Cup',               'competition',  '2026-10-09', '2026-10-11', null),
  ('Thun',                    'competition',  '2026-10-16', '2026-10-18', 'Thun'),
  ('Biel Touring',            'competition',  '2026-10-23', '2026-10-25', 'Bienne'),
  ('Entraînement',            'entrainement', '2026-11-14', '2026-11-15', null),
  ('Dolly Cup',               'competition',  '2026-11-20', '2026-11-22', null),
  ('Take Out Trophy',         'competition',  '2026-12-11', '2026-12-13', null),
  ('Entraînement',            'entrainement', '2027-01-09', '2027-01-10', null),
  ('Grencher Cup',            'competition',  '2027-01-15', '2027-01-17', null),
  ('WCT St Gall',             'competition',  '2027-01-22', '2027-01-25', 'Saint-Gall'),
  ('Championnats de France',  'competition',  '2027-02-04', '2027-02-07', null),
  ('Entraînement',            'entrainement', '2027-02-27', '2027-02-27', null),
  ('Gstaad Sweepers',         'competition',  '2027-03-05', '2027-03-07', 'Gstaad'),
  ('Entraînement',            'entrainement', '2027-03-20', '2027-03-20', null),
  ('Entraînement',            'entrainement', '2027-04-17', '2027-04-17', null),
  ('Entraînement',            'entrainement', '2027-04-24', '2027-04-24', null),
  ('Entraînement',            'entrainement', '2027-05-01', '2027-05-01', null),
  ('World Pre-Qualifier',     'competition',  '2027-05-08', '2027-05-15', null),
  ('Mulhouse',                'competition',  '2027-05-29', '2027-05-30', 'Mulhouse')
) as v(titre, type, debut, fin, lieu)
where not exists (select 1 from public.sciboz_events e where e.titre = v.titre and e.debut = v.debut::date);
