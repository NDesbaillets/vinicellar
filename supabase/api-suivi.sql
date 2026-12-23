-- Suivi des services externes (page /app/api.html, edge function api-suivi). APPLIQUÉ le 23.12.2026 (migration « api_suivi », approuvée par Nicolas).
-- Ne modifie aucune table existante. Lecture réservée à l'administrateur (public.is_admin()).

create table if not exists public.api_releves (
  id bigint generated always as identity primary key,
  service text not null,
  etat text not null check (etat in ('ok', 'alerte', 'panne', 'inconnu')),
  detail text not null default '',
  dernier_succes timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists api_releves_recent_idx on public.api_releves (created_at desc);
alter table public.api_releves enable row level security;
revoke all on public.api_releves from anon, authenticated;
grant select on public.api_releves to authenticated;
grant all on public.api_releves to service_role;
drop policy if exists "admin read" on public.api_releves;
create policy "admin read" on public.api_releves for select to authenticated using ((select public.is_admin()));

-- Dernière recharge Claude, saisie à la main : solde estimé = montant - dépense depuis cette date.
create table if not exists public.api_recharge (
  id boolean primary key default true check (id),
  montant_usd numeric not null check (montant_usd >= 0),
  le date not null
);
alter table public.api_recharge enable row level security;
revoke all on public.api_recharge from anon, authenticated;
grant select, insert, update on public.api_recharge to authenticated;
grant all on public.api_recharge to service_role;
drop policy if exists "admin all" on public.api_recharge;
create policy "admin all" on public.api_recharge for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Relevé quotidien : secret du planificateur dans le vault, comme sciboz_cron_key.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'api_suivi_cron_key')
where not exists (select 1 from vault.secrets where name = 'api_suivi_cron_key');

create or replace function public.api_suivi_cle_ok(p_key text) returns boolean
language sql security definer set search_path = public, vault as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'api_suivi_cron_key' and decrypted_secret = p_key);
$$;
revoke all on function public.api_suivi_cle_ok(text) from public, anon, authenticated;
grant execute on function public.api_suivi_cle_ok(text) to service_role;

select cron.schedule('api-suivi', '23 6 * * *', $$
  select net.http_post(
    url := 'https://ysdkbkujgbkrpjishttp.supabase.co/functions/v1/api-suivi',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-suivi-key', (select decrypted_secret from vault.decrypted_secrets where name = 'api_suivi_cron_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
$$);
