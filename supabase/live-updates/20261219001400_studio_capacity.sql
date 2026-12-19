-- =============================================================================
-- ART I DO · Live update for the EXISTING production project
-- Paste into Supabase Dashboard → SQL Editor and Run, once.
-- Figurine Painting at the Art I Do Studio: 10 guests per session.
-- =============================================================================
begin;

update public.locations set default_capacity = 10
 where slug = 'art-i-do-studio' and default_capacity is null;

insert into supabase_migrations.schema_migrations (version, name)
values ('20261219001400', 'studio_capacity') on conflict (version) do nothing;

commit;
