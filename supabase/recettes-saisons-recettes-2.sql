-- ARÔMES V&N · Saisons des autres recettes (à vérifier, autres carnets, préparations de base). Complète recettes-saisons-recettes.sql.
-- Ne remplit que les recettes dont season_months est vide. Les recettes sans ligne ici restent « toute l'année ».
update public.recipes r
   set season_months = v.m
  from (values
    ('7ff2d4da-7c30-40ab-8c7e-f52c116ee567'::uuid, '{10,11,12,1,2,3}'::smallint[]),  -- Chou rouge aux pommes
    ('e85291a6-6128-4403-817e-738ad1e4b2c4', '{10,11,12,1,2,3}'),                     -- Gratin dauphinois
    ('d5453fa3-67c4-4ed4-900c-1c5abed74a7c', '{10,11,12}'),                           -- Marrons glacés au beurre
    ('ae062e69-7a45-4bb1-baa3-e39cd75f1026', '{10,11,12,1,2,3}'),                     -- Chou rouge mariné à la pomme
    ('21cf0411-9857-48b8-b0f5-82fd524181b1', '{4,5,6,7,8,9}'),                        -- Radis marinés au yuzu
    ('afe5d15f-8381-41e9-a9b2-c8e46d4ef5b5', '{6,7,8,9}'),                            -- Vinaigrette aux framboises
    ('63bd38cf-5460-483f-ba84-14c91d737eb7', '{12,1}'),                               -- Galette des rois
    ('94423dbe-5742-4ce8-85ee-22b5349e54dd', '{11,12,1,2,3}'),                        -- Madeleines d'agrumes
    ('d314ee53-7101-4c9b-b437-8e8aad05a84f', '{11,12,1,2,3}'),                        -- Orangettes
    ('efd4ea13-5ea5-4728-8768-1e4b9252be39', '{9,10,11,12,1,2,3}'),                   -- Tarte aux pommes de Mamie
    ('aa3ae50b-97da-4db3-809f-7a18b6cd3c3d', '{9,10,11,12,1,2,3}'),                   -- Tarte aux pommes de Mamie (doublon)
    ('43539c92-6cad-4fb7-a9e9-1367400042b2', '{9,10,11,12,1,2,3}'),                   -- Tarte fine aux pommes
    ('40c4092d-7c4d-41c4-9f0f-ff2fb09f90fd', '{10,11,12,1,2}'),                       -- Cappuccino de champignons au foie gras
    ('dc70ac53-84fa-432c-a0dd-3348a053894b', '{6,7,8,9,10}'),                         -- Frites d'aubergines
    ('10b0d8e4-95a9-4aed-b4e0-84bc2f760885', '{9,10,11,12,1,2,3,4}'),                 -- Mosaïque de poireaux
    ('ab027821-82a4-4122-8c18-682649dd5b09', '{9,10,11,12,1,2,3,4}'),                 -- Mosaïque de poireaux au nori
    ('059e617b-c4e9-47b0-93ed-b7bbb03edb9b', '{11,12,1}'),                            -- Terrine de foie gras
    ('fa090686-a8d7-4d34-b652-63bad6c5a553', '{6,7,8,9,10}'),                         -- Aubergines laquées teriyaki
    ('631946b2-2db6-4777-86c1-a4df25abf15a', '{6,7,8,9,10}'),
    ('c02aecbe-3da2-4c2b-a584-d20d9f27f1f7', '{6,7,8,9,10}'),
    ('ffab0e3a-ed68-4911-a6d7-ad5bbda9bf2e', '{10,11,12,1,2,3}'),                     -- Bœuf carotte
    ('00638b96-e12a-48c0-80ee-b0a01794eb61', '{10,11,12,1,2,3}'),                     -- Bœuf carottes d'Éric Frechon
    ('638d6ff6-e3ef-449e-824f-059662e6bfcf', '{5,6,7,8,9}'),                          -- Bol de cabillaud, salsa mangue
    ('1a8e36dc-8508-45da-9011-4237b7166de7', '{6,7,8,9,10}'),                         -- Bol de riz à l'aubergine
    ('8835a4dd-4f3d-4ef5-b10e-7437a766a60a', '{9,10,11,12,1}'),                       -- Civet de chevreuil
    ('854a78b4-b3fe-4fb3-a18d-ed4b333cac70', '{6,7,8,9,10}'),                         -- Courgette farcie
    ('8868d112-a087-4b54-a509-41d2f5109adc', '{10,11,12,1,2,3}'),                     -- Gnocchis maison au ragù
    ('34b34fb0-1fdf-4c56-a9e4-7037416de400', '{10,11,12,1,2,3}'),                     -- Le Papet Vaudois
    ('b3112fc6-1db6-42bc-8806-39f669e2a14a', '{8,9,10,11}'),                          -- Maltagliati aux champignons
    ('731b3cac-afde-4a02-8dbf-49b293783ecb', '{9,10,11,12,1,2}'),                     -- Orzo crémeux aux champignons
    ('2c90cddc-1255-46d1-95b3-77f761029745', '{9,10,11,12,1}'),                       -- Orzotto de potimarron
    ('ce608ba8-9d1b-41fb-a000-8106aa869f0d', '{9,10,11,12,1,2,3,4}'),                 -- Quiche aux poireaux
    ('5be9b7c5-29b4-4b98-bddf-9fbf30ae2b96', '{5,6,7,8,9}'),                          -- Wurst-Chäs-Salat
    ('678d0ccb-13dc-4958-802c-63ebc3a5d47e', '{10,11,12,1,2,3}'),                     -- Saucissons vaudois, lentilles
    ('0ba49d40-21ba-4610-925b-48cc7314acc2', '{6,7,8,9,10}'),                         -- Unagi don à l'aubergine
    ('5344ec18-087c-470d-8818-1bc24a2ace6a', '{4,5,6}'),                              -- Vol-au-vent, morilles
    ('0e186096-34ae-4969-88d1-6fcba987b81b', '{10,11,12,1,2,3}'),                     -- Betteraves marinées
    ('452f4e7c-5f11-40d7-99b7-c40890512ca4', '{6,7,8,9,10,11}'),                      -- Chou-fleur mariné
    ('0acf9a87-4716-46ce-9249-9cdd8877766f', '{5,6,7,8,9}'),                          -- Concombres marinés
    ('13ca5842-03b5-4416-af7d-63bfe77e5ece', '{6,7,8,9,10,11}'),                      -- Fenouil mariné
    ('13fdf2b8-e8bb-4d3e-9e9b-3f7164959b24', '{6,7,8,9}'),                            -- Pesto rosso
    ('249081f1-5c17-44af-8f65-7f14f1453c26', '{8,9,10,11}')                           -- Raisins marinés
  ) as v(id, m)
 where r.id = v.id and cardinality(r.season_months) = 0;
