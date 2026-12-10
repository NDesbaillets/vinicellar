-- TEAM SCIBOZ · comptes « exclusifs » : accès à /sciboz/ (espace membres) seulement, jamais aux caves, recettes, Eureka, veille, listes d'envies.
-- APPLIQUÉ le 10.12.2026 sur le projet « vinicellar » (migration sciboz_restriction), après test en transaction annulée : compte exclusif = 0 ligne sur les tables de la cave, compte normal inchangé.
-- À exécuter une fois, après sciboz.sql (déjà appliqué). Rejouable.
--
-- Principe : un compte listé dans sciboz_members avec exclusif = true est refusé par une policy RESTRICTIVE ajoutée à chaque
-- table de public (hors sciboz_*) et aux objets Storage hors bucket « sciboz ». Les policies existantes ne sont pas modifiées :
-- une policy restrictive s'ajoute (ET) à elles, elle ne les remplace pas. Les comptes normaux (exclusif = false ou absents de
-- sciboz_members, dont le tien) ne sont pas affectés : is_sciboz_only() leur renvoie false.
-- Les triggers d'inscription (handle_new_user, carnet de recettes) créent encore une cave et un carnet vides pour un nouveau
-- compte ; ils restent inaccessibles au compte exclusif. Pas de modification de ces fonctions.
--
-- Limite connue : les edge functions de la cave (sommelier, identify, recipe-*, watch, sorties-*) vérifient le JWT, pas
-- l'appartenance à Sciboz. Un compte exclusif pourrait les appeler (quotas par personne en place, aucune donnée de la cave
-- accessible). À fermer plus tard en y ajoutant un contrôle is_sciboz_only si tu le souhaites.
-- Limite 2 : une table créée plus tard n'a pas la policy. Rejouer le bloc DO ci-dessous après toute nouvelle table.

alter table public.sciboz_members add column if not exists exclusif boolean not null default false;

create or replace function public.is_sciboz_only() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sciboz_members where user_id = auth.uid() and exclusif)
$$;

revoke execute on function public.is_sciboz_only() from anon, public;
grant execute on function public.is_sciboz_only() to authenticated;

-- ---------------------------------------------------------------- tables de public
do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
      and c.relname not like 'sciboz\_%' escape '\'
  loop
    execute format('drop policy if exists "sciboz exclusif refuse" on public.%I', t.relname);
    execute format(
      'create policy "sciboz exclusif refuse" on public.%I as restrictive for all to authenticated '
      'using (not (select public.is_sciboz_only())) with check (not (select public.is_sciboz_only()))',
      t.relname);
  end loop;
end $$;

-- ---------------------------------------------------------------- Storage : tout sauf le bucket « sciboz »
drop policy if exists "sciboz exclusif refuse" on storage.objects;
create policy "sciboz exclusif refuse" on storage.objects as restrictive for all to authenticated
  using (bucket_id = 'sciboz' or not (select public.is_sciboz_only()))
  with check (bucket_id = 'sciboz' or not (select public.is_sciboz_only()));

-- ---------------------------------------------------------------- ajouter un équipier (À EXÉCUTER À LA MAIN)
-- 1. Supabase, Authentication, Users : créer le compte (e-mail + mot de passe provisoire) ; noter son UUID.
-- 2. Dans l'éditeur SQL :
--   insert into public.sciboz_members (user_id, role, exclusif) values ('<UUID_UTILISATEUR>', 'member', true)
--   on conflict (user_id) do update set exclusif = true;
-- Ton propre compte : role 'owner', exclusif = false (il garde l'accès à tout).
--
-- Contrôle après application (avec le compte exclusif de test) : select count(*) from items → 0 ; insert dans items → refusé ;
-- lecture de sciboz_config → autorisée.
