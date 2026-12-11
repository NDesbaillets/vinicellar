-- TEAM SCIBOZ · résultats trouvés en ligne et suggestions de posts. APPLIQUÉ le 11.12.2026 (migration « sciboz_resultats », approuvée par Nicolas).
-- Ajoute : table sciboz_resultats (écrite uniquement par la fonction sciboz-resultats, clé service role), type de notification
-- 'result_found', RPC sciboz_resultat_statut (marquer publié ou ignoré), tâche planifiée pg_cron qui appelle la fonction toutes les 2 h.
-- Ne modifie aucune table de la cave ni de recettes. Les tables sciboz_* restent hors de la restriction « exclusif ».
-- Confidentialité : un résultat contient score, adversaire, lieu, date, extrait public et adresses sources. Aucune donnée personnelle.

create table if not exists public.sciboz_resultats (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.sciboz_events on delete cascade,
  competition text,
  issue text check (issue in ('victoire','defaite')),
  score text not null check (score ~ '^\d{1,2}-\d{1,2}$'),
  adversaire text not null default '',
  lieu text,
  date date,
  extrait text,                                   -- ligne de la page source qui contient le score
  sources text[] not null default '{}',
  legende text,                                   -- légende suggérée, modifiable dans le studio
  statut text not null default 'suggere' check (statut in ('suggere','publie','ignore')),
  created_at timestamptz not null default now(),
  unique (event_id, adversaire, score)
);
create index if not exists sciboz_resultats_event_idx on public.sciboz_resultats (event_id);

alter table public.sciboz_resultats enable row level security;
revoke all on public.sciboz_resultats from anon;
revoke all on public.sciboz_resultats from authenticated;
grant select on public.sciboz_resultats to authenticated;        -- aucune écriture client : ni grant, ni policy

drop policy if exists "members read" on public.sciboz_resultats;
create policy "members read" on public.sciboz_resultats for select to authenticated
  using (exists (select 1 from public.sciboz_members m where m.user_id = (select auth.uid())));

-- Marquage publié ou ignoré : tout membre, sans toucher aux autres colonnes.
create or replace function public.sciboz_resultat_statut(p_id uuid, p_statut text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_statut not in ('publie','ignore','suggere') then raise exception 'statut invalide'; end if;
  if not exists (select 1 from public.sciboz_members where user_id = auth.uid()) then raise exception 'réservé à l''équipe'; end if;
  update public.sciboz_resultats set statut = p_statut where id = p_id;
end $$;
revoke all on function public.sciboz_resultat_statut(uuid, text) from public, anon;
grant execute on function public.sciboz_resultat_statut(uuid, text) to authenticated;

-- Nouveau type de notification.
alter table public.sciboz_notifications drop constraint if exists sciboz_notifications_type_check;
alter table public.sciboz_notifications add constraint sciboz_notifications_type_check
  check (type in ('event_created','event_updated','event_deleted','presence_changed','result_found'));

-- Notification de tous les membres à chaque nouveau résultat (trigger security definer, erreurs avalées).
create or replace function public.sciboz_resultats_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into public.sciboz_notifications (user_id, event_id, type, message)
    select m.user_id, new.event_id, 'result_found',
           'Résultat trouvé : ' || coalesce(new.competition, 'compétition') || ', ' || new.score
           || case when new.adversaire <> '' then ' contre ' || new.adversaire else '' end
           || '. Une suggestion de post est prête dans le studio.'
    from public.sciboz_members m;
  exception when others then
    raise warning 'sciboz_resultats_notify : %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.sciboz_resultats_notify() from public, anon, authenticated;
drop trigger if exists sciboz_resultats_notify on public.sciboz_resultats;
create trigger sciboz_resultats_notify after insert on public.sciboz_resultats
  for each row execute function public.sciboz_resultats_notify();

-- ---------------------------------------------------------------- veille et tâche planifiée
-- Dernière recherche par événement (évite plus d'une recherche par événement et par 110 minutes). Service role seulement.
create table if not exists public.sciboz_resultats_veille (
  event_id uuid primary key references public.sciboz_events on delete cascade,
  derniere_recherche timestamptz not null default now()
);
alter table public.sciboz_resultats_veille enable row level security;
revoke all on public.sciboz_resultats_veille from anon, authenticated;

-- Clé de la tâche planifiée : générée ici, stockée dans le vault, jamais écrite dans le dépôt ni dans une variable de fonction.
-- La fonction la compare par sciboz_cron_cle_ok (service role seulement) : la clé ne sort jamais de la base.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'sciboz_cron_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'sciboz_cron_key', 'clé de la veille des résultats Team Sciboz');
  end if;
end $$;
create or replace function public.sciboz_cron_cle_ok(p_key text) returns boolean
language sql security definer set search_path = public, vault as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'sciboz_cron_key' and decrypted_secret = p_key);
$$;
revoke all on function public.sciboz_cron_cle_ok(text) from public, anon, authenticated;
grant execute on function public.sciboz_cron_cle_ok(text) to service_role;

-- Toutes les 2 heures (minute 23). La fonction ne travaille que sur les compétitions en cours ou finies depuis moins de 3 jours.
do $$ begin
  if exists (select 1 from cron.job where jobname = 'sciboz-resultats') then perform cron.unschedule('sciboz-resultats'); end if;
end $$;
select cron.schedule('sciboz-resultats', '23 */2 * * *', $job$
  select net.http_post(
    url := 'https://ysdkbkujgbkrpjishttp.supabase.co/functions/v1/sciboz-resultats',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sciboz-key', (select decrypted_secret from vault.decrypted_secrets where name = 'sciboz_cron_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
$job$);
