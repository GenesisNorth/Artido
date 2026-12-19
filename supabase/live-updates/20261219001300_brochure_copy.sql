-- =============================================================================
-- ART I DO · Live update for the EXISTING production project
-- Paste into Supabase Dashboard → SQL Editor and Run, once.
-- Figurine Painting and Splatter Room copy from the brochure.
-- =============================================================================
begin;

-- Figurine Painting copy from the December 2026 brochure. Only rows that still
-- carry the original seed text are changed, so owner edits are kept.

update public.experiences
   set short_desc = 'Pick it. Paint it. Make it yours.',
       description = 'Choose a figurine and turn it into your own personalised masterpiece. Minimalist, maximalist or just experimenting, there are no rules. Your figurine. Your colours. Your imagination.',
       inclusions = array[
         'Over 20 figurine designs to choose from',
         'More than 100 colours to explore',
         'The Art I Do Universe icebreaker and a character card',
         'Paints, brushes, materials and aprons provided',
         'Guidance from the Art I Do team throughout',
         'Food platters and drinks',
         'Your finished piece to take home',
         'A two-hour session'
       ]
 where slug = 'figurine-painting'
   and short_desc = 'Pick a figurine, paint it your way and take it home.';

update public.experiences
   set inclusions = array[
         'The Art I Do Universe icebreaker and a character card',
         'Full protective gear',
         'Paints and equipment',
         'Your splatter canvas to take home',
         'Help from the Art I Do team',
         'Food platters and drinks',
         'A two-hour session, up to 5 guests'
       ]
 where slug = 'the-splatter-room'
   and inclusions[1] = 'The Art I Do Universe icebreaker and a character card'
   and inclusions[2] = 'Your splatter canvas to take home';

insert into supabase_migrations.schema_migrations (version, name)
values ('20261219001300', 'brochure_copy') on conflict (version) do nothing;

commit;
