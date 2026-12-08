-- ARÔMES V&N · Diversité des suggestions « Ce soir » : tirage pondéré, pénalité « déjà proposée », saisons et catalogue.
-- Rejouable. À appliquer après recettes-ce-soir.sql. Applicable depuis un téléphone : ce script ne contient aucune
-- instruction destructive (le seul delete porte sur les lignes de plus de 30 jours de recipe_suggestion_shown, dans
-- recipe_log_shown, limité à l'utilisateur courant). Aucune signature de fonction existante n'est modifiée.
-- Objets touchés : recipe_suggest_courses (create or replace, même signature et mêmes colonnes), recipe_ingredients_catalog
-- (saisons vides complétées, entrées manquantes ajoutées), recipe_ingredient_lines (catalog_id null rattaché) ;
-- créés : recipe_suggestion_shown, recipe_log_shown.

-- ---------------------------------------------------------------- recipe_suggestion_shown
create table if not exists public.recipe_suggestion_shown (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  shown_on date not null default (now() at time zone 'Europe/Zurich')::date,
  primary key (user_id, recipe_id, shown_on)
);
create index if not exists recipe_suggestion_shown_user_day_idx on public.recipe_suggestion_shown (user_id, shown_on);
create index if not exists recipe_suggestion_shown_recipe_idx on public.recipe_suggestion_shown (recipe_id);

alter table public.recipe_suggestion_shown enable row level security;
drop policy if exists "own select" on public.recipe_suggestion_shown;
create policy "own select" on public.recipe_suggestion_shown for select to authenticated using (user_id = auth.uid());
drop policy if exists "own insert" on public.recipe_suggestion_shown;
create policy "own insert" on public.recipe_suggestion_shown for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "own delete" on public.recipe_suggestion_shown;
create policy "own delete" on public.recipe_suggestion_shown for delete to authenticated using (user_id = auth.uid());

revoke all on public.recipe_suggestion_shown from anon, public;
grant select, insert, delete on public.recipe_suggestion_shown to authenticated;

-- ---------------------------------------------------------------- recipe_log_shown
-- Note les recettes montrées aujourd'hui (max 20, seulement celles visibles par RLS) ; purge les lignes > 30 jours.
create or replace function public.recipe_log_shown(p_recipe_ids uuid[])
returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  delete from recipe_suggestion_shown
   where user_id = auth.uid()
     and shown_on < (now() at time zone 'Europe/Zurich')::date - 30;
  if p_recipe_ids is null or cardinality(p_recipe_ids) = 0 then return; end if;
  insert into recipe_suggestion_shown (user_id, recipe_id)
  select auth.uid(), r.id
    from recipes r
   where r.id in (select distinct x from unnest(p_recipe_ids[1:20]) x)
  on conflict do nothing;
end $$;

revoke execute on function public.recipe_log_shown(uuid[]) from anon, public;
grant execute on function public.recipe_log_shown(uuid[]) to authenticated;

-- ---------------------------------------------------------------- recipe_suggest_courses : tirage pondéré
-- Même contrat que dans recettes-ce-soir.sql. Le lot filtré (100 meilleures suggestions) est ordonné par clé
-- d'Efraimidis-Spirakis : key = ln(u) / w, décroissant. u est dérivé du hachage (utilisateur, jour Zurich, recette),
-- donc stable pour un utilisateur et un jour : le préfixe de taille n ne dépend pas de p_limit. w = exp((score - max)/8),
-- ×0.35 si montrée dans les 3 jours avant aujourd'hui, ×0.6 si sa dernière apparition date de 4 à 7 jours.
-- Les lignes d'aujourd'hui sont ignorées pour garder l'ordre stable pendant la journée.
create or replace function public.recipe_suggest_courses(
  p_book_ids uuid[],
  p_for_users uuid[] default null,
  p_month int default extract(month from (now() at time zone 'Europe/Zurich'))::int,
  p_limit int default 12,
  p_weekday boolean default (extract(isodow from (now() at time zone 'Europe/Zurich')) <= 5),
  p_guest_ids uuid[] default null,
  p_hide_served boolean default false,
  p_courses text[] default array['plat']
)
returns table (recipe_id uuid, score numeric, raisons text[], deja_servi text, course text)
language plpgsql stable security invoker set search_path = public as $$
#variable_conflict use_column
declare
  lim int := least(greatest(coalesce(p_limit, 12), 1), 100);
  crs text[] := coalesce(nullif(p_courses, '{}'), array['plat']);
  uid text := auth.uid()::text;
  today date := (now() at time zone 'Europe/Zurich')::date;
begin
  if auth.uid() is null then return; end if;
  return query
  with base as (
    select s.recipe_id, s.score, s.raisons, s.deja_servi, r.course
      from public.recipe_suggestions(p_book_ids, p_for_users, p_month, 100, p_weekday, p_guest_ids, p_hide_served)
           as s(recipe_id, score, raisons, deja_servi)
      join recipes r on r.id = s.recipe_id
     where r.course = any(crs)
        or r.courses_alt && crs
        or (r.course is null and 'plat' = any(crs))
  ),
  mx as (select coalesce(max(b.score), 0) as m from base b),
  keyed as (
    select b.recipe_id, b.score, b.raisons, b.deja_servi, b.course,
           -- u dans ]0,1[ : hachage 64 bits décalé en non signé, +0.5 puis / 2^64
           (hashtextextended(uid || ':' || today::text || ':' || b.recipe_id::text, 0)::numeric
              + 9223372036854775808 + 0.5) / 18446744073709551616 as u,
           exp((coalesce(b.score, 0) - mx.m) / 8.0)
             * case when sh.last_on >= today - 3 then 0.35
                    when sh.last_on >= today - 7 then 0.6
                    else 1 end as w
      from base b
     cross join mx
      left join lateral (
        select max(z.shown_on) as last_on
          from recipe_suggestion_shown z
         where z.user_id = auth.uid() and z.recipe_id = b.recipe_id and z.shown_on < today
      ) sh on true
  )
  select k.recipe_id, k.score, k.raisons, k.deja_servi, k.course
    from keyed k
   order by ln(k.u) / k.w desc, k.recipe_id
   limit lim;
end $$;

grant execute on function
  public.recipe_suggest_courses(uuid[], uuid[], int, int, boolean, uuid[], boolean, text[])
  to authenticated;

-- ---------------------------------------------------------------- saisons : entrées neuves
-- Table de saisons (nom, mois, saison courte). Les entrées absentes (nom ou alias, sans accents ni casse) sont créées ;
-- celles qui existent déjà ne sont jamais écrasées (voir plus bas : mise à jour seulement si season_months est vide).
drop table if exists pg_temp._recipe_seasons;
create temporary table _recipe_seasons (name text, months smallint[], short boolean, aisle text);
insert into _recipe_seasons values
  ('orange',    array[11,12,1,2,3]::smallint[],            false, 'fruits_legumes'),
  ('mangue',    array[5,6,7,8]::smallint[],                false, 'fruits_legumes'),
  ('fenouil',   array[6,7,8,9,10,11]::smallint[],          false, 'fruits_legumes'),
  ('betterave', array[6,7,8,9,10,11,12,1,2]::smallint[],   false, 'fruits_legumes'),
  ('bette',     array[5,6,7,8,9,10,11]::smallint[],        false, 'fruits_legumes'),
  ('raisin',    array[8,9,10]::smallint[],                 false, 'fruits_legumes'),
  ('truffe',    array[10,11,12,1,2,3]::smallint[],         true,  'fruits_legumes'),
  ('morille',   array[4,5]::smallint[],                    true,  'fruits_legumes'),
  ('ciboulette',array[4,5,6,7,8,9,10]::smallint[],         false, 'fruits_legumes'),
  ('aneth',     array[5,6,7,8,9]::smallint[],              false, 'fruits_legumes'),
  ('estragon',  array[5,6,7,8,9]::smallint[],              false, 'fruits_legumes');

-- Entrées proposées non validées, comme le fait un utilisateur (policy « authenticated propose »).
insert into public.recipe_ingredients_catalog (name, aisle, season_months, short_season, validated)
select s.name, s.aisle, s.months, s.short, false
  from _recipe_seasons s
 where not exists (
   select 1 from public.recipe_ingredients_catalog c
    where lower(public.f_unaccent(c.name)) = lower(public.f_unaccent(s.name))
       or exists (select 1 from unnest(c.aliases) a where lower(public.f_unaccent(a)) = lower(public.f_unaccent(s.name))))
on conflict do nothing;

-- Saisons : seulement si vides, par nom canonique exact.
update public.recipe_ingredients_catalog c
   set season_months = s.months,
       short_season = s.short
  from _recipe_seasons s
 where lower(public.f_unaccent(c.name)) = lower(public.f_unaccent(s.name))
   and cardinality(c.season_months) = 0;

-- ---------------------------------------------------------------- rattachement des lignes orphelines
-- Correspondance explicite (label_original en minuscules -> nom de catalogue). Cible absente = ligne ignorée.
drop table if exists pg_temp._recipe_line_map;
create temporary table _recipe_line_map (label text, target text);
insert into _recipe_line_map values
  ('feuille de laurier','laurier'),
  ('vinaigre de vin blanc','vinaigre'),
  ('vinaigre de vin rouge','vinaigre'),
  ('vinaigre de vin (ou autre)','vinaigre'),
  ('vinaigre de cidre de pomme','vinaigre de cidre'),
  ('bouillon','bouillon de légumes'),
  ('grains de poivre noir','poivre noir'),
  ('grains de poivre','poivre noir'),
  ('bâton de cannelle','cannelle'),
  ('cannelle en poudre','cannelle'),
  ('étoile de badiane','badiane'),
  ('demi-crème','crème'),
  ('crème demi-épaisse (half cream)','crème'),
  ('crème épaisse','crème'),
  ('crème liquide entière','crème'),
  ('beurre pour la cuisson','beurre'),
  ('beurre à température ambiante','beurre'),
  ('beurre doux non salé','beurre'),
  ('beurre mou','beurre'),
  ('beurre pour la sauce','beurre'),
  ('beurre clarifié (bratbutter)','beurre clarifié'),
  ('champignons','champignon de Paris'),
  ('champignons, en dés','champignon de Paris'),
  ('champignons shiitake, émincés','shiitake'),
  ('shiitake séchés','shiitake'),
  ('morilles séchées','morille'),
  ('ciboulette finement ciselée','ciboulette'),
  ('ciboulette finement ciselée, pour garnir','ciboulette'),
  ('ciboulette finement hachée','ciboulette'),
  ('coriandre (quelques feuilles)','coriandre fraîche'),
  ('graines de cumin','cumin'),
  ('graines de sésame','graine de sésame'),
  ('zeste d''orange','orange'),
  ('zeste de citron','citron'),
  ('jus de citron','citron'),
  ('jus d''un demi-citron','citron'),
  ('quartiers de citron','citron'),
  ('gousse d''ail','ail'),
  ('gousse d''ail coupée en lamelles','ail'),
  ('gousses d''ail, râpées','ail'),
  ('ail semoule','ail'),
  ('échalotes finement ciselées','échalote'),
  ('échalotes finement coupées en dés','échalote'),
  ('grosse échalote, hachée finement','échalote'),
  ('gros oignons','oignon'),
  ('oignon rouge en fines lamelles','oignon rouge'),
  ('jaune d''œuf','œuf'),
  ('blanc d''œuf','œuf'),
  ('œufs au plat','œuf'),
  ('gingembre frais','gingembre'),
  ('tranches de gingembre hachées','gingembre'),
  ('huile d''olive extra vierge','huile d''olive'),
  ('persil finement haché','persil'),
  ('persil frais haché','persil'),
  ('romarin frais','romarin'),
  ('petits brins de romarin','romarin'),
  ('fenouil (bulbe)','fenouil'),
  ('betteraves cuites','betterave'),
  ('feuilles de bette (mangold)','bette'),
  ('chou-fleur (fleurettes)','chou-fleur'),
  ('truffe','truffe'),
  ('raisins sans pépins','raisin'),
  ('pommes boskoop','pomme'),
  ('pomme ferme','pomme'),
  ('pommes pelées (acidulées et douces)','pomme'),
  ('pommes pelées (acidulées et sucrées)','pomme'),
  ('compote de pomme','pomme'),
  ('poireaux lavés et coupés en morceaux de 2 à 3 cm','poireau'),
  ('pommes de terre (patates) épluchées et coupées en morceaux','pomme de terre'),
  ('pommes de terre moyennes cuites la veille','pomme de terre'),
  ('aneth (tiges et feuilles)','aneth'),
  ('sauce soja claire','sauce soja'),
  ('sauce soja tamari','sauce soja'),
  ('miso','miso blanc'),
  ('miso clair','miso blanc'),
  ('farine blanche (type 405/550)','farine'),
  ('farine de blé classique','farine'),
  ('farine type 45','farine'),
  ('lait entier à température ambiante','lait'),
  ('bacon','lard'),
  ('lard en lanières','lard'),
  ('cabillaud (de bonne qualité)','cabillaud'),
  ('émincé de veau','veau'),
  ('veau émincé','veau'),
  ('jambon','jambon blanc'),
  ('tranches de jambon cuit (saftschinken)','jambon blanc'),
  ('porc haché (échine)','porc'),
  ('viande hachée (mélange bœuf-porc)','bœuf haché'),
  ('gruyère aop râpé','gruyère'),
  ('fromage à raclette','raclette'),
  ('appenzeller coupé en fins rectangles','appenzeller'),
  ('macaronis','pâte alimentaire'),
  ('hörnli (macaronis)','pâte alimentaire'),
  ('tagliatelles','pâte alimentaire');

update public.recipe_ingredient_lines l
   set catalog_id = c.id
  from _recipe_line_map m
  join public.recipe_ingredients_catalog c on lower(public.f_unaccent(c.name)) = lower(public.f_unaccent(m.target))
 where l.catalog_id is null
   and lower(replace(l.label_original, '’', '''')) = m.label;

-- 2c : chaque libellé devient alias de sa cible, pour que les imports futurs rattachent seuls (findCatalog compare
-- nom canonique et alias). Ignoré si le libellé est déjà nom ou alias d'une entrée quelconque (pas d'ambiguïté).
update public.recipe_ingredients_catalog c
   set aliases = c.aliases || a.labels
  from (
    select c2.id, array_agg(distinct m.label) as labels
      from _recipe_line_map m
      join public.recipe_ingredients_catalog c2 on lower(public.f_unaccent(c2.name)) = lower(public.f_unaccent(m.target))
     where not exists (
       select 1 from public.recipe_ingredients_catalog x
        where lower(public.f_unaccent(x.name)) = lower(public.f_unaccent(m.label))
           or exists (select 1 from unnest(x.aliases) al where lower(public.f_unaccent(al)) = lower(public.f_unaccent(m.label))))
     group by c2.id
  ) a
 where c.id = a.id;

drop table if exists pg_temp._recipe_seasons;
drop table if exists pg_temp._recipe_line_map;

-- ---------------------------------------------------------------- contrôle (à lancer à la main)
-- select (select count(*) from public.recipe_ingredient_lines where catalog_id is null) as lignes_orphelines,
--        (select count(*) from public.recipe_ingredients_catalog where cardinality(season_months) > 0) as entrees_avec_saison;
