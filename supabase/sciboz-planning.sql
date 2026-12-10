-- TEAM SCIBOZ · planning, présences, profil membre et flux agenda (/sciboz/planning/, /sciboz/compte/, edge function sciboz-ics).
-- NON APPLIQUÉ : à relire, puis à exécuter seulement avec l'accord de Nicolas (éditeur SQL du projet « vinicellar »).
-- Rejouable (if not exists, create or replace, drop policy if exists). À exécuter après sciboz.sql et sciboz-restriction.sql (déjà appliqués).
-- Ordre : 1. ce script, en entier et en une seule exécution (les triggers de notification dépendent des tables et des fonctions
--   définies plus haut ; sciboz.sql fournit is_sciboz_member / is_sciboz_owner) ; 2. déploiement de la fonction :
--   supabase functions deploy sciboz-ics --no-verify-jwt (le jeton du flux fait l'authentification) ; 3. publication du front.
-- Conforme à l'avenant du 10.12.2026 de docs/sciboz/03-membres.md : tout membre écrit événements et présences, notifications dans l'application.
-- Ne touche à aucun objet de la cave ni de /recettes/ : colonnes ajoutées à sciboz_members, tables sciboz_events / sciboz_presence /
-- sciboz_feed_tokens / sciboz_notifications, fonctions trigger, helpers et RPC, tous préfixés sciboz_. Aucune donnée n'est créée.
-- Notifications : écrites uniquement par des triggers security definer (jamais par le client), sans effet sur l'écriture d'origine
-- (toute erreur est avalée avec un WARNING), et seulement si auth.uid() n'est pas null (SQL direct et chargements de données : rien).
-- Les tables sciboz_* sont exclues de la restriction « exclusif » (bloc DO de sciboz-restriction.sql : relname not like 'sciboz\_%') :
-- un compte exclusif reste un membre Sciboz. Inutile de rejouer ce bloc après ce script.
-- Droits : tout est réservé à authenticated ; rien pour anon. Le flux ICS lit avec la clé service role (hors RLS), jamais le client.
-- Note de confidentialité : sciboz_members reste lisible par tous les membres (policy existante), donc prénom, nom, téléphone et poste
-- des équipiers le sont aussi (annuaire d'équipe voulu par le contrat). Rien n'est exposé en dehors des membres.
-- Confidentialité des notifications : chaque membre ne lit que les siennes (RLS) ; les messages contiennent le prénom de l'auteur
-- et le titre/les dates d'un événement visible de tous les membres, rien d'autre. Purge au-delà de 90 jours (opportuniste, dans les triggers).

-- ---------------------------------------------------------------- profil des membres
alter table public.sciboz_members add column if not exists prenom text;
alter table public.sciboz_members add column if not exists nom text;
alter table public.sciboz_members add column if not exists telephone text;
alter table public.sciboz_members add column if not exists langue text not null default 'fr';
alter table public.sciboz_members add column if not exists poste text;

-- Contrainte nommée, ajoutée une seule fois (add column if not exists ne la rejoue pas).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sciboz_members_langue_check' and conrelid = 'public.sciboz_members'::regclass) then
    alter table public.sciboz_members add constraint sciboz_members_langue_check check (langue in ('fr','en'));
  end if;
end $$;

-- ---------------------------------------------------------------- horodatage
create or replace function public.sciboz_touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- ---------------------------------------------------------------- événements
create table if not exists public.sciboz_events (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  type text not null default 'competition' check (type in ('competition','entrainement','autre')),
  debut date not null,
  fin date not null,
  lieu text,
  notes text,
  url text,
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fin >= debut)
);
create index if not exists sciboz_events_debut_idx on public.sciboz_events (debut);

drop trigger if exists sciboz_events_touch on public.sciboz_events;
create trigger sciboz_events_touch before insert or update on public.sciboz_events
  for each row execute function public.sciboz_touch_updated_at();

-- ---------------------------------------------------------------- présences
create table if not exists public.sciboz_presence (
  event_id uuid not null references public.sciboz_events on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  statut text not null check (statut in ('present','absent','peut_etre')),
  note text,
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists sciboz_presence_event_idx on public.sciboz_presence (event_id);

drop trigger if exists sciboz_presence_touch on public.sciboz_presence;
create trigger sciboz_presence_touch before insert or update on public.sciboz_presence
  for each row execute function public.sciboz_touch_updated_at();

-- ---------------------------------------------------------------- jetons du flux agenda
create table if not exists public.sciboz_feed_tokens (
  user_id uuid primary key references auth.users on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{64}$')
);

-- ---------------------------------------------------------------- RLS (activée dès la création)
alter table public.sciboz_events      enable row level security;
alter table public.sciboz_presence     enable row level security;
alter table public.sciboz_feed_tokens  enable row level security;

-- Pas de droits par défaut pour anon ; authenticated passe par les policies ci-dessous.
revoke all on public.sciboz_events, public.sciboz_presence, public.sciboz_feed_tokens from anon;

-- Événements (avenant du 10.12.2026) : lecture, insert et update pour tout membre ; delete par l'auteur ou l'owner.
-- Insert : created_by doit valoir auth.uid() (la valeur par défaut s'applique avant le check). Update : created_by figé par le trigger ci-dessous.
-- Anciennes policies owner-only supprimées au cas où une version précédente du script aurait été exécutée.
drop policy if exists "owner insert" on public.sciboz_events;
drop policy if exists "owner update" on public.sciboz_events;
drop policy if exists "owner delete" on public.sciboz_events;
drop policy if exists "members read" on public.sciboz_events;
create policy "members read" on public.sciboz_events for select to authenticated using (public.is_sciboz_member());
drop policy if exists "members insert" on public.sciboz_events;
create policy "members insert" on public.sciboz_events for insert to authenticated
  with check (public.is_sciboz_member() and created_by = (select auth.uid()));
drop policy if exists "members update" on public.sciboz_events;
create policy "members update" on public.sciboz_events for update to authenticated
  using (public.is_sciboz_member()) with check (public.is_sciboz_member());
drop policy if exists "author or owner delete" on public.sciboz_events;
create policy "author or owner delete" on public.sciboz_events for delete to authenticated
  using (public.is_sciboz_member() and (created_by = (select auth.uid()) or public.is_sciboz_owner()));

-- created_by n'est pas modifiable (ni usurpation, ni adoption d'un événement orphelin). Seule exception : la mise à null faite par la clé
-- étrangère « on delete set null » quand le compte de l'auteur est supprimé (le compte n'existe alors plus dans auth.users).
create or replace function public.sciboz_events_keep_author() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.created_by is distinct from old.created_by
     and (new.created_by is not null or exists (select 1 from auth.users u where u.id = old.created_by)) then
    new.created_by := old.created_by;
  end if;
  return new;
end
$$;

drop trigger if exists sciboz_events_keep_author on public.sciboz_events;
create trigger sciboz_events_keep_author before update on public.sciboz_events
  for each row execute function public.sciboz_events_keep_author();

-- Présences (avenant du 10.12.2026) : tout membre lit et écrit la présence de n'importe quel membre. La ligne vise un événement existant
-- (clé étrangère + exists, sous RLS membre) et un membre Sciboz (pas de présence fantôme pour un compte étranger).
drop policy if exists "own or owner insert" on public.sciboz_presence;
drop policy if exists "own or owner update" on public.sciboz_presence;
drop policy if exists "own or owner delete" on public.sciboz_presence;
drop policy if exists "members read" on public.sciboz_presence;
create policy "members read" on public.sciboz_presence for select to authenticated using (public.is_sciboz_member());

drop policy if exists "members insert" on public.sciboz_presence;
create policy "members insert" on public.sciboz_presence for insert to authenticated
  with check (
    public.is_sciboz_member()
    and exists (select 1 from public.sciboz_events e where e.id = event_id)
    and exists (select 1 from public.sciboz_members m where m.user_id = sciboz_presence.user_id)
  );

drop policy if exists "members update" on public.sciboz_presence;
create policy "members update" on public.sciboz_presence for update to authenticated
  using (public.is_sciboz_member())
  with check (
    public.is_sciboz_member()
    and exists (select 1 from public.sciboz_events e where e.id = event_id)
    and exists (select 1 from public.sciboz_members m where m.user_id = sciboz_presence.user_id)
  );

drop policy if exists "members delete" on public.sciboz_presence;
create policy "members delete" on public.sciboz_presence for delete to authenticated using (public.is_sciboz_member());

-- Jetons : chacun lit et supprime sa ligne, rien d'autre. Aucune policy insert/update : création et renouvellement passent
-- uniquement par les RPC security definer (un membre ne peut donc pas choisir un jeton ni toucher celui d'un autre).
drop policy if exists "own read" on public.sciboz_feed_tokens;
create policy "own read" on public.sciboz_feed_tokens for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own delete" on public.sciboz_feed_tokens;
create policy "own delete" on public.sciboz_feed_tokens for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- RPC
-- Profil : la ligne de auth.uid() seulement, et seulement prénom, nom, téléphone, langue (jamais role, exclusif, poste).
create or replace function public.sciboz_mon_profil_maj(p_prenom text, p_nom text, p_telephone text, p_langue text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'non connecté' using errcode = '28000';
  end if;
  if p_langue is null or p_langue not in ('fr','en') then
    raise exception 'langue invalide' using errcode = '22023';
  end if;
  update sciboz_members set
    prenom    = left(nullif(btrim(p_prenom), ''), 80),
    nom       = left(nullif(btrim(p_nom), ''), 80),
    telephone = left(nullif(btrim(p_telephone), ''), 30),
    langue    = p_langue
  where user_id = auth.uid();
  if not found then
    raise exception 'pas membre' using errcode = '42501';
  end if;
end
$$;

-- Jeton du flux (64 caractères hexadécimaux) : celui de l'appelant, créé au besoin.
create or replace function public.sciboz_flux_token() returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not is_sciboz_member() then
    raise exception 'pas membre' using errcode = '42501';
  end if;
  insert into sciboz_feed_tokens (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select token into t from sciboz_feed_tokens where user_id = auth.uid();
  return t;
end
$$;

-- Renouvellement : nouveau jeton (l'ancien cesse de fonctionner immédiatement).
create or replace function public.sciboz_flux_token_renouveler() returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not is_sciboz_member() then
    raise exception 'pas membre' using errcode = '42501';
  end if;
  insert into sciboz_feed_tokens (user_id) values (auth.uid())
  on conflict (user_id) do update set token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  returning token into t;
  return t;
end
$$;

revoke execute on function public.sciboz_mon_profil_maj(text, text, text, text), public.sciboz_flux_token(),
  public.sciboz_flux_token_renouveler() from anon, public;
grant execute on function public.sciboz_mon_profil_maj(text, text, text, text), public.sciboz_flux_token(),
  public.sciboz_flux_token_renouveler() to authenticated;
