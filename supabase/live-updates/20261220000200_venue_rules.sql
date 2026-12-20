-- =============================================================================
-- ART I DO · Live update for the EXISTING production project
-- Paste into Supabase Dashboard → SQL Editor and Run, once.
-- 2.5-hour sessions, Sally's 18+ / 10 guests / no 9 PM, Studio 12 guests,
-- The Squad (4) for the Splatter Room, no discounts, session times in the FAQ.
-- All or nothing: if anything fails, nothing changes.
-- =============================================================================
begin;

-- =============================================================================
-- ART I DO · Venue rules (December 2026)
--  * Sessions are 2.5 hours: 12:00, 15:00, 18:00 and 21:00 (Lagos time).
--    Sally's has no 9 PM session (a weekly closure, editable in admin).
--  * Sally's is 18+ at every session (locations.adults_only).
--  * Sally's takes 10 guests a session; the Studio's Figurine Painting takes 12.
--  * Booking types can be limited to some experiences (packages.experience_ids).
--    New: The Squad, exactly 4 guests, for the Splatter Room (room of 5).
--    The Crew is Figurine Painting only. No group discounts.
--  * Copy: 2.5-hour sessions, no "couples", session times in the FAQ.
-- =============================================================================

alter table public.locations add column adults_only boolean not null default false;
comment on column public.locations.adults_only is 'No under-18s at any session here.';

alter table public.packages add column experience_ids uuid[] not null default '{}';
comment on column public.packages.experience_ids is 'Experiences this booking type is for. Empty = every experience.';

-- ---------------------------------------------------------------------------
-- Availability and booking: respect adults-only venues and package limits.
-- (Bodies otherwise unchanged from 20261219001100.)
-- ---------------------------------------------------------------------------
create or replace function public.get_availability(
  p_location uuid,
  p_from date,
  p_to date,
  p_guests integer default 1,
  p_has_under_18 boolean default false,
  p_experience uuid default null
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
  v_adults boolean;
  v_from date := greatest(p_from, public.lagos_today());
  v_to date;
begin
  select * into s from public.settings where id = 1;
  v_to := least(p_to, public.lagos_today() + s.booking_window_days);
  select l.status = 'active', l.adults_only into loc_active, v_adults from public.locations l where l.id = p_location;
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
      (t.open_to_under_18 and not coalesce(v_adults, false)) as open_to_under_18,
      case when p_experience is null then public.slot_capacity(p_location, days.d, t.id)
           else public.room_capacity(p_location, days.d, t.id, p_experience) end as cap,
      case when p_experience is null then public.slot_used(p_location, days.d, t.id)
           else public.room_used(p_location, days.d, t.id, p_experience) end as used,
      public.slot_blocked(p_location, days.d, t.id) as blocked,
      ev.id as ev_id,
      ev.title as ev_title,
      -- A published event reserves the session for its own experience.
      (p_experience is not null and ev.id is not null and ev.experience_id <> p_experience) as reserved,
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
      when sl.cap is null or sl.cap = 0 or sl.blocked or sl.reserved
        or sl.starts_at <= now() + make_interval(mins => s.booking_cutoff_minutes) then 'closed'
      when sl.cap - sl.used <= 0 then 'sold_out'
      when p_has_under_18 and not sl.open_to_under_18 then 'adults_only'
      when sl.cap - sl.used < greatest(p_guests, 1) then 'too_small'
      when sl.cap - sl.used <= s.limited_threshold
        or (sl.cap - sl.used)::numeric < sl.cap * 0.35 then 'limited'
      else 'available'
    end,
    case when sl.reserved then null else sl.ev_id end,
    case when sl.reserved then null else sl.ev_title end
  from slots sl
  order by sl.d, sl.sort_order, sl.start_time;
end;
$$;

create or replace function public.create_booking(p jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.settings;
  v_loc public.locations;
  v_exp public.experiences;
  v_pkg public.packages;
  v_tmpl public.session_templates;
  v_event public.events;
  v_date date := (p ->> 'session_date')::date;
  v_guests int := (p ->> 'guests')::int;
  v_u18 boolean := coalesce((p ->> 'has_under_18')::boolean, false);
  v_u18_count int := nullif(p ->> 'under_18_count', '')::int;
  v_u18_ages text := nullif(trim(p ->> 'under_18_ages'), '');
  v_name text := nullif(trim(p ->> 'organiser_name'), '');
  v_email text := lower(nullif(trim(p ->> 'organiser_email'), ''));
  v_whatsapp text := nullif(regexp_replace(coalesce(p ->> 'organiser_whatsapp', ''), '[^0-9+]', '', 'g'), '');
  v_allergies text[] := coalesce(array(select jsonb_array_elements_text(p -> 'allergies')), '{}');
  v_dietary text[] := coalesce(array(select jsonb_array_elements_text(p -> 'dietary')), '{}');
  v_notes text := nullif(trim(p ->> 'allergy_notes'), '');
  v_addons jsonb := coalesce(p -> 'addons', '[]'::jsonb);
  v_starts timestamptz;
  v_cap int;
  v_used int;
  v_quote jsonb;
  v_ref text;
  v_token text;
  v_id uuid;
  v_hold timestamptz;
  line jsonb;
begin
  select * into s from public.settings where id = 1;

  if coalesce((p ->> 'terms_accepted')::boolean, false) is not true then
    perform public.raise_app('TERMS_REQUIRED', 'Please accept the booking terms to continue.');
  end if;
  if v_name is null or length(v_name) > 120 then
    perform public.raise_app('INVALID_NAME', 'Please enter your full name.');
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    perform public.raise_app('INVALID_EMAIL', 'Please enter a valid email address.');
  end if;
  if not public.valid_allergies(v_allergies) or not public.valid_dietary(v_dietary) then
    perform public.raise_app('INVALID_ALLERGIES', 'Please choose allergies and dietary needs from the list.');
  end if;

  select * into v_loc from public.locations where id = (p ->> 'location_id')::uuid;
  if v_loc.id is null or v_loc.status <> 'active' then
    perform public.raise_app('LOCATION_UNAVAILABLE', 'This studio isn''t taking bookings right now.');
  end if;

  select e.* into v_exp from public.experiences e
  join public.location_experiences le on le.experience_id = e.id and le.location_id = v_loc.id
  where e.id = (p ->> 'experience_id')::uuid;
  if v_exp.id is null or v_exp.status <> 'active' then
    perform public.raise_app('EXPERIENCE_UNAVAILABLE', 'This experience isn''t available at this studio.');
  end if;

  select * into v_pkg from public.packages where id = (p ->> 'package_id')::uuid and active;
  if v_pkg.id is null then
    perform public.raise_app('INVALID_PACKAGE', 'Please choose a booking type.');
  end if;
  if cardinality(v_pkg.experience_ids) > 0 and not (v_exp.id = any (v_pkg.experience_ids)) then
    perform public.raise_app('INVALID_PACKAGE', format('%s isn''t available for %s. Please choose another booking type.', v_pkg.name, v_exp.name));
  end if;
  if v_guests is null or v_guests < v_pkg.min_guests or v_guests > v_pkg.max_guests then
    perform public.raise_app('INVALID_GUESTS',
      case when v_pkg.min_guests = v_pkg.max_guests
        then format('%s is for exactly %s guests.', v_pkg.name, v_pkg.min_guests)
        else format('%s is for %s to %s guests.', v_pkg.name, v_pkg.min_guests, v_pkg.max_guests) end);
  end if;

  if v_u18 then
    if v_u18_count is null or v_u18_count < 1 or v_u18_count > v_guests then
      perform public.raise_app('INVALID_UNDER_18', 'Please tell us how many guests are under 18.');
    end if;
    if v_u18_ages is null then
      perform public.raise_app('INVALID_UNDER_18', 'Please tell us the ages of the under-18s.');
    end if;
  else
    v_u18_count := null;
    v_u18_ages := null;
  end if;

  select * into v_tmpl from public.session_templates where id = (p ->> 'session_template_id')::uuid and active;
  if v_tmpl.id is null or v_date is null then
    perform public.raise_app('INVALID_SESSION', 'Please choose a date and session.');
  end if;
  if v_u18 and v_loc.adults_only then
    perform public.raise_app('ADULTS_ONLY', format('%s is 18+ at every session. Groups with under-18s can book the Art I Do Studio.', v_loc.name));
  end if;
  if v_u18 and not v_tmpl.open_to_under_18 then
    perform public.raise_app('ADULTS_ONLY', 'This is an 18+ session. Groups with under-18s can book daytime sessions.');
  end if;

  v_starts := public.lagos_instant(v_date, v_tmpl.start_time);
  if v_starts <= now() + make_interval(mins => s.booking_cutoff_minutes)
     or v_date > public.lagos_today() + s.booking_window_days then
    perform public.raise_app('SLOT_CLOSED', 'This session can''t be booked any more. Please choose another.');
  end if;

  select * into v_event from public.events
  where location_id = v_loc.id and event_date = v_date and session_template_id = v_tmpl.id and published;
  if v_event.id is not null and v_event.experience_id <> v_exp.id then
    perform public.raise_app('SLOT_CLOSED', 'This session is reserved for a special event.');
  end if;

  -- ---- critical section: one booking at a time per slot ------------------
  perform public.slot_lock(v_loc.id, v_date, v_tmpl.id);

  if public.slot_blocked(v_loc.id, v_date, v_tmpl.id) then
    perform public.raise_app('SLOT_CLOSED', 'This session is closed. Please choose another.');
  end if;
  v_cap := public.room_capacity(v_loc.id, v_date, v_tmpl.id, v_exp.id);
  v_used := public.room_used(v_loc.id, v_date, v_tmpl.id, v_exp.id);
  if v_cap is null or v_cap = 0 then
    perform public.raise_app('SLOT_CLOSED', 'This session is closed. Please choose another.');
  end if;
  if v_used + v_guests > v_cap then
    raise exception using
      message = 'SLOT_FULL',
      hint = case when v_cap - v_used <= 0
        then 'Sorry, that session has just sold out. Please pick another.'
        else format('Sorry, only %s places are left in that session now. Please pick another.', v_cap - v_used) end,
      detail = json_build_object('remaining', greatest(v_cap - v_used, 0))::text,
      errcode = 'P0001';
  end if;

  v_quote := public.quote_price(v_exp.id, v_pkg.id, v_guests, v_event.id, v_addons, v_loc.id);

  loop
    v_ref := 'AIDO-' || public.random_code(5);
    exit when not exists (select 1 from public.bookings where reference = v_ref);
  end loop;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_hold := now() + make_interval(mins => s.hold_minutes);

  perform set_config('app.actor', 'customer:' || v_email, true);

  insert into public.bookings (
    reference, access_token_hash, location_id, experience_id, package_id, event_id,
    session_date, session_template_id, starts_at, ends_at, guests,
    has_under_18, under_18_count, under_18_ages,
    unit_price, adjustment_percent, price_per_guest, subtotal, addon_total, total,
    organiser_name, organiser_email, organiser_whatsapp,
    group_allergies, group_dietary, allergy_notes,
    status, hold_expires_at, terms_accepted_at, source
  ) values (
    v_ref, public.sha256_hex(v_token), v_loc.id, v_exp.id, v_pkg.id, v_event.id,
    v_date, v_tmpl.id, v_starts, v_starts + make_interval(mins => v_tmpl.duration_min), v_guests,
    v_u18, v_u18_count, v_u18_ages,
    (v_quote ->> 'unit_price')::int, (v_quote ->> 'adjustment_percent')::int,
    (v_quote ->> 'price_per_guest')::int, (v_quote ->> 'subtotal')::int,
    (v_quote ->> 'addon_total')::int, (v_quote ->> 'total')::int,
    v_name, v_email, v_whatsapp,
    v_allergies, v_dietary, v_notes,
    'pending_payment', v_hold, now(), 'web'
  ) returning id into v_id;

  for line in select * from jsonb_array_elements(v_quote -> 'addons') loop
    insert into public.booking_addons (booking_id, addon_id, name, unit_price, charged_per, quantity, line_total)
    values (v_id, (line ->> 'addon_id')::uuid, line ->> 'name', (line ->> 'unit_price')::int,
            (line ->> 'charged_per')::public.charged_per, (line ->> 'quantity')::int, (line ->> 'line_total')::int);
  end loop;

  perform public.log_booking_event(v_id, 'created', null, 'pending_payment', jsonb_build_object('total', v_quote -> 'total'));
  perform public.notify_organiser('booking_received', v_id);
  perform public.notify_team('team_new_booking', v_id);

  return jsonb_build_object(
    'booking_id', v_id,
    'reference', v_ref,
    'access_token', v_token,
    'hold_expires_at', v_hold,
    'total', (v_quote ->> 'total')::int
  );
end;
$$;

create or replace function public.reschedule_booking(p_booking uuid, p_date date, p_tmpl uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  t public.session_templates;
  v_cap int;
  g record;
begin
  perform public.require_staff();
  select * into b from public.bookings where id = p_booking for update;
  if b.status not in ('confirmed', 'rescheduled') then
    perform public.raise_app('INVALID_STATE', 'Only confirmed bookings can be rescheduled.');
  end if;
  select * into t from public.session_templates where id = p_tmpl and active;
  if t.id is null then
    perform public.raise_app('INVALID_SESSION', 'Please choose a session.');
  end if;
  if b.has_under_18 and (select l.adults_only from public.locations l where l.id = b.location_id) then
    perform public.raise_app('ADULTS_ONLY', 'This group includes under-18s, and this venue is 18+ only.');
  end if;
  if b.has_under_18 and not t.open_to_under_18 then
    perform public.raise_app('ADULTS_ONLY', 'This group includes under-18s, so it needs a daytime session.');
  end if;

  perform public.slot_lock(b.location_id, p_date, p_tmpl);
  if public.slot_blocked(b.location_id, p_date, p_tmpl) then
    perform public.raise_app('SLOT_CLOSED', 'That session is closed.');
  end if;
  v_cap := public.room_capacity(b.location_id, p_date, p_tmpl, b.experience_id);
  if public.room_used(b.location_id, p_date, p_tmpl, b.experience_id, b.id) + b.guests > coalesce(v_cap, 0) then
    perform public.raise_app('SLOT_FULL', 'That session doesn''t have enough places.');
  end if;

  update public.bookings
     set session_date = p_date, session_template_id = p_tmpl,
         starts_at = public.lagos_instant(p_date, t.start_time),
         ends_at = public.lagos_instant(p_date, t.start_time) + make_interval(mins => t.duration_min),
         status = 'rescheduled'
   where id = b.id;
  perform public.log_booking_event(b.id, 'rescheduled', b.status, 'rescheduled',
    jsonb_build_object('from_date', b.session_date, 'from_session', b.session_template_id,
                       'to_date', p_date, 'to_session', p_tmpl));
  perform public.notify_organiser('booking_rescheduled', b.id);
  for g in select email from public.guest_registrations where booking_id = b.id and not is_organiser loop
    perform public.queue_notification('guest_booking_rescheduled', g.email::text, b.id);
  end loop;
  return jsonb_build_object('status', 'rescheduled');
end;
$$;

-- ---------------------------------------------------------------------------
-- Session times: 2.5 hours each
-- ---------------------------------------------------------------------------
update public.session_templates set label = '12:00 PM – 2:30 PM', duration_min = 150 where start_time = '12:00';
update public.session_templates set label = '3:00 PM – 5:30 PM',  duration_min = 150 where start_time = '15:00';
update public.session_templates set label = '6:00 PM – 8:30 PM',  start_time = '18:00', duration_min = 150 where start_time = '19:00';
update public.session_templates set label = '9:00 PM – 11:30 PM', duration_min = 150 where start_time = '21:00';
update public.experiences set duration_min = 150 where duration_min = 120;

-- Upcoming bookings follow their session's new times.
update public.bookings b
   set starts_at = public.lagos_instant(b.session_date, t.start_time),
       ends_at   = public.lagos_instant(b.session_date, t.start_time) + make_interval(mins => t.duration_min)
  from public.session_templates t
 where t.id = b.session_template_id
   and b.session_date >= public.lagos_today()
   and (b.starts_at, b.ends_at) is distinct from
       (public.lagos_instant(b.session_date, t.start_time),
        public.lagos_instant(b.session_date, t.start_time) + make_interval(mins => t.duration_min));

-- Sally's: no 9 PM session, 18+ only, 10 guests a session.
insert into public.location_weekly_closures (location_id, weekday, session_template_id)
select l.id, d, t.id
  from public.locations l, generate_series(1, 7) d, public.session_templates t
 where l.slug = 'sallys-fine-wines-and-spirits' and t.start_time = '21:00'
on conflict do nothing;

update public.locations set adults_only = true, default_capacity = 10
 where slug = 'sallys-fine-wines-and-spirits';

-- The Studio: Figurine Painting takes 12 (the Splatter Room keeps its room of 5).
update public.locations set default_capacity = 12 where slug = 'art-i-do-studio';

-- ---------------------------------------------------------------------------
-- Booking types. No group discounts.
-- ---------------------------------------------------------------------------
update public.packages set adjustment_percent = 0 where adjustment_percent <> 0;

update public.packages
   set tagline = 'For any two people: friends, family or colleagues.'
 where code = 'duo';

update public.packages
   set experience_ids = array(select id from public.experiences where slug = 'figurine-painting'),
       sort_order = 3
 where code = 'crew';

insert into public.packages (code, name, tagline, min_guests, max_guests, adjustment_percent, inclusions, sort_order, experience_ids)
select 'squad', 'The Squad', 'For four in the Splatter Room.', 4, 4, 0,
       array['Everything in the experience, for four', 'One payment for everyone, then each guest registers'], 2,
       array(select id from public.experiences where slug = 'the-splatter-room')
 where exists (select 1 from public.experiences where slug = 'the-splatter-room')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Copy
-- ---------------------------------------------------------------------------
update public.experiences
   set description = replace(replace(description,
         'Great for friends, couples, birthdays', 'Great for friends, birthdays'),
         'Up to 5 guests per session.', 'Book it for 2 or 4 guests.'),
       inclusions = array(select replace(replace(x,
         'A two-hour session, up to 5 guests', 'A two-and-a-half-hour session, for 2 or 4 guests'),
         'A two-hour session', 'A two-and-a-half-hour session') from unnest(inclusions) x)
 where slug in ('figurine-painting', 'the-splatter-room');

update public.settings
   set terms_md = replace(replace(replace(replace(replace(terms_md,
         'lasts **two hours**', 'lasts **two and a half hours**'),
         'at the two-hour mark', 'at the two-and-a-half-hour mark'),
         '**The Duo** is for couples: exactly **two guests**.', '**The Duo** is for exactly **two guests**.'),
         '- **The Crew** is for groups of **6 to 12 guests**.',
         E'- **The Squad** is for exactly **four guests**, in the Splatter Room.\n- **The Crew** is for groups of **6 to 12 guests**, for Figurine Painting.'),
         '- Under-18s can book **daytime sessions only**. Evening sessions are **18+**.',
         E'- Under-18s can book **daytime sessions only**. Evening sessions are **18+**.\n- **Sally''s** in Ikoyi is **18+ at every session**.'),
       cancellation_md = replace(cancellation_md, 'at the two-hour mark', 'at the two-and-a-half-hour mark')
 where id = 1;

update public.settings
   set terms_md = replace(terms_md, 'in the Splatter Room once the Art I Do Studio opens', 'in the Splatter Room')
 where id = 1;

update public.faq_items set answer_md = replace(answer_md, 'all in a two-hour session', 'all in a two-and-a-half-hour session')
 where answer_md like '%all in a two-hour session%';
update public.faq_items set answer_md = 'Two and a half hours, starting with the 30-minute Art I Do Universe icebreaker.'
 where question = 'How long is a session?' and answer_md like 'Two hours,%';
update public.faq_items set answer_md = 'Sessions end on time at the two-and-a-half-hour mark, even if guests arrive late, so please give yourself time.'
 where answer_md like '%at the two-hour mark%';
update public.faq_items set answer_md = 'Yes. The Duo is for exactly two guests: friends, family, colleagues, anyone.'
 where answer_md = 'Yes. The Duo is for couples: exactly two guests.';
update public.faq_items set answer_md = 'Yes, at the Art I Do Studio. Tell us at booking if anyone is under 18, with their ages, so we can prepare the right figurines, food and setup. Under-18s can book the daytime sessions (12:00 PM and 3:00 PM); evening sessions are 18+. Sally''s in Ikoyi is 18+ at every session.'
 where question = 'Can children come?';
update public.faq_items set answer_md = 'The Splatter Room is open at the Art I Do Studio in Lekki Phase 1. Book it for 2 guests (The Duo) or 4 guests (The Squad). Suit up, grab the paint and let it fly.'
 where question = 'What is the Splatter Room?';
update public.faq_items set answer_md = 'Groups larger than 12 at the Art I Do Studio, or 10 at Sally''s, are private events. Send us an enquiry and we''ll prepare a quotation.'
 where question = 'What about groups larger than 12?';

-- Session times, easy to find: right after "How long is a session?"
update public.faq_items set sort_order = sort_order + 1
 where category = 'experience' and sort_order >= 6
   and exists (select 1 from public.faq_items where question = 'How long is a session?')
   and not exists (select 1 from public.faq_items where question = 'What times are the sessions?');
insert into public.faq_items (category, question, answer_md, sort_order)
select 'experience', 'What times are the sessions?', $faq$Every session is **two and a half hours**. Pick your date and time when you book.

**Art I Do Studio, Lekki Phase 1**
- 12:00 PM – 2:30 PM
- 3:00 PM – 5:30 PM
- 6:00 PM – 8:30 PM (18+)
- 9:00 PM – 11:30 PM (18+)

**Sally's, Ikoyi** (18+ at every session)
- 12:00 PM – 2:30 PM
- 3:00 PM – 5:30 PM
- 6:00 PM – 8:30 PM$faq$, 6
 where exists (select 1 from public.faq_items where question = 'How long is a session?')
   and not exists (select 1 from public.faq_items where question = 'What times are the sessions?');

-- The public site lists each venue's sessions, so it can read the weekly
-- schedule (which sessions a venue doesn't run). Nothing sensitive in it.
create policy "public read location_weekly_closures" on public.location_weekly_closures
  for select to anon, authenticated using (true);

insert into supabase_migrations.schema_migrations (version, name)
values ('20261220000200', 'venue_rules') on conflict (version) do nothing;

commit;
