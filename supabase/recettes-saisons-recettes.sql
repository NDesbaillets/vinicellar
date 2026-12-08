-- ARÔMES V&N · Saisons proposées pour les 37 recettes du carnet (à valider avant application).
-- À appliquer après recettes-saison-recette.sql. Ne remplit que les recettes dont season_months est vide.
-- Les recettes sans ligne ici (ou avec '{}') restent « toute l'année ».
update public.recipes r
   set season_months = v.m
  from (values
    ('78c2db66-6ac7-43eb-a8aa-dc466450aded'::uuid, '{10,11,12,1,2,3}'::smallint[]),  -- Chäs-Chnöpfli
    ('83adaa62-577a-4435-a20a-a7bfb7124d46', '{9,10,11,12,1,2,3}'),                 -- Compote de pommes (Älplermagronen)
    ('99306884-cf7f-4bc0-8a2b-4b0ef5f71dde', '{11,12}'),                             -- Biscuits de Noël à la cannelle
    ('1ad98b9d-bbcf-40d4-a440-c496744325f5', '{10,11,12,1}'),                       -- Pain d'épices
    ('f2fbd631-ec3b-47a2-88f3-d2842b5b96c6', '{5,6,7,8,9}'),                        -- Riz gluant à la mangue
    ('97d77abe-1f3f-4cac-9fc7-ba093183c331', '{9,10,11,12,1,2,3}'),                 -- Tarte Tatin
    ('ea69d91d-2cff-4dfa-9a7c-dec11e5e1f4c', '{11,12,1}'),                          -- Foie gras sous vide
    ('ac1f165b-1a54-4fb4-8acd-73e488c2d346', '{10,11,12,1,2}'),                     -- Presque cappuccino foie gras champignons
    ('97be5ca7-1a9b-4660-8de7-94a1e9281f53', '{6,7,8,9,10}'),                       -- Aubergine provençale laquée au miso
    ('30f388a2-0b19-4f26-a887-84f5efda76fd', '{10,11,12,1,2,3}'),                   -- Capuns
    ('d511d77b-dbbf-4a07-80fc-74b724846c8b', '{10,11,12,1,2,3}'),                   -- Cordon bleu de pulet à la raclette
    ('d768e1de-40fb-4bd5-b4b0-6c7703d54f3f', '{4,5,6}'),                            -- Filet mignon, sauce moutarde et morilles
    ('e767e2a6-55e5-4283-86ab-8a2ee5061a85', '{10,11,12,1,2,3}'),                   -- Fondue au four au Vacherin Mont-d'Or
    ('0cc177de-9122-4f2e-a90a-4f1153502bed', '{10,11,12,1,2,3}'),                   -- Fondue moitié-moitié
    ('e3d9aa92-4bbc-44eb-8152-d34f03eb1cff', '{9,10,11,12,1,2,3}'),                 -- Ghackets mit Hörnli
    ('1a160097-b68d-491a-90ee-520bc6452312', '{10,11,12,1,2,3}'),                   -- Gnocchi maison au ragù
    ('cab7286a-903b-44d6-ad11-3c08970a5ae1', '{9,10,11,12,1}'),                     -- Joue de bœuf confite, céleri-rave, girolles
    ('8512e6fd-c91c-444a-ae53-470ea3db3e25', '{10,11,12,1,2,3}'),                   -- Lasagnes à la bolognaise
    ('0cd38654-1f23-4318-83df-2ef6aa3bef9d', '{10,11,12,1,2,3}'),                   -- Macaronis d'alpage
    ('569ac983-6c04-4056-b83c-658bb2172540', '{11,12,1,2,3}'),                      -- Mehlsuppe et Chäsbängel
    ('5feec1f6-5d8c-4761-ae49-d3fb8bae6385', '{6,7,8,9,10}'),                       -- Pasta rosso, tomates rôties et burrata
    ('3d46899a-749d-4659-95e8-f7fbf14f8a64', '{6,7,8,9,10}')                        -- Tatin d'aubergines
  ) as v(id, m)
 where r.id = v.id and cardinality(r.season_months) = 0;
