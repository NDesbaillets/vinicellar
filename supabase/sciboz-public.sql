-- TEAM SCIBOZ : calendrier public des compétitions.
-- APPLIQUÉ (migration sciboz_public, approuvé par Nicolas). Renvoie uniquement des champs non sensibles :
-- ni joueurs, ni notes internes, ni entraînements. Appelable sans connexion.
create or replace function public.sciboz_public_events()
returns table (titre text, type text, debut date, fin date, lieu text, url_resultats text)
language sql stable security definer set search_path = public as $$
  select e.titre, e.type, e.debut, e.fin, e.lieu, e.url_resultats
  from sciboz_events e
  where e.type = 'competition' and e.debut >= current_date - interval '12 months'
  order by e.debut;
$$;
revoke all on function public.sciboz_public_events() from public;
grant execute on function public.sciboz_public_events() to anon, authenticated;
