-- ARÔMES V&N · type de plat « Pains » et filtre initial du carnet.
-- À appliquer après recettes-base.sql et recettes-ce-soir.sql.
begin;

alter table public.recipes
  drop constraint recipes_course_chk,
  add constraint recipes_course_chk
    check (course in ('entree','plat','dessert','pain','accompagnement','base','boisson','autre')),
  drop constraint recipes_courses_alt_chk,
  add constraint recipes_courses_alt_chk
    check (courses_alt <@ array['entree','plat','dessert','pain','accompagnement','base','boisson','autre']::text[]
           and not (course = any(courses_alt)));

-- NULL correspond à « Tous les types ». Les bases ont déjà leur propre onglet.
alter table public.recipe_profiles
  add column if not exists default_course text
    check (default_course in ('entree','plat','dessert','pain','accompagnement','boisson','autre'));

commit;
