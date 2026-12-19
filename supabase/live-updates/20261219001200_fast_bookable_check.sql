-- =============================================================================
-- ART I DO · Live update for the EXISTING production project
-- Paste into Supabase Dashboard → SQL Editor and Run, once.
-- Fixes venues showing as not bookable (the check was timing out).
-- =============================================================================
begin;

-- Faster "which venues can take a booking" check.
--
-- The public site calls bookable_location_ids() as the anon role, which has a
-- 3-second statement timeout. Scanning every session in the booking window
-- (with per-room capacity) can exceed that on the hosted database, and a
-- timeout made every venue look unbookable. This version checks a week at a
-- time and stops at the first open session, which is almost always in week one.

create or replace function public.bookable_location_ids()
returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  loc record;
  d date;
  v_end date;
begin
  select public.lagos_today() + s.booking_window_days into v_end from public.settings s where s.id = 1;
  for loc in
    select l.id
    from public.locations l
    where l.status = 'active'
      and exists (
        select 1 from public.location_experiences le
        join public.experiences e on e.id = le.experience_id
        where le.location_id = l.id and e.status = 'active'
          and coalesce(le.price_per_person, e.price_per_person) is not null
      )
    order by l.sort_order
  loop
    d := public.lagos_today();
    while d <= v_end loop
      if exists (
        select 1 from public.get_availability(loc.id, d, d + 6, 1, false) a
        where a.state in ('available', 'limited')
      ) then
        return next loc.id;
        exit;
      end if;
      d := d + 7;
    end loop;
  end loop;
end;
$$;

insert into supabase_migrations.schema_migrations (version, name)
values ('20261219001200', 'fast_bookable_check') on conflict (version) do nothing;

commit;
