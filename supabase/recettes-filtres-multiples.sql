-- ARÔMES V&N · types de plats affichés à l’ouverture du carnet.
-- À appliquer après recettes-pains.sql.
begin;

-- NULL conserve l’ancienne préférence. Un tableau vide affiche tous les types.
alter table public.recipe_profiles
  add column if not exists default_courses text[]
    check (cardinality(default_courses) <= 7 and
           default_courses <@ array['entree','plat','dessert','pain','accompagnement','boisson','autre']::text[]);

-- Accepte aussi une liste séparée par des virgules dans p_course.
-- La signature et les droits de recipe_search restent identiques.
do $$
declare
  definition text := pg_get_functiondef(
    'public.recipe_search(uuid[],text,text,text,integer,integer,uuid[],uuid[],text[],text[],integer,text,integer)'::regprocedure
  );
  previous_filter text := '(p_course is null or r.course = p_course or p_course = any(r.courses_alt))';
  multiple_filter text := $filter$(p_course is null
       or r.course = any(string_to_array(p_course, ','))
       or r.courses_alt && string_to_array(p_course, ','))$filter$;
begin
  if strpos(definition, multiple_filter) > 0 then return; end if;
  if strpos(definition, previous_filter) = 0 then
    raise exception 'Filtre des types de plats introuvable dans recipe_search';
  end if;
  execute replace(definition, previous_filter, multiple_filter);
end $$;

commit;
