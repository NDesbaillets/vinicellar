-- TEAM SCIBOZ · notifications web push. APPLIQUÉ le 11.12.2026 (migration « sciboz_push », approuvée par Nicolas).
-- Réutilise les secrets déjà en place pour Vinicellar et ARÔMES (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT) et la clé vault sciboz_cron_key.
-- Ajoute : table sciboz_push_subscriptions (un appareil = une ligne, hors restriction « exclusif » car préfixée sciboz_), RPC d'abonnement,
-- trigger qui appelle l'edge function sciboz-notify après chaque insertion dans sciboz_notifications (un appel par requête, pas par ligne).
-- Ne modifie aucune table existante. Aucune donnée personnelle : un endpoint et deux clés de chiffrement propres à l'appareil.

create table if not exists public.sciboz_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique check (length(endpoint) between 10 and 2000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists sciboz_push_subscriptions_user_idx on public.sciboz_push_subscriptions (user_id);
alter table public.sciboz_push_subscriptions enable row level security;
drop policy if exists "own read" on public.sciboz_push_subscriptions;
create policy "own read" on public.sciboz_push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own delete" on public.sciboz_push_subscriptions;
create policy "own delete" on public.sciboz_push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.sciboz_push_subscriptions from anon, authenticated;
grant select, delete on public.sciboz_push_subscriptions to authenticated;
grant all on public.sciboz_push_subscriptions to service_role;

-- Pas d'insertion directe : un navigateur peut changer de compte, l'endpoint est unique. Réservé aux membres.
create or replace function public.sciboz_push_subscribe(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from sciboz_members where user_id = auth.uid()) then raise exception 'réservé aux membres' using errcode = '42501'; end if;
  insert into sciboz_push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
revoke all on function public.sciboz_push_subscribe(text, text, text) from public, anon;
grant execute on function public.sciboz_push_subscribe(text, text, text) to authenticated;

-- Trigger : une requête HTTP par instruction INSERT, avec les identifiants des notifications créées. Échec d'envoi sans effet sur l'insertion.
create or replace function public.sciboz_notifications_push() returns trigger
language plpgsql security definer set search_path = public, vault as $$
begin
  perform net.http_post(
    url := 'https://ysdkbkujgbkrpjishttp.supabase.co/functions/v1/sciboz-notify',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sciboz-key', (select decrypted_secret from vault.decrypted_secrets where name = 'sciboz_cron_key')),
    body := jsonb_build_object('ids', (select jsonb_agg(id) from nouvelles)),
    timeout_milliseconds := 20000);
  return null;
exception when others then
  return null;
end $$;
revoke all on function public.sciboz_notifications_push() from public, anon, authenticated;
drop trigger if exists sciboz_notifications_push on public.sciboz_notifications;
create trigger sciboz_notifications_push after insert on public.sciboz_notifications
  referencing new table as nouvelles for each statement execute function public.sciboz_notifications_push();
