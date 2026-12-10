-- TEAM SCIBOZ · générateur de posts Instagram (/sciboz/) : accès, configuration privée, historique, photos et logos.
-- NON APPLIQUÉ : écrit pour relecture ; rien ne s'exécute sur le projet « vinicellar » sans l'accord de Nicolas.
-- Rejouable (if not exists, create or replace, drop policy if exists). À exécuter une fois, dans l'éditeur SQL, après schema.sql
-- (ai_calls existe déjà ; ce script ne la modifie pas). Ordre : 1. ce script ; 2. les deux requêtes d'amorçage en fin de fichier,
-- avec les vraies valeurs (premier owner, puis instructions, effectif, hashtags) ; 3. déploiement de la fonction sciboz-caption.
-- Ne touche à aucun objet de la cave ni de /recettes/ : uniquement sciboz_*, deux fonctions is_sciboz_*, le bucket « sciboz » et ses policies.
-- Aucune donnée n'est créée ici : les données privées (instructions, effectif, contacts) se saisissent après coup.

-- ---------------------------------------------------------------- membres
create table if not exists public.sciboz_members (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  created_at timestamptz not null default now()
);

create or replace function public.is_sciboz_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sciboz_members where user_id = auth.uid())
$$;

create or replace function public.is_sciboz_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sciboz_members where user_id = auth.uid() and role = 'owner')
$$;

revoke execute on function public.is_sciboz_member(), public.is_sciboz_owner() from anon, public;
grant execute on function public.is_sciboz_member(), public.is_sciboz_owner() to authenticated;

-- ---------------------------------------------------------------- configuration (clés : instructions, effectif, encadrement, contacts, hashtags)
create table if not exists public.sciboz_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- historique des posts
create table if not exists public.sciboz_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users on delete set null,
  gabarit text,
  format text check (format in ('post','story')),
  donnees jsonb,
  legende text,
  motif text check (motif in ('roue','maison','roue+maison','aucun')),
  created_at timestamptz not null default now()
);
create index if not exists sciboz_posts_created_idx on public.sciboz_posts (created_at desc);
create index if not exists sciboz_posts_user_idx on public.sciboz_posts (user_id);

-- ---------------------------------------------------------------- RLS (activée dès la création)
alter table public.sciboz_members enable row level security;
alter table public.sciboz_config  enable row level security;
alter table public.sciboz_posts   enable row level security;

drop policy if exists "members read" on public.sciboz_members;
create policy "members read" on public.sciboz_members for select to authenticated using (public.is_sciboz_member());
drop policy if exists "owner insert" on public.sciboz_members;
create policy "owner insert" on public.sciboz_members for insert to authenticated with check (public.is_sciboz_owner());
drop policy if exists "owner update" on public.sciboz_members;
create policy "owner update" on public.sciboz_members for update to authenticated
  using (public.is_sciboz_owner()) with check (public.is_sciboz_owner());
drop policy if exists "owner delete" on public.sciboz_members;
create policy "owner delete" on public.sciboz_members for delete to authenticated using (public.is_sciboz_owner());

drop policy if exists "members read" on public.sciboz_config;
create policy "members read" on public.sciboz_config for select to authenticated using (public.is_sciboz_member());
drop policy if exists "owner insert" on public.sciboz_config;
create policy "owner insert" on public.sciboz_config for insert to authenticated with check (public.is_sciboz_owner());
drop policy if exists "owner update" on public.sciboz_config;
create policy "owner update" on public.sciboz_config for update to authenticated
  using (public.is_sciboz_owner()) with check (public.is_sciboz_owner());
drop policy if exists "owner delete" on public.sciboz_config;
create policy "owner delete" on public.sciboz_config for delete to authenticated using (public.is_sciboz_owner());

drop policy if exists "members read" on public.sciboz_posts;
create policy "members read" on public.sciboz_posts for select to authenticated using (public.is_sciboz_member());
drop policy if exists "members insert" on public.sciboz_posts;
create policy "members insert" on public.sciboz_posts for insert to authenticated
  with check (public.is_sciboz_member() and user_id = (select auth.uid()));
drop policy if exists "author or owner update" on public.sciboz_posts;
create policy "author or owner update" on public.sciboz_posts for update to authenticated
  using (user_id = (select auth.uid()) or public.is_sciboz_owner())
  with check (user_id = (select auth.uid()) or public.is_sciboz_owner());
drop policy if exists "author or owner delete" on public.sciboz_posts;
create policy "author or owner delete" on public.sciboz_posts for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_sciboz_owner());

-- ---------------------------------------------------------------- stockage privé
-- Chemins : partenaires/<slug>.<ext>, joueurs/<slug>.<ext>, photos/<uuid>.<ext>. Lecture et écriture : membres (URL signées côté page).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sciboz', 'sciboz', false, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;

drop policy if exists "sciboz read" on storage.objects;
create policy "sciboz read" on storage.objects for select to authenticated
  using (bucket_id = 'sciboz' and public.is_sciboz_member());
drop policy if exists "sciboz insert" on storage.objects;
create policy "sciboz insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'sciboz' and public.is_sciboz_member());
drop policy if exists "sciboz update" on storage.objects;
create policy "sciboz update" on storage.objects for update to authenticated
  using (bucket_id = 'sciboz' and public.is_sciboz_member())
  with check (bucket_id = 'sciboz' and public.is_sciboz_member());
drop policy if exists "sciboz delete" on storage.objects;
create policy "sciboz delete" on storage.objects for delete to authenticated
  using (bucket_id = 'sciboz' and public.is_sciboz_member());

-- ---------------------------------------------------------------- amorçage (À EXÉCUTER À LA MAIN, valeurs factices à remplacer)
-- 1. Premier owner (à lancer dans l'éditeur SQL, qui contourne la RLS) :
--   insert into public.sciboz_members (user_id, role) values ('<UUID_UTILISATEUR>', 'owner')
--   on conflict (user_id) do update set role = 'owner';
-- 2. Configuration (une ligne par clé ; instructions = texte intégral du projet Claude, effectif/encadrement/contacts = listes JSON) :
--   insert into public.sciboz_config (key, value) values
--     ('instructions', '{"texte": "<INSTRUCTIONS_A_COLLER>"}'),
--     ('hashtags', '["#roadto2030", "#teamsciboz", "#curling", "#curlingfrance"]')
--   on conflict (key) do update set value = excluded.value, updated_at = now();
