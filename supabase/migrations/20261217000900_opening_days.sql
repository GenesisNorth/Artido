-- Opening days.
--
-- A session runs at a location on a date unless:
--   * the location's weekly schedule closes that session on that weekday
--     (location_weekly_closures), and neither an extra open day
--     (location_open_dates) nor a published What's On event reopens it; or
--   * a dated closure blocks it (blocked_slots: one day, a range, or one session).
--
-- Everything that books goes through slot_blocked(), so the public calendar,
-- create_booking and reschedule_booking all respect the schedule. Sessions that
-- don't run are left out of get_availability, so the public never sees them.

create table public.location_weekly_closures (
  location_id          uuid not null references public.locations (id) on delete cascade,
  weekday              smallint not null check (weekday between 1 and 7),  -- ISO: 1 = Monday, 7 = Sunday
  session_template_id  uuid not null references public.session_templates (id) on delete cascade,
  created_at           timestamptz not null default now(),
  primary key (location_id, weekday, session_template_id)
);

create table public.location_open_dates (
  id           uuid primary key default gen_random_uuid(),
  location_id  uuid not null references public.locations (id) on delete cascade,
  open_date    date not null,
  reason       text,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (location_id, open_date)
);

alter table public.location_weekly_closures enable row level security;
alter table public.location_open_dates enable row level security;

do $$
declare t text;
begin
  foreach t in array array['location_weekly_closures', 'location_open_dates'] loop
    execute format($f$
      create policy "staff read %1$s" on public.%1$I for select to authenticated using (public.is_staff());
      create policy "staff insert %1$s" on public.%1$I for insert to authenticated with check (public.is_staff());
      create policy "staff update %1$s" on public.%1$I for update to authenticated
        using (public.is_staff()) with check (public.is_staff());
      create policy "staff delete %1$s" on public.%1$I for delete to authenticated using (public.is_staff());
      create trigger %2$I after insert or update or delete on public.%1$I
        for each row execute function public.audit_row();
    $f$, t, t || '_audit');
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Does this session run on this date (weekly schedule + exceptions)?
-- ---------------------------------------------------------------------------
create or replace function public.slot_runs(p_location uuid, p_date date, p_tmpl uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select
    not exists (
      select 1 from public.location_weekly_closures w
      where w.location_id = p_location
        and w.weekday = extract(isodow from p_date)::smallint
        and w.session_template_id = p_tmpl
    )
    or exists (
      select 1 from public.location_open_dates o
      where o.location_id = p_location and o.open_date = p_date
    )
    or exists (
      select 1 from public.events e
      where e.location_id = p_location and e.event_date = p_date
        and e.session_template_id = p_tmpl and e.published
    );
$$;

create or replace function public.slot_blocked(p_location uuid, p_date date, p_tmpl uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocked_slots bs
    where bs.location_id = p_location and bs.blocked_date = p_date
      and (bs.session_template_id is null or bs.session_template_id = p_tmpl)
  )
  or not public.slot_runs(p_location, p_date, p_tmpl);
$$;

-- Same as before, but sessions that don't run that day are left out entirely.
create or replace function public.get_availability(
  p_location uuid,
  p_from date,
  p_to date,
  p_guests integer default 1,
  p_has_under_18 boolean default false
)
returns table (
  session_date date,
  session_template_id uuid,
  label text,
  start_time time,
  starts_at timestamptz,
  open_to_under_18 boolean,
  capacity integer,
  remaining integer,
  state text,
  event_id uuid,
  event_title text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.settings;
  loc_active boolean;
  v_from date := greatest(p_from, public.lagos_today());
  v_to date;
begin
  select * into s from public.settings where id = 1;
  v_to := least(p_to, public.lagos_today() + s.booking_window_days);
  select l.status = 'active' into loc_active from public.locations l where l.id = p_location;
  if not coalesce(loc_active, false) or v_to < v_from then
    return;
  end if;

  return query
  with days as (
    select d::date as d from generate_series(v_from, v_to, interval '1 day') d
  ),
  slots as (
    select
      days.d,
      t.id as tmpl,
      t.label,
      t.start_time,
      public.lagos_instant(days.d, t.start_time) as starts_at,
      t.open_to_under_18,
      public.slot_capacity(p_location, days.d, t.id) as cap,
      public.slot_used(p_location, days.d, t.id) as used,
      public.slot_blocked(p_location, days.d, t.id) as blocked,
      ev.id as ev_id,
      ev.title as ev_title,
      t.sort_order
    from days
    cross join public.session_templates t
    left join public.events ev
      on ev.location_id = p_location and ev.event_date = days.d
     and ev.session_template_id = t.id and ev.published
    where t.active
      and public.slot_runs(p_location, days.d, t.id)
  )
  select
    sl.d,
    sl.tmpl,
    sl.label,
    sl.start_time,
    sl.starts_at,
    sl.open_to_under_18,
    sl.cap,
    greatest(coalesce(sl.cap, 0) - sl.used, 0),
    case
      when sl.cap is null or sl.cap = 0 or sl.blocked
        or sl.starts_at <= now() + make_interval(mins => s.booking_cutoff_minutes) then 'closed'
      when sl.cap - sl.used <= 0 then 'sold_out'
      when p_has_under_18 and not sl.open_to_under_18 then 'adults_only'
      when sl.cap - sl.used < greatest(p_guests, 1) then 'too_small'
      when sl.cap - sl.used <= s.limited_threshold
        or (sl.cap - sl.used)::numeric < sl.cap * 0.35 then 'limited'
      else 'available'
    end,
    sl.ev_id,
    sl.ev_title
  from slots sl
  order by sl.d, sl.sort_order, sl.start_time;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff tools
-- ---------------------------------------------------------------------------

-- Replace a location's weekly schedule in one go.
-- p_closed: [{"weekday": 1, "session": "<template uuid>"}, ...] = the sessions NOT offered.
create or replace function public.save_weekly_schedule(p_location uuid, p_closed jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_staff();
  if jsonb_typeof(coalesce(p_closed, '[]'::jsonb)) <> 'array' then
    perform public.raise_app('INVALID_INPUT', 'The schedule could not be read. Please try again.');
  end if;
  delete from public.location_weekly_closures where location_id = p_location;
  insert into public.location_weekly_closures (location_id, weekday, session_template_id)
  select p_location, (x ->> 'weekday')::smallint, (x ->> 'session')::uuid
  from jsonb_array_elements(coalesce(p_closed, '[]'::jsonb)) x
  on conflict do nothing;
end;
$$;

-- Close one day or a run of days, for one location or several. Returns days closed.
create or replace function public.add_closures(
  p_locations uuid[], p_from date, p_to date, p_tmpl uuid default null, p_reason text default null
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_to date := coalesce(p_to, p_from);
  n integer;
begin
  perform public.require_staff();
  if p_from is null or coalesce(array_length(p_locations, 1), 0) = 0 then
    perform public.raise_app('INVALID_INPUT', 'Choose a date to close.');
  end if;
  if p_from < public.lagos_today() then
    perform public.raise_app('INVALID_INPUT', 'Closures start today or later.');
  end if;
  if v_to < p_from then
    perform public.raise_app('INVALID_INPUT', 'The end date is before the start date.');
  end if;
  if v_to - p_from > 366 then
    perform public.raise_app('INVALID_INPUT', 'Close at most a year at a time.');
  end if;
  insert into public.blocked_slots (location_id, blocked_date, session_template_id, reason, created_by)
  select l, d::date, p_tmpl, nullif(trim(p_reason), ''), auth.uid()
  from unnest(p_locations) l
  cross join generate_series(p_from, v_to, interval '1 day') d
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Live bookings that now sit on a closed day or session (still booked; staff decide).
create or replace function public.bookings_on_closed_slots(p_location uuid default null)
returns table (id uuid, reference text, location_id uuid, session_date date, session_label text, status text, organiser_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();
  return query
  select b.id, b.reference, b.location_id, b.session_date, t.label, b.status::text, b.organiser_name
  from public.bookings b
  join public.session_templates t on t.id = b.session_template_id
  where (p_location is null or b.location_id = p_location)
    and b.session_date >= public.lagos_today()
    and (
      b.status in ('confirmed', 'rescheduled', 'awaiting_verification')
      or (b.status = 'pending_payment' and b.hold_expires_at > now())
    )
    and public.slot_blocked(b.location_id, b.session_date, b.session_template_id)
  order by b.session_date, t.start_time;
end;
$$;

revoke execute on function
  public.slot_runs(uuid, date, uuid),
  public.save_weekly_schedule(uuid, jsonb),
  public.add_closures(uuid[], date, date, uuid, text),
  public.bookings_on_closed_slots(uuid)
from public, anon, authenticated;

grant execute on function
  public.save_weekly_schedule(uuid, jsonb),
  public.add_closures(uuid[], date, date, uuid, text),
  public.bookings_on_closed_slots(uuid)
to authenticated;

grant execute on function
  public.slot_runs(uuid, date, uuid),
  public.save_weekly_schedule(uuid, jsonb),
  public.add_closures(uuid[], date, date, uuid, text),
  public.bookings_on_closed_slots(uuid)
to service_role;
