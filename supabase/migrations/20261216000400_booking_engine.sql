-- =============================================================================
-- ART I DO · 0004 · Booking engine
--
-- Every state change runs here, in one transaction, behind a per-slot advisory
-- lock, so simultaneous bookings can never exceed capacity. Errors are raised
-- with a machine code in MESSAGE and a friendly sentence in HINT.
--
-- Customer-facing functions are granted to service_role only: the Next.js
-- server validates input, applies rate limits and calls them. Staff functions
-- check is_staff()/is_owner() themselves and are granted to authenticated.
-- =============================================================================

alter table public.settings
  add column booking_cutoff_minutes integer not null default 120
    check (booking_cutoff_minutes between 0 and 2880);

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
create or replace function public.lagos_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Africa/Lagos')::date;
$$;

create or replace function public.lagos_instant(p_date date, p_time time)
returns timestamptz language sql stable set search_path = '' as $$
  select (p_date + p_time) at time zone 'Africa/Lagos';
$$;

-- Random code from an alphabet without look-alikes (no 0/O, 1/I/L).
create or replace function public.random_code(p_len integer)
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  out text := '';
  i int;
begin
  -- skip the version/variant bytes of each UUID (6, 8, 22, 24)
  for i in 0 .. 31 loop
    continue when i in (6, 8, 22, 24);
    out := out || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
    exit when length(out) = p_len;
  end loop;
  return out;
end;
$$;

create or replace function public.sha256_hex(p text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p, 'UTF8')), 'hex');
$$;

create or replace function public.raise_app(p_code text, p_hint text)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception using message = p_code, hint = p_hint, errcode = 'P0001';
end;
$$;

create or replace function public.slot_lock(p_location uuid, p_date date, p_tmpl uuid)
returns void language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(p_location::text || p_date::text || p_tmpl::text, 0));
$$;

-- Allergy / dietary vocabulary shared by organiser and guest forms.
create or replace function public.valid_allergies(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p <@ array['nuts','dairy','gluten','eggs','seafood','sesame','other']::text[], true);
$$;
create or replace function public.valid_dietary(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p <@ array['vegetarian','vegan','halal','other']::text[], true);
$$;

-- ---------------------------------------------------------------------------
-- Capacity
-- ---------------------------------------------------------------------------
create or replace function public.slot_capacity(p_location uuid, p_date date, p_tmpl uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select e.capacity from public.events e
      where e.location_id = p_location and e.event_date = p_date
        and e.session_template_id = p_tmpl and e.published),
    (select sc.capacity from public.session_capacity sc
      where sc.location_id = p_location and sc.session_template_id = p_tmpl),
    (select l.default_capacity from public.locations l where l.id = p_location)
  );
$$;

-- Places used. Pending holds count only while unexpired, so capacity is
-- right even if the expiry job runs late.
create or replace function public.slot_used(p_location uuid, p_date date, p_tmpl uuid, p_exclude uuid default null)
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
    );
$$;

create or replace function public.slot_blocked(p_location uuid, p_date date, p_tmpl uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocked_slots bs
    where bs.location_id = p_location and bs.blocked_date = p_date
      and (bs.session_template_id is null or bs.session_template_id = p_tmpl)
  );
$$;

-- ---------------------------------------------------------------------------
-- Availability
-- state: available | limited | too_small | adults_only | sold_out | closed
-- ---------------------------------------------------------------------------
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

-- Locations the public can book now: active, offering a bookable experience,
-- with at least one open slot in the booking window.
create or replace function public.bookable_location_ids()
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select l.id
  from public.locations l
  where l.status = 'active'
    and exists (
      select 1 from public.location_experiences le
      join public.experiences e on e.id = le.experience_id
      where le.location_id = l.id and e.status = 'active' and e.price_per_person is not null
    )
    and exists (
      select 1 from public.get_availability(l.id, public.lagos_today(), public.lagos_today() + 365, 1, false) a
      where a.state in ('available', 'limited')
    );
$$;

create or replace function public.slot_capacity_template(p_location uuid, p_tmpl uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select sc.capacity from public.session_capacity sc
      where sc.location_id = p_location and sc.session_template_id = p_tmpl),
    (select l.default_capacity from public.locations l where l.id = p_location)
  );
$$;

-- Largest session capacity at a location (caps the Crew stepper).
create or replace function public.location_max_capacity(p_location uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select max(public.slot_capacity_template(p_location, t.id))
  from public.session_templates t where t.active;
$$;


-- ---------------------------------------------------------------------------
-- Pricing (server-side; the client's total is never trusted)
-- p_addons: [{"addon_id": "<uuid>"}]
-- ---------------------------------------------------------------------------
create or replace function public.quote_price(
  p_experience uuid,
  p_package uuid,
  p_guests integer,
  p_event uuid default null,
  p_addons jsonb default '[]'::jsonb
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
  select coalesce(ev.price_per_person, e.price_per_person)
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
-- Notifications outbox helper
-- ---------------------------------------------------------------------------
create or replace function public.queue_notification(
  p_template text,
  p_recipient text,
  p_booking uuid default null,
  p_enquiry uuid default null,
  p_payload jsonb default '{}'::jsonb,
  p_channel public.notification_channel default 'email',
  p_dedupe text default null
)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (channel, recipient, template, payload, booking_id, enquiry_id, dedupe_key)
  values (p_channel, p_recipient, p_template, p_payload, p_booking, p_enquiry, p_dedupe)
  on conflict (dedupe_key) do nothing;
$$;

-- Organiser email + WhatsApp (when given; the dispatcher marks WhatsApp
-- "skipped" until the Business API is connected).
create or replace function public.notify_organiser(p_template text, p_booking uuid, p_payload jsonb default '{}'::jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking;
  perform public.queue_notification(p_template, b.organiser_email::text, b.id, null, p_payload);
  if b.organiser_whatsapp is not null then
    perform public.queue_notification(p_template, b.organiser_whatsapp, b.id, null, p_payload, 'whatsapp');
  end if;
end;
$$;

create or replace function public.notify_team(p_template text, p_booking uuid default null, p_enquiry uuid default null, p_payload jsonb default '{}'::jsonb)
returns void language sql volatile security definer set search_path = '' as $$
  select public.queue_notification(p_template, s.enquiries_email, p_booking, p_enquiry, p_payload)
  from public.settings s where s.id = 1;
$$;

create or replace function public.log_booking_event(
  p_booking uuid, p_kind text, p_from public.booking_status, p_to public.booking_status, p_data jsonb default '{}'::jsonb
)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.booking_events (booking_id, kind, from_status, to_status, data, actor_id, actor_label)
  values (p_booking, p_kind, p_from, p_to, p_data, auth.uid(), nullif(current_setting('app.actor', true), ''));
$$;

-- ---------------------------------------------------------------------------
-- create_booking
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
  v_cap := public.slot_capacity(v_loc.id, v_date, v_tmpl.id);
  v_used := public.slot_used(v_loc.id, v_date, v_tmpl.id);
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

  v_quote := public.quote_price(v_exp.id, v_pkg.id, v_guests, v_event.id, v_addons);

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

-- ---------------------------------------------------------------------------
-- Customer access
-- ---------------------------------------------------------------------------
-- Returns the booking id when the token OR the email matches the reference.
create or replace function public.resolve_booking_access(p_reference text, p_token text default null, p_email text default null)
returns uuid language sql stable security definer set search_path = '' as $$
  select b.id from public.bookings b
  where b.reference = upper(trim(p_reference))
    and (
      (p_token is not null and b.access_token_hash = public.sha256_hex(p_token))
      or (p_email is not null and b.organiser_email = lower(trim(p_email))::extensions.citext)
    );
$$;

-- Everything the organiser's pages show. Bank details only while payment is due.
create or replace function public.customer_booking_view(p_booking uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bookings;
  s public.settings;
  v jsonb;
begin
  select * into b from public.bookings where id = p_booking;
  if b.id is null then return null; end if;
  select * into s from public.settings where id = 1;

  select jsonb_build_object(
    'id', b.id,
    'reference', b.reference,
    'status', case when b.status = 'pending_payment' and b.hold_expires_at <= now() then 'expired' else b.status::text end,
    'location', jsonb_build_object('name', l.name, 'slug', l.slug, 'address', l.address, 'map_url', l.map_url),
    'experience', jsonb_build_object('name', e.name, 'slug', e.slug, 'inclusions', e.inclusions),
    'package', jsonb_build_object('code', pk.code, 'name', pk.name),
    'event_title', ev.title,
    'session_date', b.session_date,
    'session_label', t.label,
    'starts_at', b.starts_at,
    'ends_at', b.ends_at,
    'guests', b.guests,
    'has_under_18', b.has_under_18,
    'under_18_count', b.under_18_count,
    'under_18_ages', b.under_18_ages,
    'price_per_guest', b.price_per_guest,
    'subtotal', b.subtotal,
    'addons', coalesce((select jsonb_agg(jsonb_build_object('name', ba.name, 'quantity', ba.quantity,
                          'unit_price', ba.unit_price, 'charged_per', ba.charged_per, 'line_total', ba.line_total)
                          order by ba.created_at)
                        from public.booking_addons ba where ba.booking_id = b.id), '[]'::jsonb),
    'addon_total', b.addon_total,
    'total', b.total,
    'organiser_name', b.organiser_name,
    'organiser_email', b.organiser_email,
    'hold_expires_at', b.hold_expires_at,
    'late_proof_deadline', b.hold_expires_at + make_interval(hours => s.late_proof_grace_hours),
    'group_code', case when b.status in ('confirmed', 'rescheduled') then b.group_code end,
    'registration_deadline', b.starts_at - make_interval(hours => s.registration_deadline_hours),
    'registrations', coalesce((select jsonb_agg(jsonb_build_object(
                          'first_name', split_part(g.full_name, ' ', 1),
                          'nickname', g.nickname,
                          'is_organiser', g.is_organiser,
                          'registered_at', g.registered_at) order by g.registered_at)
                        from public.guest_registrations g where g.booking_id = b.id), '[]'::jsonb),
    'latest_payment', (select jsonb_build_object('decision', py.decision, 'reason', py.reason,
                          'submitted_at', py.submitted_at, 'transfer_reference', py.transfer_reference)
                       from public.payments py where py.booking_id = b.id
                       order by py.submitted_at desc limit 1),
    'bank', case when b.status = 'pending_payment' then jsonb_build_object(
                  'account_name', s.bank_account_name, 'bank_name', s.bank_name,
                  'account_number', s.bank_account_number,
                  'configured', s.bank_account_name is not null and s.bank_name is not null
                                and s.bank_account_number is not null) end
  ) into v
  from public.locations l, public.experiences e, public.packages pk, public.session_templates t
  left join public.events ev on ev.id = b.event_id
  where l.id = b.location_id and e.id = b.experience_id and pk.id = b.package_id and t.id = b.session_template_id;

  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Payment proof (customer)
-- ---------------------------------------------------------------------------
create or replace function public.submit_payment_proof(
  p_booking uuid,
  p_transfer_reference text,
  p_receipt_path text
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

  insert into public.payments (booking_id, provider, transfer_reference, receipt_path, amount_claimed)
  values (b.id, 'manual', trim(p_transfer_reference), p_receipt_path, b.total);

  -- Hold lapsed (D4): re-take the places only if the slot still has room.
  if b.hold_expires_at <= now() then
    perform public.slot_lock(b.location_id, b.session_date, b.session_template_id);
    if public.slot_used(b.location_id, b.session_date, b.session_template_id, b.id) + b.guests
       > coalesce(public.slot_capacity(b.location_id, b.session_date, b.session_template_id), 0) then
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
    update public.bookings set status = 'expired' where id = b.id;
    perform public.log_booking_event(b.id, 'paid_late_no_capacity', v_from, 'expired');
    perform public.notify_team('team_paid_late_conflict', b.id);
    return jsonb_build_object('status', 'expired_conflict');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hold expiry (pg_cron every minute)
-- ---------------------------------------------------------------------------
create or replace function public.expire_holds()
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  n int := 0;
begin
  perform set_config('app.actor', 'system:expire_holds', true);
  for r in
    update public.bookings set status = 'expired'
    where status = 'pending_payment' and hold_expires_at <= now()
    returning id
  loop
    perform public.log_booking_event(r.id, 'expired', 'pending_payment', 'expired');
    perform public.notify_organiser('booking_expired', r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff: payment decisions and booking changes
-- ---------------------------------------------------------------------------
create or replace function public.require_staff()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    perform public.raise_app('FORBIDDEN', 'You don''t have permission to do that.');
  end if;
end;
$$;

create or replace function public.require_owner()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_owner() then
    perform public.raise_app('FORBIDDEN', 'Only the owner can do that.');
  end if;
end;
$$;

create or replace function public.approve_payment(p_booking uuid, p_notes text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  v_code text;
begin
  perform public.require_staff();
  select * into b from public.bookings where id = p_booking for update;
  if b.status is distinct from 'awaiting_verification' then
    perform public.raise_app('INVALID_STATE', 'Only bookings awaiting verification can be approved.');
  end if;

  loop
    v_code := 'ART-' || public.random_code(6);
    exit when not exists (select 1 from public.bookings where group_code = v_code);
  end loop;

  update public.payments
     set decision = 'approved', reviewed_by = auth.uid(), reviewed_at = now(),
         amount_received = amount_claimed,
         internal_notes = coalesce(nullif(trim(p_notes), ''), internal_notes)
   where id = (select id from public.payments where booking_id = b.id and decision = 'pending'
               order by submitted_at desc limit 1);

  update public.bookings
     set status = 'confirmed', group_code = v_code, confirmed_at = now()
   where id = b.id;

  perform public.log_booking_event(b.id, 'payment_approved', 'awaiting_verification', 'confirmed');
  perform public.notify_organiser('booking_confirmed', b.id);
  return jsonb_build_object('status', 'confirmed', 'group_code', v_code);
end;
$$;

create or replace function public.reject_payment(p_booking uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  s public.settings;
begin
  perform public.require_staff();
  if nullif(trim(p_reason), '') is null then
    perform public.raise_app('REASON_REQUIRED', 'Please give a reason. The customer will see it.');
  end if;
  select * into s from public.settings where id = 1;
  select * into b from public.bookings where id = p_booking for update;
  if b.status is distinct from 'awaiting_verification' then
    perform public.raise_app('INVALID_STATE', 'Only bookings awaiting verification can be rejected.');
  end if;

  update public.payments
     set decision = 'rejected', reason = trim(p_reason), reviewed_by = auth.uid(), reviewed_at = now()
   where id = (select id from public.payments where booking_id = b.id and decision = 'pending'
               order by submitted_at desc limit 1);

  -- The places were still counted while awaiting verification, so a fresh
  -- hold never exceeds capacity.
  update public.bookings
     set status = 'pending_payment', hold_expires_at = now() + make_interval(mins => s.hold_minutes)
   where id = b.id;

  perform public.log_booking_event(b.id, 'payment_rejected', 'awaiting_verification', 'pending_payment',
                                   jsonb_build_object('reason', trim(p_reason)));
  perform public.notify_organiser('payment_rejected', b.id, jsonb_build_object('reason', trim(p_reason)));
  return jsonb_build_object('status', 'pending_payment');
end;
$$;

create or replace function public.cancel_booking(p_booking uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  g record;
begin
  perform public.require_staff();
  select * into b from public.bookings where id = p_booking for update;
  if b.status not in ('pending_payment', 'awaiting_verification', 'confirmed', 'rescheduled') then
    perform public.raise_app('INVALID_STATE', 'This booking can''t be cancelled.');
  end if;
  update public.bookings
     set status = 'cancelled', cancelled_at = now(), cancel_reason = nullif(trim(p_reason), '')
   where id = b.id;
  perform public.log_booking_event(b.id, 'cancelled', b.status, 'cancelled', jsonb_build_object('reason', p_reason));
  perform public.notify_organiser('booking_cancelled', b.id, jsonb_build_object('reason', p_reason));
  for g in select email from public.guest_registrations where booking_id = b.id and not is_organiser loop
    perform public.queue_notification('guest_booking_cancelled', g.email::text, b.id);
  end loop;
  return jsonb_build_object('status', 'cancelled');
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
  v_cap := public.slot_capacity(b.location_id, p_date, p_tmpl);
  if public.slot_used(b.location_id, p_date, p_tmpl, b.id) + b.guests > coalesce(v_cap, 0) then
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

create or replace function public.resend_confirmation(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare b public.bookings;
begin
  perform public.require_staff();
  select * into b from public.bookings where id = p_booking;
  if b.status not in ('confirmed', 'rescheduled') then
    perform public.raise_app('INVALID_STATE', 'Only confirmed bookings have a confirmation to resend.');
  end if;
  perform public.notify_organiser('booking_confirmed_resent', b.id);
  perform public.log_booking_event(b.id, 'confirmation_resent', b.status, b.status);
end;
$$;

-- ---------------------------------------------------------------------------
-- Guest registration
-- ---------------------------------------------------------------------------
create or replace function public.lookup_group_code(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bookings;
  s public.settings;
begin
  select * into s from public.settings where id = 1;
  select * into b from public.bookings where group_code = upper(trim(p_code));
  if b.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if b.status not in ('confirmed', 'rescheduled') then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;
  if b.ends_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'past');
  end if;
  return (
    select jsonb_build_object(
      'ok', true,
      'code', b.group_code,
      'location_name', l.name,
      'location_address', l.address,
      'experience_name', e.name,
      'session_date', b.session_date,
      'session_label', t.label,
      'starts_at', b.starts_at,
      'guests', b.guests,
      'registered', (select count(*) from public.guest_registrations g where g.booking_id = b.id),
      'deadline', b.starts_at - make_interval(hours => s.registration_deadline_hours),
      'deadline_passed', now() > b.starts_at - make_interval(hours => s.registration_deadline_hours)
    )
    from public.locations l, public.experiences e, public.session_templates t
    where l.id = b.location_id and e.id = b.experience_id and t.id = b.session_template_id
  );
end;
$$;

create or replace function public.register_guest(p_code text, p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  s public.settings;
  v_name text := nullif(trim(p ->> 'full_name'), '');
  v_email text := lower(nullif(trim(p ->> 'email'), ''));
  v_age public.age_range;
  v_allergies text[] := coalesce(array(select jsonb_array_elements_text(p -> 'allergies')), '{}');
  v_dietary text[] := coalesce(array(select jsonb_array_elements_text(p -> 'dietary')), '{}');
  v_count int;
begin
  select * into s from public.settings where id = 1;
  select * into b from public.bookings where group_code = upper(trim(p_code)) for update;
  if b.id is null then
    perform public.raise_app('CODE_NOT_FOUND', 'We couldn''t find that group code. Please check it with your organiser.');
  end if;
  if b.status not in ('confirmed', 'rescheduled') or b.ends_at <= now() then
    perform public.raise_app('CODE_INACTIVE', 'This group code isn''t active. Please check with your organiser.');
  end if;
  if v_name is null or length(v_name) > 120 then
    perform public.raise_app('INVALID_NAME', 'Please enter your real name.');
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform public.raise_app('INVALID_EMAIL', 'Please enter a valid email address.');
  end if;
  begin
    v_age := (p ->> 'age_range')::public.age_range;
  exception when others then
    v_age := null;
  end;
  if v_age is null then
    perform public.raise_app('AGE_REQUIRED', 'Please choose your age range.');
  end if;
  if not public.valid_allergies(v_allergies) or not public.valid_dietary(v_dietary) then
    perform public.raise_app('INVALID_ALLERGIES', 'Please choose allergies and dietary needs from the list.');
  end if;

  if exists (select 1 from public.guest_registrations where booking_id = b.id and email = v_email::extensions.citext) then
    perform public.raise_app('ALREADY_REGISTERED', 'This email is already registered for this booking.');
  end if;
  select count(*) into v_count from public.guest_registrations where booking_id = b.id;
  if v_count >= b.guests then
    perform public.raise_app('BOOKING_FULL', format('All %s places in this booking are already registered.', b.guests));
  end if;

  perform set_config('app.actor', 'guest:' || v_email, true);
  insert into public.guest_registrations (booking_id, full_name, nickname, email, age_range, allergies, dietary, allergy_notes, is_organiser)
  values (b.id, v_name, nullif(trim(p ->> 'nickname'), ''), v_email, v_age, v_allergies, v_dietary,
          nullif(trim(p ->> 'allergy_notes'), ''), v_email::extensions.citext = b.organiser_email);

  perform public.queue_notification('guest_registered', v_email, b.id, null,
    jsonb_build_object('full_name', v_name));

  return jsonb_build_object(
    'registered', v_count + 1,
    'guests', b.guests,
    'after_deadline', now() > b.starts_at - make_interval(hours => s.registration_deadline_hours)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window)
-- ---------------------------------------------------------------------------
create or replace function public.check_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count int;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_max;
end;
$$;

-- ---------------------------------------------------------------------------
-- Private events
-- ---------------------------------------------------------------------------
create or replace function public.create_enquiry(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.enquiries (
    name, company, email, phone, whatsapp, preferred_location_id, event_type, guests,
    preferred_date, preferred_time, duration, budget_band, activities, food_requirements, additional_info
  ) values (
    trim(p ->> 'name'), nullif(trim(p ->> 'company'), ''), lower(trim(p ->> 'email')), trim(p ->> 'phone'),
    nullif(trim(p ->> 'whatsapp'), ''), nullif(p ->> 'preferred_location_id', '')::uuid,
    trim(p ->> 'event_type'), (p ->> 'guests')::int, nullif(p ->> 'preferred_date', '')::date,
    nullif(p ->> 'preferred_time', ''), nullif(p ->> 'duration', ''), nullif(p ->> 'budget_band', ''),
    coalesce(array(select jsonb_array_elements_text(p -> 'activities')), '{}'),
    nullif(trim(p ->> 'food_requirements'), ''), nullif(trim(p ->> 'additional_info'), '')
  ) returning id into v_id;

  perform public.queue_notification('enquiry_received', lower(trim(p ->> 'email')), null, v_id);
  perform public.notify_team('team_new_enquiry', null, v_id);
  return v_id;
end;
$$;

create or replace function public.send_quote(
  p_enquiry uuid, p_total integer, p_deposit_percent integer, p_expiry date, p_terms text
)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare q public.enquiries;
begin
  perform public.require_staff();
  if p_total is null or p_total <= 0 then
    perform public.raise_app('INVALID_QUOTE', 'Please enter the quoted total.');
  end if;
  if p_deposit_percent is null or p_deposit_percent not between 0 and 100 then
    perform public.raise_app('INVALID_QUOTE', 'Deposit must be between 0 and 100%.');
  end if;
  if p_expiry is null or p_expiry < public.lagos_today() then
    perform public.raise_app('INVALID_QUOTE', 'Please choose an expiry date in the future.');
  end if;
  update public.enquiries
     set quote_total = p_total, deposit_percent = p_deposit_percent, quote_expiry = p_expiry,
         payment_terms = nullif(trim(p_terms), ''), quote_sent_at = now(), status = 'quoted'
   where id = p_enquiry
  returning * into q;
  if q.id is null then
    perform public.raise_app('NOT_FOUND', 'Enquiry not found.');
  end if;
  perform public.queue_notification('quote_issued', q.email::text, null, q.id);
end;
$$;

create or replace function public.record_enquiry_payment(
  p_enquiry uuid, p_amount integer, p_transfer_reference text, p_notes text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  q public.enquiries;
  v_deposit int;
begin
  perform public.require_staff();
  if p_amount is null or p_amount <= 0 then
    perform public.raise_app('INVALID_AMOUNT', 'Please enter the amount received.');
  end if;
  select * into q from public.enquiries where id = p_enquiry for update;
  if q.quote_total is null then
    perform public.raise_app('NO_QUOTE', 'Send a quotation before recording payments.');
  end if;

  insert into public.payments (enquiry_id, provider, transfer_reference, amount_received, decision,
                               reviewed_by, reviewed_at, internal_notes)
  values (q.id, 'manual', nullif(trim(p_transfer_reference), ''), p_amount, 'approved', auth.uid(), now(), p_notes);

  v_deposit := ceil(q.quote_total * coalesce(q.deposit_percent, 0) / 100.0);
  update public.enquiries
     set amount_received = amount_received + p_amount,
         status = case
           when amount_received + p_amount >= quote_total then 'paid_in_full'
           when amount_received + p_amount >= v_deposit and v_deposit > 0 then 'deposit_paid'
           else status end
   where id = q.id
  returning * into q;
  return jsonb_build_object('amount_received', q.amount_received, 'status', q.status);
end;
$$;

create or replace function public.confirm_private_event(
  p_enquiry uuid, p_location uuid, p_date date, p_tmpl uuid, p_override boolean default false
)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  q public.enquiries;
  v_clash int;
begin
  perform public.require_staff();
  select * into q from public.enquiries where id = p_enquiry for update;
  if q.id is null then
    perform public.raise_app('NOT_FOUND', 'Enquiry not found.');
  end if;
  if q.status not in ('accepted', 'deposit_paid', 'paid_in_full') then
    perform public.raise_app('INVALID_STATE', 'Confirm a private event after the quote is accepted and paid as agreed.');
  end if;

  select count(*) into v_clash from public.bookings b
  where b.location_id = p_location and b.session_date = p_date
    and (p_tmpl is null or b.session_template_id = p_tmpl)
    and (b.status in ('confirmed', 'rescheduled', 'awaiting_verification')
         or (b.status = 'pending_payment' and b.hold_expires_at > now()));
  if v_clash > 0 and not p_override then
    perform public.raise_app('SLOT_HAS_BOOKINGS',
      format('%s booking(s) already exist in that slot. Reschedule them first, or confirm anyway.', v_clash));
  end if;

  insert into public.blocked_slots (location_id, blocked_date, session_template_id, reason, enquiry_id, created_by)
  values (p_location, p_date, p_tmpl, 'Private event: ' || q.name, q.id, auth.uid())
  on conflict do nothing;

  update public.enquiries
     set status = 'confirmed', confirmed_location_id = p_location, confirmed_date = p_date,
         confirmed_session_template_id = p_tmpl
   where id = q.id;
  perform public.queue_notification('private_event_confirmed', q.email::text, null, q.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Characters
-- ---------------------------------------------------------------------------
create or replace function public.deal_characters(
  p_location uuid, p_date date, p_tmpl uuid, p_set uuid, p_count integer
)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare v_available int;
begin
  perform public.require_staff();
  if p_count is null or p_count < 1 or p_count > 200 then
    perform public.raise_app('INVALID_COUNT', 'Choose how many cards to deal.');
  end if;
  select count(*) into v_available
  from public.character_set_items i join public.characters c on c.id = i.character_id
  where i.set_id = p_set and c.active;
  if v_available < p_count then
    perform public.raise_app('NOT_ENOUGH_CHARACTERS',
      format('This set has %s active characters; you asked for %s. Add characters or choose a bigger set.', v_available, p_count));
  end if;

  delete from public.session_characters
  where location_id = p_location and session_date = p_date and session_template_id = p_tmpl;

  insert into public.session_characters (location_id, session_date, session_template_id, number, character_id)
  select p_location, p_date, p_tmpl, row_number() over (), c.id
  from (
    select c.id from public.character_set_items i
    join public.characters c on c.id = i.character_id
    where i.set_id = p_set and c.active
    order by random()
    limit p_count
  ) c;
  return p_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin read models
-- ---------------------------------------------------------------------------
create view public.booking_list
with (security_invoker = true) as
select
  b.id, b.reference, b.status, b.session_date, b.starts_at, b.guests, b.total,
  b.organiser_name, b.organiser_email, b.organiser_whatsapp, b.has_under_18, b.under_18_count, b.under_18_ages,
  b.group_code, b.hold_expires_at, b.created_at, b.addon_total,
  b.location_id, l.name as location_name,
  b.session_template_id, t.label as session_label, t.start_time,
  b.package_id, pk.name as package_name, pk.code as package_code,
  e.name as experience_name,
  (select count(*) from public.guest_registrations g where g.booking_id = b.id)::int as registered_count,
  (cardinality(b.group_allergies) > 0 or b.allergy_notes is not null
   or exists (select 1 from public.guest_registrations g
              where g.booking_id = b.id and (cardinality(g.allergies) > 0 or g.allergy_notes is not null))) as has_allergy
from public.bookings b
join public.locations l on l.id = b.location_id
join public.session_templates t on t.id = b.session_template_id
join public.packages pk on pk.id = b.package_id
join public.experiences e on e.id = b.experience_id;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := public.lagos_today();
  v jsonb;
begin
  perform public.require_staff();
  select jsonb_build_object(
    'today', v_today,
    'sessions', coalesce((
      select jsonb_agg(x order by x ->> 'location_name', x ->> 'start_time') from (
        select jsonb_build_object(
          'location_id', l.id, 'location_name', l.name,
          'session_template_id', t.id, 'label', t.label, 'start_time', t.start_time,
          'capacity', public.slot_capacity(l.id, v_today, t.id),
          'booked', public.slot_used(l.id, v_today, t.id),
          'registered', (select count(*) from public.guest_registrations g join public.bookings b on b.id = g.booking_id
                         where b.location_id = l.id and b.session_date = v_today and b.session_template_id = t.id
                           and b.status in ('confirmed', 'rescheduled')),
          'has_allergy', exists (select 1 from public.booking_list bl
                                 where bl.location_id = l.id and bl.session_date = v_today
                                   and bl.session_template_id = t.id and bl.status in ('confirmed', 'rescheduled')
                                   and bl.has_allergy)
        ) as x
        from public.locations l cross join public.session_templates t
        where l.status = 'active' and t.active
          and public.slot_used(l.id, v_today, t.id) > 0
      ) s), '[]'::jsonb),
    'awaiting_verification', (select count(*) from public.bookings where status = 'awaiting_verification'),
    'pending_payment', (select count(*) from public.bookings where status = 'pending_payment' and hold_expires_at > now()),
    'new_enquiries', (select count(*) from public.enquiries where status = 'new'),
    'revenue_month', case when public.is_owner() then (
        select coalesce(sum(b.total), 0) from public.bookings b
        where b.status in ('confirmed', 'rescheduled')
          and (b.confirmed_at at time zone 'Africa/Lagos')::date >= date_trunc('month', v_today)::date)
        + (select coalesce(sum(p.amount_received), 0) from public.payments p
           where p.enquiry_id is not null and p.decision = 'approved'
             and (p.reviewed_at at time zone 'Africa/Lagos')::date >= date_trunc('month', v_today)::date)
      end,
    'outstanding', case when public.is_owner() then (
        select coalesce(sum(total), 0) from public.bookings
        where status = 'awaiting_verification' or (status = 'pending_payment' and hold_expires_at > now()))
        + (select coalesce(sum(greatest(quote_total - amount_received, 0)), 0) from public.enquiries
           where status in ('accepted', 'deposit_paid'))
      end
  ) into v;
  return v;
end;
$$;

create or replace function public.admin_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_owner();
  return jsonb_build_object(
    'by_location', coalesce((select jsonb_agg(r) from (
        select l.name as key, count(*) as bookings, sum(b.guests) as guests, sum(b.total) as revenue, sum(b.addon_total) as addon_revenue
        from public.bookings b join public.locations l on l.id = b.location_id
        where b.status in ('confirmed', 'rescheduled') and b.session_date between p_from and p_to
        group by l.name order by l.name) r), '[]'::jsonb),
    'by_package', coalesce((select jsonb_agg(r) from (
        select pk.name as key, count(*) as bookings, sum(b.guests) as guests, sum(b.total) as revenue, sum(b.addon_total) as addon_revenue
        from public.bookings b join public.packages pk on pk.id = b.package_id
        where b.status in ('confirmed', 'rescheduled') and b.session_date between p_from and p_to
        group by pk.name, pk.sort_order order by pk.sort_order) r), '[]'::jsonb),
    'by_session', coalesce((select jsonb_agg(r) from (
        select t.label as key, count(*) as bookings, sum(b.guests) as guests, sum(b.total) as revenue, sum(b.addon_total) as addon_revenue
        from public.bookings b join public.session_templates t on t.id = b.session_template_id
        where b.status in ('confirmed', 'rescheduled') and b.session_date between p_from and p_to
        group by t.label, t.start_time order by t.start_time) r), '[]'::jsonb),
    'addons', coalesce((select jsonb_agg(r) from (
        select ba.name as key, sum(ba.quantity) as quantity, sum(ba.line_total) as revenue
        from public.booking_addons ba join public.bookings b on b.id = ba.booking_id
        where b.status in ('confirmed', 'rescheduled') and b.session_date between p_from and p_to
        group by ba.name order by sum(ba.line_total) desc) r), '[]'::jsonb),
    'private', (select jsonb_build_object(
        'enquiries', count(*),
        'quoted', count(*) filter (where quote_total is not null),
        'won', count(*) filter (where status in ('accepted','deposit_paid','paid_in_full','confirmed')),
        'lost', count(*) filter (where status = 'lost'),
        'quoted_value', coalesce(sum(quote_total) filter (where status in ('accepted','deposit_paid','paid_in_full','confirmed')), 0),
        'received', coalesce(sum(amount_received), 0))
      from public.enquiries where (created_at at time zone 'Africa/Lagos')::date between p_from and p_to)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.is_staff(), public.is_owner(), public.get_public_settings(), public.get_policy(text),
  public.get_availability(uuid, date, date, integer, boolean),
  public.bookable_location_ids(), public.location_max_capacity(uuid),
  public.quote_price(uuid, uuid, integer, uuid, jsonb),
  public.lagos_today()
to anon, authenticated;

grant execute on function
  public.approve_payment(uuid, text), public.reject_payment(uuid, text),
  public.cancel_booking(uuid, text), public.reschedule_booking(uuid, date, uuid),
  public.resend_confirmation(uuid), public.send_quote(uuid, integer, integer, date, text),
  public.record_enquiry_payment(uuid, integer, text, text),
  public.confirm_private_event(uuid, uuid, date, uuid, boolean),
  public.deal_characters(uuid, date, uuid, uuid, integer),
  public.admin_overview(), public.admin_report(date, date),
  public.slot_capacity(uuid, date, uuid), public.slot_used(uuid, date, uuid, uuid)
to authenticated;

grant execute on all functions in schema public to service_role;
grant select on public.booking_list to authenticated;
