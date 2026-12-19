-- =============================================================================
-- ART I DO · Live update for the EXISTING production project
-- Paste into Supabase Dashboard → SQL Editor and Run, once.
-- Same as supabase/migrations/20261219001100_venue_rooms_and_prices.sql, plus the record that it ran.
-- All or nothing: if any statement fails, nothing is kept.
-- =============================================================================
begin;

-- Venues, rooms and per-venue prices (December 2026 brochure update)
--
-- * location_experiences.price_per_person: optional per-venue price; overrides
--   experiences.price_per_person. Owner-only, like every other price.
-- * location_experiences.capacity: optional separate room. When set, that
--   experience has its own places per session (e.g. the Splatter Room takes 5)
--   and its bookings don't use the venue's shared places. When null, the
--   experience shares the venue's places as before.
-- * slot_capacity / slot_used keep meaning "the whole venue" (admin overview);
--   room_capacity / room_used are what bookings check.

alter table public.location_experiences
  add column price_per_person integer check (price_per_person is null or price_per_person > 0),
  add column capacity integer check (capacity is null or capacity > 0);

comment on column public.location_experiences.price_per_person is
  'Price per guest at this venue. Null = the experience''s own price.';
comment on column public.location_experiences.capacity is
  'Own room: places per session for this experience only. Null = shares the venue''s places.';

-- Prices stay owner-only. Staff can still choose which experiences a venue
-- offers and set room sizes.
create or replace function public.location_experience_price_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_owner()
     and (case tg_op when 'INSERT' then new.price_per_person is not null
                     else new.price_per_person is distinct from old.price_per_person end) then
    perform public.raise_app('OWNER_ONLY', 'Only the owner can change prices.');
  end if;
  return new;
end;
$$;

create trigger location_experience_price_guard
  before insert or update on public.location_experiences
  for each row execute function public.location_experience_price_guard();

-- ---------------------------------------------------------------------------
-- Capacity by room
-- ---------------------------------------------------------------------------

-- The experience's own room size at a venue, or null when it shares the venue.
create or replace function public.own_room(p_location uuid, p_experience uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select le.capacity from public.location_experiences le
   where le.location_id = p_location and le.experience_id = p_experience;
$$;

-- Places for one experience in one session. Experiences without their own
-- room (or p_experience null) get the venue's shared places.
create or replace function public.room_capacity(p_location uuid, p_date date, p_tmpl uuid, p_experience uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select case
    when public.own_room(p_location, p_experience) is not null then coalesce(
      (select e.capacity from public.events e
        where e.location_id = p_location and e.event_date = p_date
          and e.session_template_id = p_tmpl and e.published and e.experience_id = p_experience),
      public.own_room(p_location, p_experience))
    else coalesce(
      (select e.capacity from public.events e
        where e.location_id = p_location and e.event_date = p_date
          and e.session_template_id = p_tmpl and e.published
          and public.own_room(p_location, e.experience_id) is null),
      (select sc.capacity from public.session_capacity sc
        where sc.location_id = p_location and sc.session_template_id = p_tmpl),
      (select l.default_capacity from public.locations l where l.id = p_location))
  end;
$$;

-- Places taken in that room. Pending holds count only while unexpired.
create or replace function public.room_used(p_location uuid, p_date date, p_tmpl uuid, p_experience uuid, p_exclude uuid default null)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(b.guests), 0)::int
  from public.bookings b
  where b.location_id = p_location
    and b.session_date = p_date
    and b.session_template_id = p_tmpl
    and (p_exclude is null or b.id <> p_exclude)
    and (
      b.status in ('confirmed', 'rescheduled', 'awaiting_verification')
      or (b.status = 'pending_payment' and b.hold_expires_at > now())
    )
    and case
      when public.own_room(p_location, p_experience) is not null then b.experience_id = p_experience
      else public.own_room(p_location, b.experience_id) is null
    end;
$$;

-- The whole venue: shared places plus every own room. Null only when neither
-- is set (not bookable). slot_used is unchanged: every booking at the venue.
create or replace function public.slot_capacity(p_location uuid, p_date date, p_tmpl uuid)
returns integer language sql stable security definer set search_path = '' as $$
  with parts as (
    select public.room_capacity(p_location, p_date, p_tmpl, null) as shared,
           (select sum(public.room_capacity(p_location, p_date, p_tmpl, le.experience_id))
              from public.location_experiences le
             where le.location_id = p_location and le.capacity is not null)::int as rooms
  )
  select case when shared is null and rooms is null then null
              else coalesce(shared, 0) + coalesce(rooms, 0) end
  from parts;
$$;

-- Largest session for one experience at a venue (caps the group stepper).
create or replace function public.experience_max_capacity(p_location uuid, p_experience uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(public.own_room(p_location, p_experience), public.location_max_capacity(p_location));
$$;

-- The price a guest pays for an experience at a venue, before group discounts.
create or replace function public.venue_price(p_location uuid, p_experience uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(le.price_per_person, e.price_per_person)
  from public.experiences e
  left join public.location_experiences le on le.experience_id = e.id and le.location_id = p_location
  where e.id = p_experience;
$$;

-- ---------------------------------------------------------------------------
-- Availability, now per experience (null = the whole venue)
-- ---------------------------------------------------------------------------
drop function public.get_availability(uuid, date, date, integer, boolean);

create function public.get_availability(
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

-- Venues the public can book now: an experience with a price and places,
-- and at least one open session in the booking window.
create or replace function public.bookable_location_ids()
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select l.id
  from public.locations l
  where l.status = 'active'
    and exists (
      select 1 from public.location_experiences le
      join public.experiences e on e.id = le.experience_id
      where le.location_id = l.id and e.status = 'active'
        and coalesce(le.price_per_person, e.price_per_person) is not null
    )
    and exists (
      select 1 from public.get_availability(l.id, public.lagos_today(), public.lagos_today() + 365, 1, false) a
      where a.state in ('available', 'limited')
    );
$$;

-- ---------------------------------------------------------------------------
-- Pricing: event price, then the venue's price, then the experience's.
-- ---------------------------------------------------------------------------
drop function public.quote_price(uuid, uuid, integer, uuid, jsonb);

create function public.quote_price(
  p_experience uuid,
  p_package uuid,
  p_guests integer,
  p_event uuid default null,
  p_addons jsonb default '[]'::jsonb,
  p_location uuid default null
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_unit integer;
  v_adj integer;
  v_ppg integer;
  v_lines jsonb := '[]'::jsonb;
  v_addon_total integer := 0;
  a record;
begin
  select coalesce(ev.price_per_person, public.venue_price(p_location, e.id))
    into v_unit
  from public.experiences e
  left join public.events ev on ev.id = p_event
  where e.id = p_experience;

  if v_unit is null then
    perform public.raise_app('PRICE_NOT_SET', 'This experience doesn''t have a price yet. Please contact us to book.');
  end if;

  select adjustment_percent into v_adj from public.packages where id = p_package;
  if v_adj is null then
    perform public.raise_app('INVALID_PACKAGE', 'Please choose The Duo or The Crew.');
  end if;

  v_ppg := round(v_unit * (100 + v_adj) / 100.0)::int;

  for a in
    select ad.id, ad.name, ad.price, ad.charged_per
    from public.addons ad
    where ad.id in (select (x ->> 'addon_id')::uuid from jsonb_array_elements(coalesce(p_addons, '[]'::jsonb)) x)
  loop
    if a.price is null then
      perform public.raise_app('ADDON_UNAVAILABLE', 'One of the add-ons is no longer available.');
    end if;
    v_lines := v_lines || jsonb_build_object(
      'addon_id', a.id,
      'name', a.name,
      'unit_price', a.price,
      'charged_per', a.charged_per,
      'quantity', case a.charged_per when 'guest' then p_guests else 1 end,
      'line_total', a.price * case a.charged_per when 'guest' then p_guests else 1 end
    );
    v_addon_total := v_addon_total + a.price * case a.charged_per when 'guest' then p_guests else 1 end;
  end loop;

  return jsonb_build_object(
    'unit_price', v_unit,
    'adjustment_percent', v_adj,
    'price_per_guest', v_ppg,
    'guests', p_guests,
    'subtotal', v_ppg * p_guests,
    'addons', v_lines,
    'addon_total', v_addon_total,
    'total', v_ppg * p_guests + v_addon_total
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Booking functions: check the experience's room, price by venue.
-- (Bodies otherwise unchanged from 0400 / 0800.)
-- ---------------------------------------------------------------------------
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
    perform public.raise_app('INVALID_PACKAGE', 'Please choose The Duo or The Crew.');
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

create or replace function public.submit_payment_proof(
  p_booking uuid,
  p_transfer_reference text,
  p_receipt_path text,
  p_receipt_sha256 text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  s public.settings;
  v_from public.booking_status;
  v_ok boolean := true;
begin
  select * into s from public.settings where id = 1;
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then
    perform public.raise_app('NOT_FOUND', 'We couldn''t find that booking.');
  end if;
  if nullif(trim(p_transfer_reference), '') is null or p_receipt_path is null then
    perform public.raise_app('PROOF_REQUIRED', 'Please enter your transfer reference and upload your receipt.');
  end if;
  if b.status = 'awaiting_verification' then
    perform public.raise_app('ALREADY_SUBMITTED', 'We already have your payment details and are checking them.');
  end if;
  if b.status in ('confirmed', 'rescheduled', 'cancelled') then
    perform public.raise_app('NOT_PAYABLE', 'This booking doesn''t need a payment.');
  end if;
  if now() > b.hold_expires_at + make_interval(hours => s.late_proof_grace_hours) then
    perform public.raise_app('TOO_LATE', 'This reservation has expired. Please contact us with your transfer details.');
  end if;

  v_from := b.status;
  perform set_config('app.actor', 'customer:' || b.organiser_email, true);

  insert into public.payments (booking_id, provider, transfer_reference, receipt_path, receipt_sha256, amount_claimed)
  values (b.id, 'manual', trim(p_transfer_reference), p_receipt_path, lower(nullif(trim(p_receipt_sha256), '')), b.total);

  -- Hold lapsed (D4): re-take the places only if the slot still has room.
  if b.hold_expires_at <= now() then
    perform public.slot_lock(b.location_id, b.session_date, b.session_template_id);
    if public.room_used(b.location_id, b.session_date, b.session_template_id, b.experience_id, b.id) + b.guests
       > coalesce(public.room_capacity(b.location_id, b.session_date, b.session_template_id, b.experience_id), 0) then
      v_ok := false;
    end if;
  end if;

  if v_ok then
    update public.bookings set status = 'awaiting_verification' where id = b.id;
    perform public.log_booking_event(b.id, 'payment_submitted', v_from, 'awaiting_verification');
    perform public.notify_organiser('payment_under_review', b.id);
    perform public.notify_team('team_payment_to_verify', b.id);
    return jsonb_build_object('status', 'awaiting_verification');
  else
    update public.bookings
       set status = 'expired',
           refund_status = 'owed', refund_due = b.total,
           refund_note = 'Paid after the hold ended and the session was full. Check the bank account, then move the booking or refund.'
     where id = b.id;
    perform public.log_booking_event(b.id, 'paid_late_no_capacity', v_from, 'expired');
    perform public.notify_team('team_paid_late_conflict', b.id);
    return jsonb_build_object('status', 'expired_conflict');
  end if;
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
-- Venue changes (only where the rows still look like the original seed, so
-- an owner's later edits are never overwritten)
-- ---------------------------------------------------------------------------

-- Romeo's House has closed. Hidden, not deleted, so past bookings keep their venue.
update public.locations set status = 'inactive' where slug = 'romeos-house';

-- The Art I Do Studio is open in Lekki Phase 1.
update public.locations
   set status = 'active',
       address = coalesce(address, '2 Dele Adedeji Street, Lekki Phase I, Lekki 106104, Lagos'),
       area = coalesce(area, 'Lekki Phase 1'),
       tagline = case when tagline is null or tagline = 'Home of The Splatter Room'
                      then 'Figurine Painting and the Splatter Room' else tagline end
 where slug = 'art-i-do-studio';

-- Figurine Painting now runs at the Studio too.
insert into public.location_experiences (location_id, experience_id)
select l.id, e.id from public.locations l, public.experiences e
 where l.slug = 'art-i-do-studio' and e.slug = 'figurine-painting'
on conflict do nothing;

-- The Splatter Room is open, with its own room for 5.
update public.experiences set status = 'active' where slug = 'the-splatter-room' and status = 'coming_soon';
update public.location_experiences le set capacity = 5
  from public.locations l, public.experiences e
 where le.location_id = l.id and le.experience_id = e.id
   and l.slug = 'art-i-do-studio' and e.slug = 'the-splatter-room' and le.capacity is null;

-- Prices per guest: Splatter Room ₦60,000; Figurine Painting ₦100,000 at the
-- Studio and ₦80,000 at Sally's.
update public.experiences set price_per_person = 60000 where slug = 'the-splatter-room';
update public.experiences set price_per_person = 100000 where slug = 'figurine-painting';
update public.location_experiences le set price_per_person = 80000
  from public.locations l, public.experiences e
 where le.location_id = l.id and le.experience_id = e.id
   and l.slug = 'sallys-fine-wines-and-spirits' and e.slug = 'figurine-painting';

-- Copy that still says "coming soon".
update public.experiences
   set short_desc = 'Let loose. Get messy. Have fun.',
       description = 'Sometimes creativity needs no rules at all. Suit up, experiment with colour and make art through movement, spontaneity and pure fun. Great for friends, couples, birthdays, group outings and anyone who needs a little creative release. Come ready to make a mess. We''ll take care of the rest. Up to 5 guests per session.'
 where slug = 'the-splatter-room' and (description is null or description ilike '%coming soon%');

update public.faq_items
   set answer_md = 'Yes. The Splatter Room is open at the Art I Do Studio in Lekki Phase 1, for up to 5 guests per session. Suit up, grab the paint and let it fly.'
 where answer_md ilike '%Splatter Room is coming soon%';

-- Instagram from the brochure (@forartido), unless one is already set.
update public.settings set instagram_url = 'https://www.instagram.com/forartido'
 where id = 1 and (instagram_url is null or instagram_url = '');

-- ---------------------------------------------------------------------------
-- Grants (new and re-created functions)
-- ---------------------------------------------------------------------------
revoke execute on function
  public.location_experience_price_guard(), public.own_room(uuid, uuid),
  public.room_capacity(uuid, date, uuid, uuid), public.room_used(uuid, date, uuid, uuid, uuid),
  public.experience_max_capacity(uuid, uuid), public.venue_price(uuid, uuid),
  public.get_availability(uuid, date, date, integer, boolean, uuid),
  public.quote_price(uuid, uuid, integer, uuid, jsonb, uuid)
from public, anon, authenticated;

grant execute on function
  public.get_availability(uuid, date, date, integer, boolean, uuid),
  public.quote_price(uuid, uuid, integer, uuid, jsonb, uuid),
  public.experience_max_capacity(uuid, uuid), public.venue_price(uuid, uuid)
to anon, authenticated;

grant execute on function
  public.room_capacity(uuid, date, uuid, uuid), public.room_used(uuid, date, uuid, uuid, uuid)
to authenticated;

grant execute on function
  public.location_experience_price_guard(), public.own_room(uuid, uuid),
  public.room_capacity(uuid, date, uuid, uuid), public.room_used(uuid, date, uuid, uuid, uuid),
  public.experience_max_capacity(uuid, uuid), public.venue_price(uuid, uuid),
  public.get_availability(uuid, date, date, integer, boolean, uuid),
  public.quote_price(uuid, uuid, integer, uuid, jsonb, uuid)
to service_role;


insert into supabase_migrations.schema_migrations (version, name)
values ('20261219001100', 'venue_rooms_and_prices') on conflict (version) do nothing;

commit;
