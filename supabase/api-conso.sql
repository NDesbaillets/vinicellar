-- Solde Claude et Gemini estimé : solde lu dans la console, moins la consommation notée depuis (functions/_shared/conso.ts).
-- NON APPLIQUÉ. Ne modifie aucune table existante. public.api_recharge n'est plus utilisée (conservée).
create table if not exists public.api_conso (
  id bigint generated always as identity primary key,
  fournisseur text not null check (fournisseur in ('claude', 'gemini')),
  modele text not null,
  usd numeric not null check (usd >= 0),
  created_at timestamptz not null default now()
);
create index if not exists api_conso_depuis_idx on public.api_conso (fournisseur, created_at);
alter table public.api_conso enable row level security;
revoke all on public.api_conso from anon, authenticated;
grant all on public.api_conso to service_role;

create table if not exists public.api_soldes (
  service text primary key check (service in ('claude', 'gemini')),
  montant_usd numeric not null check (montant_usd >= 0),
  le timestamptz not null default now()
);
alter table public.api_soldes enable row level security;
revoke all on public.api_soldes from anon, authenticated;
grant select, insert, update on public.api_soldes to authenticated;
grant all on public.api_soldes to service_role;
drop policy if exists "admin all" on public.api_soldes;
create policy "admin all" on public.api_soldes for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create or replace function public.api_depense(p_fournisseur text, p_depuis timestamptz) returns numeric
language sql stable set search_path = public as $$
  select coalesce(sum(usd), 0) from public.api_conso where fournisseur = p_fournisseur and created_at >= p_depuis;
$$;
revoke all on function public.api_depense(text, timestamptz) from public, anon, authenticated;
grant execute on function public.api_depense(text, timestamptz) to service_role;

-- Soldes donnés par Nicolas le 23.12.2026.
insert into public.api_soldes (service, montant_usd) values ('claude', 18.39), ('gemini', 7.11)
on conflict (service) do nothing;
