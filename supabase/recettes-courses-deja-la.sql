-- ARÔMES V&N · Liste de courses : « déjà à la maison » (article inutile à acheter, distinct d'un article coché).
-- Rejouable. À appliquer après recettes-phase5.sql. Aucune instruction destructive ; les droits existants (editors update) valent.
-- Un article « déjà là » n'est jamais coché : l'un exclut l'autre.
alter table public.recipe_shopping_items add column if not exists at_home boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.recipe_shopping_items'::regclass and conname = 'recipe_shopping_items_home_chk') then
    execute 'alter table public.recipe_shopping_items add constraint recipe_shopping_items_home_chk check (not (at_home and checked))';
  end if;
end $$;
