-- ARÔMES V&N · Saison propre à la recette (fondue en hiver, taboulé en été), indépendante des ingrédients.
-- Rejouable. À appliquer après recettes-diversite.sql. Aucune instruction destructive.
-- Objets touchés : recipes (colonne season_months ajoutée), recipe_suggestions (définition en place relue et complétée,
-- sans la recopier : même signature, mêmes colonnes ; sans effet si déjà fait). Aucune table ni fonction de la cave.
-- Règle de score : si la recette a une saison (1 à 11 mois), elle remplace le calcul par ingrédients :
-- mois dedans = 35/35, mois dehors = 5/35. Vide = toute l'année : calcul par ingrédients inchangé.

alter table public.recipes add column if not exists season_months smallint[] not null default '{}';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.recipes'::regclass and conname = 'recipes_season_months_chk') then
    execute $q$alter table public.recipes add constraint recipes_season_months_chk
      check (season_months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[] and cardinality(season_months) <= 12)$q$;
  end if;
end $$;

do $$
declare
  d text;
  f1 text := 'select r.id, r.difficulty, r.time_total_min';
  f2 text := 'select c.id as rid, c.difficulty, c.time_total_min,';
  f3 text := '35 * least(1, (b.ins + 0.5) / (b.tagged + 1) + case when b.short_in then 0.25 else 0 end) as p_saison,';
  f4 text := 'case when s.ins > 0 and s.in_names is not null';
begin
  select pg_get_functiondef(p.oid) into d
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'recipe_suggestions'
     and pg_get_function_identity_arguments(p.oid) like 'p_book_ids uuid[]%';
  if d is null then raise exception 'recipe_suggestions absente'; end if;
  if position('rseason' in d) > 0 then return; end if;
  if position(f1 in d) = 0 or position(f2 in d) = 0 or position(f3 in d) = 0 or position(f4 in d) = 0 then
    raise exception 'définition de recipe_suggestions inattendue : motif introuvable';
  end if;
  d := replace(d, f1, f1 || ', r.season_months as rseason');
  d := replace(d, f2, 'select c.id as rid, c.rseason, c.difficulty, c.time_total_min,');
  d := replace(d, f3,
    'case when cardinality(b.rseason) between 1 and 11 then (case when p_month = any(b.rseason) then 35 else 5 end) '
    || 'else 35 * least(1, (b.ins + 0.5) / (b.tagged + 1) + case when b.short_in then 0.25 else 0 end) end as p_saison,');
  d := replace(d, f4,
    'case when cardinality(s.rseason) between 1 and 11 then (case when p_month = any(s.rseason) then ''Plat de saison'' end) '
    || 'when s.ins > 0 and s.in_names is not null');
  execute d;
end $$;
