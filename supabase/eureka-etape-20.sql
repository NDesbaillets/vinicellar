-- Agenda partagé de la page « Aujourd'hui » : les membres éditeurs de l'espace relié à iCloud
-- voient les plages et titres des agendas ACTIFS des membres de cet espace.
-- Les agendas professionnels restent sans titre (contrainte de l'étape 4).
create function public.sorties_agenda_partage(p_espace uuid, p_debut timestamptz, p_fin timestamptz)
returns table (user_id uuid, debut timestamptz, fin timestamptz, titre text)
language sql stable security definer set search_path = '' as $$
  select c.user_id, o.debut, o.fin, case when c.professionnel or c.mode = 'occupe' then null else o.titre end
  from public.sorties_espace_membres m
  join public.sorties_calendriers c on c.user_id = m.user_id and c.actif and c.disponible
  join public.sorties_occupation o on o.calendrier_id = c.id
  where m.espace_id = p_espace and public.sorties_is_editor(p_espace)
    and exists (select 1 from public.sorties_liaison_icloud l where l.espace_id = p_espace)
    and o.debut < p_fin and o.fin > p_debut and p_fin - p_debut <= interval '7 days'
  order by o.debut;
$$;
revoke execute on function public.sorties_agenda_partage(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.sorties_agenda_partage(uuid, timestamptz, timestamptz) to authenticated;
