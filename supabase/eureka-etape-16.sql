-- Étendue réellement synchronisée par le miroir iCloud.
begin;

alter table public.sorties_calendriers add column if not exists couverture_miroir jsonb;
grant select (couverture_miroir) on public.sorties_calendriers to authenticated;

create or replace function public.sorties_remplacer_occupation_etendue(
  p_id uuid, p_revision integer, p_commence timestamptz, p_blocs jsonb, p_fin timestamptz
) returns boolean language plpgsql set search_path = '' as $$
begin
  if p_fin is null or p_fin <= p_commence then
    raise exception 'Fin de synchronisation invalide' using errcode = '22023';
  end if;
  if not public.sorties_remplacer_occupation(p_id, p_revision, p_commence, p_blocs) then
    return false;
  end if;
  update public.sorties_calendriers
  set couverture_miroir = jsonb_build_object('synchro', p_commence, 'fin', p_fin)
  where id = p_id;
  return true;
end;
$$;

revoke all on function public.sorties_remplacer_occupation_etendue(uuid, integer, timestamptz, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.sorties_remplacer_occupation_etendue(uuid, integer, timestamptz, jsonb, timestamptz)
  to service_role;

commit;
