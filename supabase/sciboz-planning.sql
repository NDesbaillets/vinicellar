-- TEAM SCIBOZ · planning, présences, profil membre et flux agenda (/sciboz/planning/, /sciboz/compte/, edge function sciboz-ics).
-- APPLIQUÉ le 10.12.2026 (migration « sciboz_planning »). Testé en transaction annulée puis en réel : droits, notifications, jetons, cascade.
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

-- ---------------------------------------------------------------- notifications (avenant du 10.12.2026)
create table if not exists public.sciboz_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,          -- destinataire
  event_id uuid references public.sciboz_events on delete set null,       -- null pour « supprimé » ; message = instantané lisible sans l'événement
  type text not null check (type in ('event_created','event_updated','event_deleted','presence_changed')),
  message text not null,
  actor_id uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists sciboz_notifications_user_idx on public.sciboz_notifications (user_id, created_at desc);
create index if not exists sciboz_notifications_event_idx on public.sciboz_notifications (event_id);  -- cascade « set null » à la suppression d'un événement

alter table public.sciboz_notifications enable row level security;
revoke all on public.sciboz_notifications from anon;
revoke all on public.sciboz_notifications from authenticated;
grant select on public.sciboz_notifications to authenticated;   -- aucune écriture client : ni grant, ni policy

-- Lecture : ses lignes seulement. Aucune policy insert/update/delete.
drop policy if exists "own read" on public.sciboz_notifications;
create policy "own read" on public.sciboz_notifications for select to authenticated using (user_id = (select auth.uid()));

-- Marquage lu : lignes de l'appelant uniquement ; null = toutes les non lues.
create or replace function public.sciboz_notifs_lues(p_ids uuid[] default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  update sciboz_notifications
     set read_at = now()
   where user_id = auth.uid()
     and read_at is null
     and (p_ids is null or id = any(p_ids));
end
$$;

-- Dates lisibles : « le 12.03.2027 » ou « du 12.03.2027 au 14.03.2027 ».
create or replace function public.sciboz_notif_dates(d1 date, d2 date) returns text
language sql stable set search_path = public as $$
  select case when d1 = d2 then 'le ' || to_char(d1, 'DD.MM.YYYY')
              else 'du ' || to_char(d1, 'DD.MM.YYYY') || ' au ' || to_char(d2, 'DD.MM.YYYY') end
$$;

-- Émission commune. p_dest null = tous les membres sauf l'auteur ; sinon ce seul membre (s'il est membre et n'est pas l'auteur).
-- Anti-bruit : une notification non lue du même auteur, pour le même destinataire, événement et type, de moins de 5 minutes, est mise à jour
-- (message remplacé, created_at rafraîchi) au lieu d'en créer une. Sans événement (suppression), pas de fusion.
create or replace function public.sciboz_notif_emettre(p_type text, p_event uuid, p_message text, p_dest uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  r record;
begin
  if v_actor is null then
    return;
  end if;
  if random() < 0.05 then   -- purge opportuniste (> 90 jours)
    delete from sciboz_notifications where created_at < now() - interval '90 days';
  end if;
  for r in
    select m.user_id from sciboz_members m
     where m.user_id <> v_actor and (p_dest is null or m.user_id = p_dest)
  loop
    if p_event is not null then
      update sciboz_notifications
         set message = p_message, created_at = now()
       where user_id = r.user_id and actor_id = v_actor and event_id = p_event and type = p_type
         and read_at is null and created_at > now() - interval '5 minutes';
      if found then
        continue;
      end if;
    end if;
    insert into sciboz_notifications (user_id, event_id, type, message, actor_id)
    values (r.user_id, p_event, p_type, p_message, v_actor);
  end loop;
end
$$;

-- Trigger événements : after insert / update / delete. Aucune erreur ne remonte à l'écriture d'origine.
create or replace function public.sciboz_events_notifier() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_auteur text;
  v_champs text[] := '{}';
begin
  if auth.uid() is null then
    return null;
  end if;
  begin
    select coalesce(nullif(btrim(m.prenom), ''), 'Un membre') into v_auteur from sciboz_members m where m.user_id = auth.uid();
    v_auteur := coalesce(v_auteur, 'Un membre');

    if tg_op = 'INSERT' then
      perform sciboz_notif_emettre('event_created', new.id,
        v_auteur || ' a ajouté l''événement « ' || left(new.titre, 120) || ' » (' || sciboz_notif_dates(new.debut, new.fin) || ').');
    elsif tg_op = 'UPDATE' then
      if new.titre is distinct from old.titre then v_champs := array_append(v_champs, 'titre'); end if;
      if new.type  is distinct from old.type  then v_champs := array_append(v_champs, 'type'); end if;
      if new.debut is distinct from old.debut or new.fin is distinct from old.fin then v_champs := array_append(v_champs, 'dates'); end if;
      if new.lieu  is distinct from old.lieu  then v_champs := array_append(v_champs, 'lieu'); end if;
      if new.notes is distinct from old.notes then v_champs := array_append(v_champs, 'notes'); end if;
      if new.url   is distinct from old.url   then v_champs := array_append(v_champs, 'lien'); end if;
      if cardinality(v_champs) > 0 then
        perform sciboz_notif_emettre('event_updated', new.id,
          v_auteur || ' a modifié l''événement « ' || left(new.titre, 120) || ' » (' || sciboz_notif_dates(new.debut, new.fin)
          || '). Modifié : ' || array_to_string(v_champs, ', ') || '.');
      end if;
    else  -- DELETE : l'événement n'existe plus, donc event_id null (sinon violation de clé étrangère)
      perform sciboz_notif_emettre('event_deleted', null,
        v_auteur || ' a supprimé l''événement « ' || left(old.titre, 120) || ' » (' || sciboz_notif_dates(old.debut, old.fin) || ').');
    end if;
  exception when others then
    raise warning 'sciboz_events_notifier : % (%)', sqlerrm, sqlstate;
  end;
  return null;
end
$$;

drop trigger if exists sciboz_events_notify on public.sciboz_events;
create trigger sciboz_events_notify after insert or update or delete on public.sciboz_events
  for each row execute function public.sciboz_events_notifier();

-- Trigger présences : seul le membre concerné est notifié, et seulement si l'auteur est quelqu'un d'autre.
-- Suppression en cascade d'un événement : l'événement n'existe déjà plus quand la cascade s'exécute, donc aucune notification par présence
-- (la seule notification est « événement supprimé »). Idem pour la suppression d'un compte (le destinataire n'est plus membre).
create or replace function public.sciboz_presence_notifier() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_auteur text;
  v_user uuid;
  v_event uuid;
  v_ev record;
  v_statut text;
  v_debut text;
begin
  if auth.uid() is null then
    return null;
  end if;
  begin
    if tg_op = 'DELETE' then
      v_user := old.user_id; v_event := old.event_id;
    else
      v_user := new.user_id; v_event := new.event_id;
    end if;
    if v_user = auth.uid() then
      return null;
    end if;
    if tg_op = 'UPDATE' and new.statut is not distinct from old.statut then
      return null;
    end if;

    select e.titre, e.debut, e.fin into v_ev from sciboz_events e where e.id = v_event;
    if not found then
      return null;
    end if;
    select coalesce(nullif(btrim(m.prenom), ''), 'Un membre') into v_auteur from sciboz_members m where m.user_id = auth.uid();
    v_auteur := coalesce(v_auteur, 'Un membre');
    v_debut := ' pour « ' || left(v_ev.titre, 120) || ' » (' || sciboz_notif_dates(v_ev.debut, v_ev.fin) || ').';

    if tg_op = 'DELETE' then
      perform sciboz_notif_emettre('presence_changed', v_event, v_auteur || ' a retiré votre réponse de présence' || v_debut, v_user);
    else
      v_statut := case new.statut when 'present' then 'présent(e)' when 'absent' then 'absent(e)' else 'à confirmer' end;
      perform sciboz_notif_emettre('presence_changed', v_event, v_auteur || ' a indiqué que vous êtes ' || v_statut || v_debut, v_user);
    end if;
  exception when others then
    raise warning 'sciboz_presence_notifier : % (%)', sqlerrm, sqlstate;
  end;
  return null;
end
$$;

drop trigger if exists sciboz_presence_notify on public.sciboz_presence;
create trigger sciboz_presence_notify after insert or update or delete on public.sciboz_presence
  for each row execute function public.sciboz_presence_notifier();

-- Droits : la RPC pour authenticated seulement ; helpers et fonctions trigger ne sont appelables par aucun client
-- (le helper accepte un message libre : l'exposer permettrait de forger des notifications).
revoke execute on function public.sciboz_notifs_lues(uuid[]) from anon, public;
grant execute on function public.sciboz_notifs_lues(uuid[]) to authenticated;
revoke execute on function public.sciboz_notif_emettre(text, uuid, text, uuid), public.sciboz_notif_dates(date, date),
  public.sciboz_events_notifier(), public.sciboz_presence_notifier(), public.sciboz_events_keep_author() from anon, authenticated, public;
