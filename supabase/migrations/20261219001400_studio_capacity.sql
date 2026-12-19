-- Figurine Painting at the Art I Do Studio takes 10 guests per session.
-- The Splatter Room keeps its own room of 5.
update public.locations set default_capacity = 10
 where slug = 'art-i-do-studio' and default_capacity is null;
