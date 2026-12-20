-- =============================================================================
-- ART I DO · One-time production setup (GENERATED, do not edit by hand)
-- Paste into Supabase Dashboard → SQL Editor on a NEW, EMPTY project and Run.
-- Contents: every file in supabase/migrations (in order) + supabase/seed.sql,
-- then records the migrations so the Supabase CLI won't re-apply them later.
-- All or nothing: if any statement fails, nothing is kept.
-- An EXISTING project only needs the new migration files, not this.
-- =============================================================================
begin;

-- >>> 20261216000100_schema.sql
-- =============================================================================
-- ART I DO · 0001 · Core schema
-- Money is whole Naira (integer). Instants are timestamptz (UTC); session dates
-- are calendar dates in Africa/Lagos (UTC+1, no DST).
-- =============================================================================

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.catalogue_status   as enum ('active', 'coming_soon', 'inactive');
create type public.charged_per        as enum ('booking', 'guest');
create type public.booking_status     as enum (
  'pending_payment', 'awaiting_verification', 'confirmed',
  'rescheduled', 'cancelled', 'expired'
);
create type public.age_range          as enum ('18_plus', '13_17', '6_12', 'under_6');
create type public.payment_provider   as enum ('manual', 'paystack', 'flutterwave');
create type public.payment_decision   as enum ('pending', 'approved', 'rejected');
create type public.enquiry_status     as enum (
  'new', 'contacted', 'quoted', 'accepted',
  'deposit_paid', 'paid_in_full', 'confirmed', 'lost'
);
create type public.notification_channel as enum ('email', 'whatsapp');
create type public.notification_status  as enum ('queued', 'sent', 'failed', 'skipped');
create type public.staff_role         as enum ('staff', 'owner');
create type public.gallery_kind       as enum ('image', 'video');
create type public.gallery_category   as enum (
  'figurine', 'events', 'private', 'groups', 'celebrations', 'splatter'
);
create type public.faq_category       as enum ('experience', 'bookings', 'food', 'practical');

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff (admin users). Linked to Supabase Auth; public sign-up is disabled.
-- ---------------------------------------------------------------------------
create table public.staff (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null,
  role        public.staff_role not null default 'staff',
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
create table public.locations (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  slug             text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  tagline          text,
  address          text,                       -- null = "To be announced"
  area             text,                       -- e.g. Victoria Island
  map_url          text,
  phone            text,
  whatsapp         text,
  hours            jsonb not null default '{}'::jsonb,
  food_info        text,
  parking_info     text,
  photos           text[] not null default '{}',
  status           public.catalogue_status not null default 'inactive',
  default_capacity integer check (default_capacity is null or default_capacity > 0),
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.experiences (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  slug              text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  short_desc        text,
  description       text,
  price_per_person  integer check (price_per_person is null or price_per_person > 0),
                    -- null = price not set yet; the experience cannot be booked
  duration_min      integer not null default 120 check (duration_min > 0),
  inclusions        text[] not null default '{}',
  photos            text[] not null default '{}',
  status            public.catalogue_status not null default 'inactive',
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.location_experiences (
  location_id    uuid not null references public.locations (id) on delete cascade,
  experience_id  uuid not null references public.experiences (id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (location_id, experience_id)
);

-- Booking types: The Duo (exactly 2) and The Crew (6–12).
create table public.packages (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique check (code ~ '^[a-z0-9_]+$'),
  name                text not null,
  tagline             text,
  min_guests          integer not null check (min_guests >= 1),
  max_guests          integer not null,
  adjustment_percent  integer not null default 0 check (adjustment_percent between -90 and 100),
  inclusions          text[] not null default '{}',
  active              boolean not null default true,
  sort_order          integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (max_guests >= min_guests)
);

create table public.addons (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  description  text,
  price        integer check (price is null or price >= 0),  -- null = not priced, not offered
  charged_per  public.charged_per not null default 'booking',
  active       boolean not null default false,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (not active or price is not null)
);

create table public.session_templates (
  id                uuid primary key default gen_random_uuid(),
  label             text not null,
  start_time        time not null,              -- Lagos local time
  duration_min      integer not null default 120 check (duration_min > 0),
  open_to_under_18  boolean not null default false,
  active            boolean not null default true,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Capacity in guests for each location × session. Falls back to
-- locations.default_capacity when there is no row.
create table public.session_capacity (
  location_id          uuid not null references public.locations (id) on delete cascade,
  session_template_id  uuid not null references public.session_templates (id) on delete cascade,
  capacity             integer not null check (capacity >= 0),
  updated_at           timestamptz not null default now(),
  primary key (location_id, session_template_id)
);

create table public.events (
  id                   uuid primary key default gen_random_uuid(),
  title                text not null,
  slug                 text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description          text,
  photos               text[] not null default '{}',
  location_id          uuid not null references public.locations (id),
  experience_id        uuid not null references public.experiences (id),
  event_date           date not null,
  session_template_id  uuid not null references public.session_templates (id),
  price_per_person     integer check (price_per_person is null or price_per_person > 0),
  capacity             integer check (capacity is null or capacity > 0),
  published            boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (location_id, event_date, session_template_id),
  foreign key (location_id, experience_id)
    references public.location_experiences (location_id, experience_id)
);

create table public.gallery_items (
  id          uuid primary key default gen_random_uuid(),
  kind        public.gallery_kind not null default 'image',
  url         text not null,
  poster_url  text,
  caption     text,
  category    public.gallery_category not null,
  location_id uuid references public.locations (id) on delete set null,
  sort_order  integer not null default 0,
  published   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.faq_items (
  id          uuid primary key default gen_random_uuid(),
  category    public.faq_category not null,
  question    text not null,
  answer_md   text not null,
  sort_order  integer not null default 0,
  published   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Single-row settings. Contact and bank fields stay null until supplied:
-- the site shows labelled placeholders and never invents values.
create table public.settings (
  id                          integer primary key default 1 check (id = 1),
  enquiries_email             text not null default 'enquiries@artidostudio.com',
  phone                       text,
  whatsapp                    text,                -- international format, digits only, e.g. 234…
  instagram_url               text,
  tiktok_url                  text,
  facebook_url                text,
  x_url                       text,
  bank_account_name           text,
  bank_name                   text,
  bank_account_number         text check (bank_account_number is null or bank_account_number ~ '^[0-9]{10}$'),
  hold_minutes                integer not null default 30 check (hold_minutes between 5 and 1440),
  late_proof_grace_hours      integer not null default 24 check (late_proof_grace_hours between 0 and 168),
  registration_deadline_hours integer not null default 24 check (registration_deadline_hours between 0 and 336),
  booking_window_days         integer not null default 60 check (booking_window_days between 7 and 365),
  limited_threshold           integer not null default 4 check (limited_threshold >= 0),
  terms_md                    text not null default '',
  cancellation_md             text not null default '',
  privacy_md                  text not null default '',
  updated_at                  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Private events (enquiries + quotations). Created before bookings/payments
-- because blocked_slots and payments reference it.
-- ---------------------------------------------------------------------------
create table public.enquiries (
  id                             uuid primary key default gen_random_uuid(),
  name                           text not null,
  company                        text,
  email                          extensions.citext not null,
  phone                          text not null,
  whatsapp                       text,
  preferred_location_id          uuid references public.locations (id) on delete set null,
  event_type                     text not null,
  guests                         integer not null check (guests > 0),
  preferred_date                 date,
  preferred_time                 text,
  duration                       text,
  budget_band                    text,
  activities                     text[] not null default '{}',
  food_requirements              text,
  additional_info                text,
  status                         public.enquiry_status not null default 'new',
  quote_total                    integer check (quote_total is null or quote_total > 0),
  deposit_percent                integer check (deposit_percent is null or deposit_percent between 0 and 100),
  quote_expiry                   date,
  payment_terms                  text,
  quote_sent_at                  timestamptz,
  amount_received                integer not null default 0 check (amount_received >= 0),
  confirmed_location_id          uuid references public.locations (id),
  confirmed_date                 date,
  confirmed_session_template_id  uuid references public.session_templates (id),  -- null = whole day
  notes                          text,
  created_at                     timestamptz not null default now(),
  updated_at                     timestamptz not null default now()
);

create table public.blocked_slots (
  id                   uuid primary key default gen_random_uuid(),
  location_id          uuid not null references public.locations (id) on delete cascade,
  blocked_date         date not null,
  session_template_id  uuid references public.session_templates (id) on delete cascade,  -- null = whole day
  reason               text,
  enquiry_id           uuid references public.enquiries (id) on delete set null,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now()
);
create unique index blocked_slots_unique
  on public.blocked_slots (location_id, blocked_date, coalesce(session_template_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- Bookings. No public access: every write goes through SECURITY DEFINER
-- functions (week 2) that lock the slot and check capacity.
-- ---------------------------------------------------------------------------
create table public.bookings (
  id                   uuid primary key default gen_random_uuid(),
  reference            text not null unique check (reference ~ '^AIDO-[A-Z2-9]{5}$'),
  access_token_hash    text not null,
  location_id          uuid not null references public.locations (id),
  experience_id        uuid not null references public.experiences (id),
  package_id           uuid not null references public.packages (id),
  event_id             uuid references public.events (id),
  session_date         date not null,
  session_template_id  uuid not null references public.session_templates (id),
  starts_at            timestamptz not null,
  ends_at              timestamptz not null,
  guests               integer not null check (guests > 0),
  has_under_18         boolean not null default false,
  under_18_count       integer check (under_18_count is null or under_18_count >= 0),
  under_18_ages        text,
  -- price snapshot
  unit_price           integer not null check (unit_price >= 0),
  adjustment_percent   integer not null default 0,
  price_per_guest      integer not null check (price_per_guest >= 0),
  subtotal             integer not null check (subtotal >= 0),
  addon_total          integer not null default 0 check (addon_total >= 0),
  discount_total       integer not null default 0 check (discount_total >= 0),
  total                integer not null check (total >= 0),
  -- organiser
  organiser_name       text not null,
  organiser_email      extensions.citext not null,
  organiser_whatsapp   text,
  group_allergies      text[] not null default '{}',
  group_dietary        text[] not null default '{}',
  allergy_notes        text,
  -- lifecycle
  status               public.booking_status not null default 'pending_payment',
  hold_expires_at      timestamptz,
  group_code           text unique check (group_code is null or group_code ~ '^ART-[A-Z2-9]{6}$'),
  confirmed_at         timestamptz,
  cancelled_at         timestamptz,
  cancel_reason        text,
  internal_notes       text,
  terms_accepted_at    timestamptz not null,
  -- reserved for later phases (unused in Phase 1)
  customer_id          uuid,
  promo_code_id        uuid,
  voucher_id           uuid,
  source               text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (ends_at > starts_at),
  check (not has_under_18 or under_18_count >= 1),
  check (under_18_count is null or under_18_count <= guests),
  check (status <> 'pending_payment' or hold_expires_at is not null),
  check (status not in ('confirmed', 'rescheduled') or group_code is not null)
);
create index bookings_slot_idx
  on public.bookings (location_id, session_date, session_template_id, status);
create index bookings_status_hold_idx
  on public.bookings (status, hold_expires_at);
create index bookings_email_idx on public.bookings (organiser_email);

create table public.booking_addons (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings (id) on delete cascade,
  addon_id     uuid references public.addons (id) on delete set null,
  name         text not null,          -- snapshot
  unit_price   integer not null check (unit_price >= 0),
  charged_per  public.charged_per not null,
  quantity     integer not null check (quantity > 0),
  line_total   integer not null check (line_total >= 0),
  created_at   timestamptz not null default now()
);
create index booking_addons_booking_idx on public.booking_addons (booking_id);

create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  booking_id          uuid references public.bookings (id) on delete cascade,
  enquiry_id          uuid references public.enquiries (id) on delete cascade,
  provider            public.payment_provider not null default 'manual',
  transfer_reference  text,
  receipt_path        text,
  amount_claimed      integer check (amount_claimed is null or amount_claimed > 0),
  amount_received     integer check (amount_received is null or amount_received >= 0),
  submitted_at        timestamptz not null default now(),
  decision            public.payment_decision not null default 'pending',
  reason              text,
  reviewed_by         uuid references auth.users (id) on delete set null,
  reviewed_at         timestamptz,
  internal_notes      text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (num_nonnulls(booking_id, enquiry_id) = 1)
);
create index payments_booking_idx on public.payments (booking_id);
create index payments_enquiry_idx on public.payments (enquiry_id);
create index payments_decision_idx on public.payments (decision);

create table public.guest_registrations (
  id             uuid primary key default gen_random_uuid(),
  booking_id     uuid not null references public.bookings (id) on delete cascade,
  full_name      text not null,
  nickname       text,
  email          extensions.citext not null,
  age_range      public.age_range not null,
  allergies      text[] not null default '{}',
  dietary        text[] not null default '{}',
  allergy_notes  text,
  is_organiser   boolean not null default false,
  registered_at  timestamptz not null default now(),
  unique (booking_id, email)
);

-- Customer-visible history of a booking.
create table public.booking_events (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings (id) on delete cascade,
  kind         text not null,
  from_status  public.booking_status,
  to_status    public.booking_status,
  data         jsonb not null default '{}'::jsonb,
  actor_id     uuid references auth.users (id) on delete set null,
  actor_label  text,
  at           timestamptz not null default now()
);
create index booking_events_booking_idx on public.booking_events (booking_id, at);

-- ---------------------------------------------------------------------------
-- Art I Do Universe characters. Never readable by the public.
-- ---------------------------------------------------------------------------
create table public.characters (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  profession   text not null,
  personality  text not null,
  mission      text not null,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.character_sets (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  description  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.character_set_items (
  set_id        uuid not null references public.character_sets (id) on delete cascade,
  character_id  uuid not null references public.characters (id) on delete cascade,
  primary key (set_id, character_id)
);

create table public.session_characters (
  id                   uuid primary key default gen_random_uuid(),
  location_id          uuid not null references public.locations (id) on delete cascade,
  session_date         date not null,
  session_template_id  uuid not null references public.session_templates (id) on delete cascade,
  number               integer not null check (number >= 1),
  character_id         uuid not null references public.characters (id),
  created_at           timestamptz not null default now(),
  unique (location_id, session_date, session_template_id, number),
  unique (location_id, session_date, session_template_id, character_id)
);

-- ---------------------------------------------------------------------------
-- System
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid,
  actor_label  text,
  action       text not null,         -- INSERT | UPDATE | DELETE | custom verb
  table_name   text not null,
  record_id    text,
  before       jsonb,
  after        jsonb,
  at           timestamptz not null default now()
);
create index audit_log_record_idx on public.audit_log (table_name, record_id, at desc);

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  channel      public.notification_channel not null,
  recipient    text not null,
  template     text not null,
  payload      jsonb not null default '{}'::jsonb,
  booking_id   uuid references public.bookings (id) on delete set null,
  enquiry_id   uuid references public.enquiries (id) on delete set null,
  status       public.notification_status not null default 'queued',
  provider_id  text,
  error        text,
  attempts     integer not null default 0,
  dedupe_key   text unique,           -- e.g. 'reminder_24h:<booking_id>:<recipient>'
  sent_at      timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index notifications_status_idx on public.notifications (status, created_at);

create table public.rate_limits (
  key           text not null,
  window_start  timestamptz not null,
  count         integer not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'staff','locations','experiences','packages','addons','session_templates',
    'session_capacity','events','gallery_items','faq_items','settings','enquiries',
    'bookings','payments','characters','character_sets','notifications'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end;
$$;

-- >>> 20261216000200_security.sql
-- =============================================================================
-- ART I DO · 0002 · Row-level security, roles, audit
--
-- Model:
--   * anon / authenticated (public site): read active, published catalogue only.
--   * staff: read everything operational; write day-to-day data.
--   * owner: also prices, packages, add-ons, settings (incl. bank) and staff.
--   * bookings / payments / guests: no direct public access at all. Customer
--     actions go through server code calling SECURITY DEFINER functions.
--   * characters: never readable by the public.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Role helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid() and s.active
  );
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid() and s.active and s.role = 'owner'
  );
$$;

revoke all on function public.is_staff() from public;
revoke all on function public.is_owner() from public;
grant execute on function public.is_staff() to anon, authenticated, service_role;
grant execute on function public.is_owner() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public catalogue reads
-- ---------------------------------------------------------------------------
create policy "public reads visible locations" on public.locations
  for select to anon, authenticated
  using (status <> 'inactive' or public.is_staff());

create policy "public reads visible experiences" on public.experiences
  for select to anon, authenticated
  using (status <> 'inactive' or public.is_staff());

create policy "public reads location experiences" on public.location_experiences
  for select to anon, authenticated
  using (true);

create policy "public reads active packages" on public.packages
  for select to anon, authenticated
  using (active or public.is_staff());

create policy "public reads active addons" on public.addons
  for select to anon, authenticated
  using (active or public.is_staff());

create policy "public reads active session templates" on public.session_templates
  for select to anon, authenticated
  using (active or public.is_staff());

create policy "public reads session capacity" on public.session_capacity
  for select to anon, authenticated
  using (true);

create policy "public reads published events" on public.events
  for select to anon, authenticated
  using (published or public.is_staff());

create policy "public reads published gallery" on public.gallery_items
  for select to anon, authenticated
  using (published or public.is_staff());

create policy "public reads published faq" on public.faq_items
  for select to anon, authenticated
  using (published or public.is_staff());

-- ---------------------------------------------------------------------------
-- Staff writes: day-to-day content and operations
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'locations','location_experiences','session_templates','session_capacity',
    'events','gallery_items','faq_items','blocked_slots',
    'characters','character_sets','character_set_items','session_characters'
  ] loop
    execute format($f$
      create policy "staff insert %1$s" on public.%1$I for insert to authenticated
        with check (public.is_staff());
      create policy "staff update %1$s" on public.%1$I for update to authenticated
        using (public.is_staff()) with check (public.is_staff());
      create policy "staff delete %1$s" on public.%1$I for delete to authenticated
        using (public.is_staff());
    $f$, t);
  end loop;
end;
$$;

-- Owner-only writes: prices and commercial settings
do $$
declare t text;
begin
  foreach t in array array['experiences','packages','addons'] loop
    execute format($f$
      create policy "owner insert %1$s" on public.%1$I for insert to authenticated
        with check (public.is_owner());
      create policy "owner update %1$s" on public.%1$I for update to authenticated
        using (public.is_owner()) with check (public.is_owner());
      create policy "owner delete %1$s" on public.%1$I for delete to authenticated
        using (public.is_owner());
    $f$, t);
  end loop;
end;
$$;

-- Staff-only reads for operational tables (no public policy = no public access)
do $$
declare t text;
begin
  foreach t in array array[
    'blocked_slots','bookings','booking_addons','payments','guest_registrations',
    'booking_events','characters','character_sets','character_set_items',
    'session_characters','enquiries','notifications','audit_log'
  ] loop
    execute format(
      'create policy "staff read %1$s" on public.%1$I for select to authenticated using (public.is_staff())',
      t
    );
  end loop;
end;
$$;

-- Enquiries: staff manage the pipeline. Public inserts go through server code.
create policy "staff update enquiries" on public.enquiries
  for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Bookings: staff may only edit internal notes directly; every status change
-- goes through the booking functions.
revoke update on public.bookings from authenticated;
grant update (internal_notes) on public.bookings to authenticated;
create policy "staff update booking notes" on public.bookings
  for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Payments: staff may edit internal notes directly; decisions go through functions.
revoke update on public.payments from authenticated;
grant update (internal_notes) on public.payments to authenticated;
create policy "staff update payment notes" on public.payments
  for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Settings: owner reads and writes everything (bank details included).
-- Public-safe fields are exposed only through get_public_settings().
create policy "owner reads settings" on public.settings
  for select to authenticated using (public.is_owner());
create policy "owner updates settings" on public.settings
  for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
-- Staff (non-owner) can read settings through get_public_settings().

-- Staff table: everyone on staff sees the team; only owners change it.
create policy "staff read staff" on public.staff
  for select to authenticated using (public.is_staff());
create policy "owner insert staff" on public.staff
  for insert to authenticated with check (public.is_owner());
create policy "owner update staff" on public.staff
  for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
create policy "owner delete staff" on public.staff
  for delete to authenticated using (public.is_owner());

-- rate_limits: no policies; only SECURITY DEFINER functions touch it.

-- ---------------------------------------------------------------------------
-- Public settings (no bank details)
-- ---------------------------------------------------------------------------
create or replace function public.get_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'enquiries_email',             s.enquiries_email,
    'phone',                       s.phone,
    'whatsapp',                    s.whatsapp,
    'instagram_url',               s.instagram_url,
    'tiktok_url',                  s.tiktok_url,
    'facebook_url',                s.facebook_url,
    'x_url',                       s.x_url,
    'hold_minutes',                s.hold_minutes,
    'registration_deadline_hours', s.registration_deadline_hours,
    'booking_window_days',         s.booking_window_days,
    'bank_configured',             (s.bank_account_name is not null
                                    and s.bank_name is not null
                                    and s.bank_account_number is not null)
  )
  from public.settings s
  where s.id = 1;
$$;

create or replace function public.get_policy(p_kind text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
    when 'terms'        then s.terms_md
    when 'cancellation' then s.cancellation_md
    when 'privacy'      then s.privacy_md
  end
  from public.settings s
  where s.id = 1;
$$;

revoke all on function public.get_public_settings() from public;
revoke all on function public.get_policy(text) from public;
grant execute on function public.get_public_settings() to anon, authenticated, service_role;
grant execute on function public.get_policy(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Audit log
-- Actor = the signed-in user, or a label set by server code through
--   select set_config('app.actor', 'system:expire_holds', true);
-- ---------------------------------------------------------------------------
create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after  jsonb;
  v_id     text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_before := to_jsonb(old) - 'access_token_hash';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_after := to_jsonb(new) - 'access_token_hash';
  end if;

  -- skip no-op updates (only updated_at changed)
  if tg_op = 'UPDATE' and (v_before - 'updated_at') = (v_after - 'updated_at') then
    return new;
  end if;

  v_id := coalesce(v_after ->> 'id', v_before ->> 'id',
                   v_after ->> 'user_id', v_before ->> 'user_id');

  insert into public.audit_log (actor_id, actor_label, action, table_name, record_id, before, after)
  values (
    auth.uid(),
    nullif(current_setting('app.actor', true), ''),
    tg_op,
    tg_table_name,
    v_id,
    v_before,
    v_after
  );

  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'bookings','payments','guest_registrations','enquiries','settings','staff',
    'locations','experiences','packages','addons','session_templates',
    'session_capacity','blocked_slots','events'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()',
      t || '_audit', t
    );
  end loop;
end;
$$;

-- >>> 20261216000300_storage.sql
-- =============================================================================
-- ART I DO · 0003 · Storage buckets
--   media    : public marketing photos and video (D7). Staff upload.
--   receipts : private payment evidence. Uploaded by server code (service role);
--              only staff can read, through short-lived signed URLs.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media', 'media', true, 52428800,  -- 50 MB (short videos)
   array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm']),
  ('receipts', 'receipts', false, 5242880,  -- 5 MB
   array['image/jpeg','image/png','application/pdf'])
on conflict (id) do nothing;

create policy "public reads media" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'media');

create policy "staff uploads media" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and public.is_staff());

create policy "staff updates media" on storage.objects
  for update to authenticated
  using (bucket_id = 'media' and public.is_staff());

create policy "staff deletes media" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and public.is_staff());

create policy "staff reads receipts" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and public.is_staff());

-- >>> 20261216000400_booking_engine.sql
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

-- >>> 20261216000500_cron.sql
-- pglite:skip (pg_cron is not available in the embedded test database)
-- =============================================================================
-- ART I DO · 0005 · Scheduled jobs
-- =============================================================================
create extension if not exists pg_cron;

-- Release unpaid holds every minute.
select cron.schedule('expire-holds', '* * * * *', $$select public.expire_holds()$$);

-- Tidy old rate-limit windows hourly.
select cron.schedule('purge-rate-limits', '17 * * * *',
  $$delete from public.rate_limits where window_start < now() - interval '1 day'$$);

-- Privacy: remove allergy and dietary details 90 days after the session (daily, 03:30 Lagos).
select cron.schedule('anonymise-allergies', '30 2 * * *', $$
  update public.guest_registrations g
     set allergies = '{}', dietary = '{}', allergy_notes = null
    from public.bookings b
   where b.id = g.booking_id and b.ends_at < now() - interval '90 days'
     and (cardinality(g.allergies) > 0 or cardinality(g.dietary) > 0 or g.allergy_notes is not null);
  update public.bookings
     set group_allergies = '{}', group_dietary = '{}', allergy_notes = null
   where ends_at < now() - interval '90 days'
     and (cardinality(group_allergies) > 0 or cardinality(group_dietary) > 0 or allergy_notes is not null);
$$);

-- >>> 20261217000600_notifications.sql
-- =============================================================================
-- ART I DO · 0006 · Notification outbox: claiming, retries, reminders
-- The database writes every message to public.notifications. The Next.js
-- dispatcher claims queued rows, sends them, and records the outcome.
-- =============================================================================

alter table public.notifications
  add column next_attempt_at timestamptz not null default now(),
  add column claimed_at      timestamptz;

create index notifications_due_idx on public.notifications (status, channel, next_attempt_at)
  where status = 'queued';

-- Claims up to p_limit due rows for the given channels. Rows stay 'queued'
-- while claimed; a claim older than 5 minutes (crashed run) can be re-claimed.
-- SKIP LOCKED means two dispatchers running at once never get the same row.
create or replace function public.claim_notifications(p_limit integer, p_channels public.notification_channel[])
returns setof public.notifications
language plpgsql volatile security definer set search_path = '' as $$
begin
  return query
  update public.notifications n
     set claimed_at = now(), attempts = n.attempts + 1
   where n.id in (
     select id from public.notifications
      where status = 'queued'
        and channel = any (p_channels)
        and next_attempt_at <= now()
        and (claimed_at is null or claimed_at < now() - interval '5 minutes')
      order by created_at
      limit greatest(1, least(p_limit, 100))
      for update skip locked
   )
  returning n.*;
end;
$$;

-- Records the result of one send attempt. Failed attempts are retried with
-- backoff (1, 5, 15, 60 minutes) up to 5 attempts, unless p_retry is false.
create or replace function public.finish_notification(
  p_id uuid, p_ok boolean, p_provider_id text default null, p_error text default null,
  p_retry boolean default true, p_skip boolean default false
)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare n public.notifications;
begin
  select * into n from public.notifications where id = p_id for update;
  if n.id is null then return; end if;
  if p_skip then
    update public.notifications set status = 'skipped', error = p_error, claimed_at = null where id = p_id;
  elsif p_ok then
    update public.notifications
       set status = 'sent', provider_id = p_provider_id, sent_at = now(), error = null, claimed_at = null
     where id = p_id;
  elsif p_retry and n.attempts < 5 then
    update public.notifications
       set error = left(p_error, 500), claimed_at = null,
           next_attempt_at = now() + (case n.attempts when 1 then 1 when 2 then 5 when 3 then 15 else 60 end) * interval '1 minute'
     where id = p_id;
  else
    update public.notifications set status = 'failed', error = left(p_error, 500), claimed_at = null where id = p_id;
  end if;
end;
$$;

-- Staff: put a failed or skipped message back in the queue.
create or replace function public.retry_notification(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.require_staff();
  update public.notifications
     set status = 'queued', attempts = 0, error = null, claimed_at = null, next_attempt_at = now()
   where id = p_id and status in ('failed', 'skipped');
  if not found then
    perform public.raise_app('INVALID_STATE', 'Only failed or skipped messages can be retried.');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reminders. Safe to run as often as you like: dedupe keys include the
-- session start, so each reminder is queued once per booking time (a
-- rescheduled booking gets fresh reminders).
-- ---------------------------------------------------------------------------
create or replace function public.queue_reminders()
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.settings;
  v_before int;
  v_after int;
begin
  select * into s from public.settings where id = 1;
  select count(*) into v_before from public.notifications;

  -- Organiser: "see you tomorrow", 12–26 hours before the start.
  insert into public.notifications (channel, recipient, template, booking_id, dedupe_key)
  select 'email', b.organiser_email::text, 'reminder_24h', b.id,
         format('reminder_24h:%s:%s', b.id, extract(epoch from b.starts_at)::bigint)
    from public.bookings b
   where b.status in ('confirmed', 'rescheduled')
     and b.starts_at > now() + interval '12 hours'
     and b.starts_at <= now() + interval '26 hours'
  on conflict (dedupe_key) do nothing;

  -- Registered guests (not the organiser, who has their own reminder).
  insert into public.notifications (channel, recipient, template, booking_id, payload, dedupe_key)
  select 'email', g.email::text, 'guest_reminder_24h', b.id, jsonb_build_object('full_name', g.full_name),
         format('guest_reminder_24h:%s:%s:%s', b.id, lower(g.email::text), extract(epoch from b.starts_at)::bigint)
    from public.bookings b
    join public.guest_registrations g on g.booking_id = b.id and not g.is_organiser
   where b.status in ('confirmed', 'rescheduled')
     and b.starts_at > now() + interval '12 hours'
     and b.starts_at <= now() + interval '26 hours'
  on conflict (dedupe_key) do nothing;

  -- Organiser: "N guests still to register", in the 24 hours before the
  -- registration deadline, and not within 6 hours of confirmation.
  insert into public.notifications (channel, recipient, template, booking_id, dedupe_key)
  select 'email', b.organiser_email::text, 'registration_nudge', b.id,
         format('registration_nudge:%s:%s', b.id, extract(epoch from b.starts_at)::bigint)
    from public.bookings b
   where b.status in ('confirmed', 'rescheduled')
     and now() <  b.starts_at - make_interval(hours => s.registration_deadline_hours)
     and now() >= b.starts_at - make_interval(hours => s.registration_deadline_hours + 24)
     and b.confirmed_at < now() - interval '6 hours'
     and (select count(*) from public.guest_registrations g where g.booking_id = b.id) < b.guests
  on conflict (dedupe_key) do nothing;

  select count(*) into v_after from public.notifications;
  return v_after - v_before;
end;
$$;

revoke execute on function public.claim_notifications(integer, public.notification_channel[]) from public, anon, authenticated;
revoke execute on function public.finish_notification(uuid, boolean, text, text, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.queue_reminders() from public, anon, authenticated;
revoke execute on function public.retry_notification(uuid) from public, anon;
grant execute on function public.retry_notification(uuid) to authenticated;
grant execute on function
  public.claim_notifications(integer, public.notification_channel[]),
  public.finish_notification(uuid, boolean, text, text, boolean, boolean),
  public.queue_reminders(),
  public.retry_notification(uuid)
to service_role;

-- >>> 20261217000700_cron_reminders.sql
-- pglite:skip (pg_cron is not available in the embedded test database)
-- =============================================================================
-- ART I DO · 0007 · Queue reminders every hour (sending is done by the app's
-- /api/cron/notifications route, which also queues reminders itself).
-- =============================================================================
select cron.schedule('queue-reminders', '5 * * * *', $$select public.queue_reminders()$$);

-- >>> 20261217000800_payment_safeguards.sql
-- ART I DO · 0008 · Manual payment safeguards
--
-- 1. Approving records the amount staff actually see in the bank. A mismatch
--    can't be approved except by the owner, with a note.
-- 2. Receipts are fingerprinted (SHA-256) and transfer references normalised,
--    so a receipt or reference reused on another booking is flagged.
-- 3. The owner gets a daily reconciliation: money in (approvals) and money
--    out (refunds), with who did what.
-- 4. Refunds owed are tracked when a paid booking is cancelled or a late
--    payment finds the session full.
-- 5. Any change to the bank details alerts every owner and the team inbox.
-- 6. Payments waiting too long are flagged and the team is nudged once.
-- 7. Staff can correct or remove a guest registration (with a reason).

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
create type public.refund_status as enum ('owed', 'refunded', 'not_refunded');

alter table public.payments
  add column receipt_sha256 text check (receipt_sha256 is null or receipt_sha256 ~ '^[0-9a-f]{64}$'),
  add column amount_override_note text,
  -- "GTB 0012 345" and "gtb0012345" are the same reference.
  add column transfer_reference_key text generated always as (
    nullif(upper(regexp_replace(coalesce(transfer_reference, ''), '[^A-Za-z0-9]', '', 'g')), '')
  ) stored;
create index payments_transfer_key_idx on public.payments (transfer_reference_key) where transfer_reference_key is not null;
create index payments_receipt_sha_idx on public.payments (receipt_sha256) where receipt_sha256 is not null;
create index payments_reviewed_at_idx on public.payments (reviewed_at) where decision = 'approved';

alter table public.bookings
  add column refund_status public.refund_status,
  add column refund_due    integer check (refund_due is null or refund_due >= 0),
  add column refund_amount integer check (refund_amount is null or refund_amount >= 0),
  add column refunded_at   timestamptz,
  add column refund_note   text,
  add column refund_by     uuid references auth.users (id) on delete set null;
create index bookings_refund_owed_idx on public.bookings (refund_status) where refund_status = 'owed';
create index bookings_refunded_at_idx on public.bookings (refunded_at) where refunded_at is not null;

alter table public.settings
  add column bank_changed_at timestamptz,
  add column bank_changed_by text;

-- ₦12,345 for messages raised from SQL.
create or replace function public.naira(p integer)
returns text language sql immutable set search_path = '' as $$
  select '₦' || to_char(coalesce(p, 0), 'FM999,999,999,990');
$$;

-- ---------------------------------------------------------------------------
-- Payment proof: now fingerprints the receipt. A late payment with no room
-- is recorded as a refund owed (the customer has sent money).
-- ---------------------------------------------------------------------------
drop function public.submit_payment_proof(uuid, text, text);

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

-- ---------------------------------------------------------------------------
-- Approve: staff enter the amount seen in the bank account.
-- ---------------------------------------------------------------------------
drop function public.approve_payment(uuid, text);

create or replace function public.approve_payment(
  p_booking uuid,
  p_amount integer,
  p_notes text default null,
  p_override boolean default false
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  v_code text;
  v_payment uuid;
  v_note text := nullif(trim(p_notes), '');
  v_mismatch boolean;
begin
  perform public.require_staff();
  if p_amount is null or p_amount <= 0 then
    perform public.raise_app('AMOUNT_REQUIRED', 'Enter the amount you can see in the bank account.');
  end if;
  select * into b from public.bookings where id = p_booking for update;
  if b.status is distinct from 'awaiting_verification' then
    perform public.raise_app('INVALID_STATE', 'Only bookings awaiting verification can be approved.');
  end if;
  select id into v_payment from public.payments
   where booking_id = b.id and decision = 'pending' order by submitted_at desc limit 1;
  if v_payment is null then
    perform public.raise_app('NO_PAYMENT', 'There is no receipt waiting on this booking.');
  end if;

  v_mismatch := p_amount <> b.total;
  if v_mismatch and not coalesce(p_override, false) then
    perform public.raise_app('AMOUNT_MISMATCH', format(
      'You entered %s but the booking total is %s. Reject it and tell the customer what''s missing, or ask the owner to approve it with a note.',
      public.naira(p_amount), public.naira(b.total)));
  end if;
  if v_mismatch then
    if not public.is_owner() then
      perform public.raise_app('FORBIDDEN', 'Only the owner can approve a payment that doesn''t match the total.');
    end if;
    if v_note is null then
      perform public.raise_app('NOTE_REQUIRED', 'Add a note explaining why a different amount is accepted.');
    end if;
  end if;

  loop
    v_code := 'ART-' || public.random_code(6);
    exit when not exists (select 1 from public.bookings where group_code = v_code);
  end loop;

  update public.payments
     set decision = 'approved', reviewed_by = auth.uid(), reviewed_at = now(),
         amount_received = p_amount,
         amount_override_note = case when v_mismatch then v_note end,
         internal_notes = coalesce(v_note, internal_notes)
   where id = v_payment;

  update public.bookings
     set status = 'confirmed', group_code = v_code, confirmed_at = now()
   where id = b.id;

  perform public.log_booking_event(b.id, 'payment_approved', 'awaiting_verification', 'confirmed',
    jsonb_build_object('amount_received', p_amount) ||
    case when v_mismatch then jsonb_build_object('reason', 'Owner accepted ' || public.naira(p_amount) || ': ' || v_note) else '{}'::jsonb end);
  perform public.notify_organiser('booking_confirmed', b.id);
  return jsonb_build_object('status', 'confirmed', 'group_code', v_code);
end;
$$;

-- ---------------------------------------------------------------------------
-- Cancel: a paid (or possibly paid) booking now records a refund owed.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_booking(p_booking uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  g record;
  v_paid int;
  v_claimed int;
begin
  perform public.require_staff();
  select * into b from public.bookings where id = p_booking for update;
  if b.status not in ('pending_payment', 'awaiting_verification', 'confirmed', 'rescheduled') then
    perform public.raise_app('INVALID_STATE', 'This booking can''t be cancelled.');
  end if;

  select coalesce(sum(amount_received), 0) into v_paid
    from public.payments where booking_id = b.id and decision = 'approved';
  select amount_claimed into v_claimed
    from public.payments where booking_id = b.id and decision = 'pending' order by submitted_at desc limit 1;

  update public.bookings
     set status = 'cancelled', cancelled_at = now(), cancel_reason = nullif(trim(p_reason), ''),
         refund_status = case when v_paid > 0 or b.status = 'awaiting_verification' then 'owed'::public.refund_status end,
         refund_due = case when v_paid > 0 then v_paid when b.status = 'awaiting_verification' then v_claimed end,
         refund_note = case when v_paid = 0 and b.status = 'awaiting_verification'
                            then 'The receipt was never verified. Check the bank account before refunding.' end
   where id = b.id;
  perform public.log_booking_event(b.id, 'cancelled', b.status, 'cancelled', jsonb_build_object('reason', p_reason));
  perform public.notify_organiser('booking_cancelled', b.id, jsonb_build_object('reason', p_reason));
  for g in select email from public.guest_registrations where booking_id = b.id and not is_organiser loop
    perform public.queue_notification('guest_booking_cancelled', g.email::text, b.id);
  end loop;
  return jsonb_build_object('status', 'cancelled', 'refund_due', case when v_paid > 0 then v_paid else v_claimed end);
end;
$$;

-- Owner records what happened to a refund owed.
create or replace function public.record_refund(p_booking uuid, p_outcome text, p_amount integer default null, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings;
  v_note text := nullif(trim(p_note), '');
begin
  perform public.require_owner();
  select * into b from public.bookings where id = p_booking for update;
  if b.refund_status is distinct from 'owed' then
    perform public.raise_app('INVALID_STATE', 'This booking has no refund waiting.');
  end if;
  if p_outcome = 'refunded' then
    if p_amount is null or p_amount <= 0 then
      perform public.raise_app('AMOUNT_REQUIRED', 'Enter the amount refunded.');
    end if;
    if b.refund_due is not null and p_amount > b.refund_due then
      perform public.raise_app('AMOUNT_TOO_HIGH', format('The most that can be refunded is %s.', public.naira(b.refund_due)));
    end if;
  elsif p_outcome = 'not_refunded' then
    if v_note is null then
      perform public.raise_app('NOTE_REQUIRED', 'Add a note saying why no refund is due (for example, the cancellation policy).');
    end if;
  else
    perform public.raise_app('INVALID_OUTCOME', 'Choose refunded or not refunded.');
  end if;

  update public.bookings
     set refund_status = p_outcome::public.refund_status,
         refund_amount = case when p_outcome = 'refunded' then p_amount end,
         refunded_at = now(), refund_by = auth.uid(),
         refund_note = coalesce(v_note, refund_note)
   where id = b.id;
  perform public.log_booking_event(b.id, case when p_outcome = 'refunded' then 'refund_paid' else 'refund_declined' end,
    b.status, b.status,
    jsonb_build_object('reason', case when p_outcome = 'refunded'
      then public.naira(p_amount) || coalesce(' · ' || v_note, '') else v_note end));
  return jsonb_build_object('refund_status', p_outcome);
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner reconciliation: everything approved and refunded on one Lagos day.
-- ---------------------------------------------------------------------------
create or replace function public.admin_reconciliation(p_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.require_owner();
  select jsonb_build_object(
    'date', p_date,
    'money_in', coalesce((select jsonb_agg(x order by x ->> 'at') from (
      select jsonb_build_object(
        'at', p.reviewed_at,
        'kind', case when p.booking_id is not null then 'booking' else 'private_event' end,
        'booking_id', p.booking_id, 'enquiry_id', p.enquiry_id,
        'label', coalesce(b.reference, e.name),
        'customer', coalesce(b.organiser_name, e.company, e.name),
        'expected', b.total,
        'amount', p.amount_received,
        'transfer_reference', p.transfer_reference,
        'override_note', p.amount_override_note,
        'approved_by', coalesce(st.full_name, 'Unknown')
      ) as x
      from public.payments p
      left join public.bookings b on b.id = p.booking_id
      left join public.enquiries e on e.id = p.enquiry_id
      left join public.staff st on st.user_id = p.reviewed_by
      where p.decision = 'approved' and (p.reviewed_at at time zone 'Africa/Lagos')::date = p_date
    ) s), '[]'::jsonb),
    'money_out', coalesce((select jsonb_agg(x order by x ->> 'at') from (
      select jsonb_build_object(
        'at', b.refunded_at, 'booking_id', b.id, 'label', b.reference, 'customer', b.organiser_name,
        'amount', b.refund_amount, 'note', b.refund_note, 'by', coalesce(st.full_name, 'Unknown')
      ) as x
      from public.bookings b left join public.staff st on st.user_id = b.refund_by
      where b.refund_status = 'refunded' and (b.refunded_at at time zone 'Africa/Lagos')::date = p_date
    ) s), '[]'::jsonb),
    'refunds_owed', coalesce((select jsonb_agg(x order by x ->> 'since') from (
      select jsonb_build_object(
        'booking_id', b.id, 'label', b.reference, 'customer', b.organiser_name,
        'amount', b.refund_due, 'note', b.refund_note, 'since', coalesce(b.cancelled_at, b.updated_at)
      ) as x
      from public.bookings b where b.refund_status = 'owed'
    ) s), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bank details: stamp every change and alert the owners and both team inboxes
-- (old and new, in case the inbox is changed at the same time).
-- ---------------------------------------------------------------------------
create or replace function public.settings_bank_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_who text;
  v_payload jsonb;
begin
  if (new.bank_account_name, new.bank_name, new.bank_account_number)
     is not distinct from (old.bank_account_name, old.bank_name, old.bank_account_number) then
    return new;
  end if;
  v_who := coalesce((select full_name from public.staff where user_id = auth.uid()),
                    nullif(current_setting('app.actor', true), ''), 'System');
  new.bank_changed_at := now();
  new.bank_changed_by := v_who;
  v_payload := jsonb_build_object(
    'changed_by', v_who,
    'changed_at', now(),
    'old_bank', old.bank_name, 'old_account_name', old.bank_account_name, 'old_last4', right(old.bank_account_number, 4),
    'new_bank', new.bank_name, 'new_account_name', new.bank_account_name, 'new_last4', right(new.bank_account_number, 4));
  insert into public.notifications (channel, recipient, template, payload)
  select 'email', r, 'team_bank_details_changed', v_payload
    from (
      select u.email::text as r from public.staff s join auth.users u on u.id = s.user_id
       where s.role = 'owner' and s.active and u.email is not null
      union select old.enquiries_email
      union select new.enquiries_email
    ) t
   where r is not null;
  return new;
end;
$$;

create trigger settings_bank_guard before update on public.settings
  for each row execute function public.settings_bank_guard();

-- Shown as a banner to all staff for 48 hours after a change.
create or replace function public.bank_change_notice()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.settings;
begin
  if not public.is_staff() then return null; end if;
  select * into s from public.settings where id = 1;
  if s.bank_changed_at is null or s.bank_changed_at < now() - interval '48 hours' then return null; end if;
  return jsonb_build_object('changed_at', s.bank_changed_at, 'changed_by', s.bank_changed_by);
end;
$$;

-- ---------------------------------------------------------------------------
-- Overdue verification: waiting 12+ hours, or the session starts within 24.
-- ---------------------------------------------------------------------------
create or replace function public.verification_overdue(b public.bookings)
returns boolean language sql stable set search_path = '' as $$
  select b.status = 'awaiting_verification' and (
    b.starts_at < now() + interval '24 hours'
    or coalesce((select max(p.submitted_at) from public.payments p
                  where p.booking_id = b.id and p.decision = 'pending'), now()) < now() - interval '12 hours');
$$;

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
    'verification_overdue', (select count(*) from public.bookings b
                             where b.status = 'awaiting_verification' and public.verification_overdue(b)),
    'pending_payment', (select count(*) from public.bookings where status = 'pending_payment' and hold_expires_at > now()),
    'new_enquiries', (select count(*) from public.enquiries where status = 'new'),
    'refunds_owed', case when public.is_owner() then (select count(*) from public.bookings where refund_status = 'owed') end,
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

-- Payment checks for the queue: reused references/receipts and overdue flags.
create or replace function public.payment_checks(p_bookings uuid[])
returns table (booking_id uuid, overdue boolean, waiting_hours integer, same_reference text[], same_receipt text[])
language sql stable security definer set search_path = '' as $$
  select b.id,
         public.verification_overdue(b),
         floor(extract(epoch from now() - p.submitted_at) / 3600)::int,
         array(select distinct ob.reference from public.payments op join public.bookings ob on ob.id = op.booking_id
                where length(p.transfer_reference_key) >= 6 and op.transfer_reference_key = p.transfer_reference_key
                  and op.booking_id <> b.id order by ob.reference),
         array(select distinct ob.reference from public.payments op join public.bookings ob on ob.id = op.booking_id
                where p.receipt_sha256 is not null and op.receipt_sha256 = p.receipt_sha256
                  and op.booking_id <> b.id order by ob.reference)
    from public.bookings b
    join lateral (select * from public.payments x where x.booking_id = b.id
                   order by (x.decision = 'pending') desc, x.submitted_at desc limit 1) p on true
   where public.is_staff() and b.id = any(p_bookings);
$$;

-- Reminders, plus a one-time nudge to the team for overdue verifications.
create or replace function public.queue_reminders()
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.settings;
  v_before int;
  v_after int;
begin
  select * into s from public.settings where id = 1;
  select count(*) into v_before from public.notifications;

  -- Organiser: "see you tomorrow", 12–26 hours before the start.
  insert into public.notifications (channel, recipient, template, booking_id, dedupe_key)
  select 'email', b.organiser_email::text, 'reminder_24h', b.id,
         format('reminder_24h:%s:%s', b.id, extract(epoch from b.starts_at)::bigint)
    from public.bookings b
   where b.status in ('confirmed', 'rescheduled')
     and b.starts_at > now() + interval '12 hours'
     and b.starts_at <= now() + interval '26 hours'
  on conflict (dedupe_key) do nothing;

  -- Registered guests (not the organiser, who has their own reminder).
  insert into public.notifications (channel, recipient, template, booking_id, payload, dedupe_key)
  select 'email', g.email::text, 'guest_reminder_24h', b.id, jsonb_build_object('full_name', g.full_name),
         format('guest_reminder_24h:%s:%s:%s', b.id, lower(g.email::text), extract(epoch from b.starts_at)::bigint)
    from public.bookings b
    join public.guest_registrations g on g.booking_id = b.id and not g.is_organiser
   where b.status in ('confirmed', 'rescheduled')
     and b.starts_at > now() + interval '12 hours'
     and b.starts_at <= now() + interval '26 hours'
  on conflict (dedupe_key) do nothing;

  -- Organiser: "N guests still to register", in the 24 hours before the
  -- registration deadline, and not within 6 hours of confirmation.
  insert into public.notifications (channel, recipient, template, booking_id, dedupe_key)
  select 'email', b.organiser_email::text, 'registration_nudge', b.id,
         format('registration_nudge:%s:%s', b.id, extract(epoch from b.starts_at)::bigint)
    from public.bookings b
   where b.status in ('confirmed', 'rescheduled')
     and now() <  b.starts_at - make_interval(hours => s.registration_deadline_hours)
     and now() >= b.starts_at - make_interval(hours => s.registration_deadline_hours + 24)
     and b.confirmed_at < now() - interval '6 hours'
     and (select count(*) from public.guest_registrations g where g.booking_id = b.id) < b.guests
  on conflict (dedupe_key) do nothing;

  -- Team: a receipt has waited too long (once per receipt).
  insert into public.notifications (channel, recipient, template, booking_id, dedupe_key)
  select 'email', s.enquiries_email, 'team_payment_overdue', b.id,
         format('team_payment_overdue:%s:%s', b.id,
                (select extract(epoch from max(p.submitted_at))::bigint from public.payments p where p.booking_id = b.id))
    from public.bookings b
   where b.status = 'awaiting_verification' and public.verification_overdue(b)
  on conflict (dedupe_key) do nothing;

  select count(*) into v_after from public.notifications;
  return v_after - v_before;
end;
$$;

-- ---------------------------------------------------------------------------
-- Guest registrations: staff corrections
-- ---------------------------------------------------------------------------
create or replace function public.staff_update_guest(p_guest uuid, p jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  g public.guest_registrations;
  b public.bookings;
  v_name text := nullif(trim(p ->> 'full_name'), '');
  v_email text := lower(nullif(trim(p ->> 'email'), ''));
  v_age public.age_range;
  v_allergies text[] := coalesce(array(select jsonb_array_elements_text(p -> 'allergies')), '{}');
  v_dietary text[] := coalesce(array(select jsonb_array_elements_text(p -> 'dietary')), '{}');
begin
  perform public.require_staff();
  select * into g from public.guest_registrations where id = p_guest for update;
  if g.id is null then
    perform public.raise_app('NOT_FOUND', 'That registration no longer exists.');
  end if;
  select * into b from public.bookings where id = g.booking_id;
  if v_name is null or length(v_name) > 120 then
    perform public.raise_app('INVALID_NAME', 'Enter the guest''s name.');
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform public.raise_app('INVALID_EMAIL', 'Enter a valid email address.');
  end if;
  begin
    v_age := (p ->> 'age_range')::public.age_range;
  exception when others then
    v_age := null;
  end;
  if v_age is null then
    perform public.raise_app('AGE_REQUIRED', 'Choose an age range.');
  end if;
  if not public.valid_allergies(v_allergies) or not public.valid_dietary(v_dietary) then
    perform public.raise_app('INVALID_ALLERGIES', 'Choose allergies and dietary needs from the list.');
  end if;
  if exists (select 1 from public.guest_registrations
              where booking_id = g.booking_id and email = v_email::extensions.citext and id <> g.id) then
    perform public.raise_app('ALREADY_REGISTERED', 'Another guest on this booking already uses that email.');
  end if;

  update public.guest_registrations
     set full_name = v_name, email = v_email, age_range = v_age,
         nickname = nullif(trim(p ->> 'nickname'), ''),
         allergies = v_allergies, dietary = v_dietary,
         allergy_notes = nullif(trim(p ->> 'allergy_notes'), ''),
         is_organiser = v_email::extensions.citext = b.organiser_email
   where id = g.id;
  perform public.log_booking_event(b.id, 'guest_updated', b.status, b.status, jsonb_build_object('reason', v_name));
end;
$$;

create or replace function public.staff_remove_guest(p_guest uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  g public.guest_registrations;
  b public.bookings;
begin
  perform public.require_staff();
  if nullif(trim(p_reason), '') is null then
    perform public.raise_app('REASON_REQUIRED', 'Give a reason for removing this guest.');
  end if;
  select * into g from public.guest_registrations where id = p_guest for update;
  if g.id is null then
    perform public.raise_app('NOT_FOUND', 'That registration no longer exists.');
  end if;
  select * into b from public.bookings where id = g.booking_id;
  delete from public.guest_registrations where id = g.id;
  perform public.log_booking_event(b.id, 'guest_removed', b.status, b.status,
    jsonb_build_object('reason', g.full_name || ': ' || trim(p_reason)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants. Supabase grants EXECUTE on new functions to anon and authenticated
-- by default, so every function here is locked down explicitly.
-- ---------------------------------------------------------------------------
revoke execute on function
  public.naira(integer),
  public.submit_payment_proof(uuid, text, text, text),
  public.approve_payment(uuid, integer, text, boolean),
  public.cancel_booking(uuid, text),
  public.record_refund(uuid, text, integer, text),
  public.admin_reconciliation(date),
  public.settings_bank_guard(),
  public.bank_change_notice(),
  public.verification_overdue(public.bookings),
  public.admin_overview(),
  public.payment_checks(uuid[]),
  public.queue_reminders(),
  public.staff_update_guest(uuid, jsonb),
  public.staff_remove_guest(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.approve_payment(uuid, integer, text, boolean),
  public.cancel_booking(uuid, text),
  public.record_refund(uuid, text, integer, text),
  public.admin_reconciliation(date),
  public.bank_change_notice(),
  public.admin_overview(),
  public.payment_checks(uuid[]),
  public.staff_update_guest(uuid, jsonb),
  public.staff_remove_guest(uuid, text)
to authenticated;

grant execute on function
  public.naira(integer),
  public.submit_payment_proof(uuid, text, text, text),
  public.approve_payment(uuid, integer, text, boolean),
  public.cancel_booking(uuid, text),
  public.record_refund(uuid, text, integer, text),
  public.admin_reconciliation(date),
  public.bank_change_notice(),
  public.verification_overdue(public.bookings),
  public.admin_overview(),
  public.payment_checks(uuid[]),
  public.queue_reminders(),
  public.staff_update_guest(uuid, jsonb),
  public.staff_remove_guest(uuid, text)
to service_role;

-- >>> 20261217000900_opening_days.sql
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

-- >>> 20261219001000_contact_messages.sql
-- =============================================================================
-- ART I DO · 0010 · Contact messages
--
-- The "Send us a message" form on /contact. Messages are saved here, the team
-- is emailed, and the sender gets an acknowledgement. Staff work through them
-- in Admin → Inbox and mark each one handled. No public access: the website
-- writes through create_contact_message() with the service role.
--
-- Also fills the studio phone/WhatsApp supplied by Art I Do, where empty.
-- =============================================================================

create table public.contact_messages (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (length(name) between 2 and 120),
  email              extensions.citext not null,
  phone              text check (phone is null or length(phone) <= 30),
  topic              text not null check (topic in ('general', 'booking', 'private_event', 'partnership', 'other')),
  booking_reference  text check (booking_reference is null or length(booking_reference) <= 20),
  message            text not null check (length(message) between 10 and 4000),
  status             text not null default 'new' check (status in ('new', 'handled')),
  handled_by         uuid references auth.users (id) on delete set null,
  handled_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index contact_messages_status_idx on public.contact_messages (status, created_at desc);

create trigger contact_messages_set_updated_at before update on public.contact_messages
  for each row execute function public.set_updated_at();
create trigger contact_messages_audit after insert or update or delete on public.contact_messages
  for each row execute function public.audit_row();

alter table public.contact_messages enable row level security;
create policy "staff read contact_messages" on public.contact_messages
  for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------------
-- Public form (called by the website server with the service role)
-- ---------------------------------------------------------------------------
create or replace function public.create_contact_message(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_name text := nullif(trim(p ->> 'name'), '');
  v_email text := lower(nullif(trim(p ->> 'email'), ''));
  v_phone text := nullif(trim(p ->> 'phone'), '');
  v_topic text := coalesce(nullif(p ->> 'topic', ''), 'general');
  v_ref text := upper(nullif(trim(p ->> 'booking_reference'), ''));
  v_message text := nullif(trim(p ->> 'message'), '');
  v_payload jsonb;
begin
  if v_name is null or length(v_name) not between 2 and 120 then
    perform public.raise_app('INVALID_NAME', 'Please enter your name.');
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    perform public.raise_app('INVALID_EMAIL', 'Please enter a valid email address.');
  end if;
  if v_topic not in ('general', 'booking', 'private_event', 'partnership', 'other') then
    perform public.raise_app('INVALID_TOPIC', 'Please choose what your message is about.');
  end if;
  if v_message is null or length(v_message) < 10 then
    perform public.raise_app('MESSAGE_TOO_SHORT', 'Please write a little more so we can help.');
  end if;
  if length(v_message) > 4000 then
    perform public.raise_app('MESSAGE_TOO_LONG', 'Please keep your message under 4,000 characters.');
  end if;

  perform set_config('app.actor', 'customer:' || v_email, true);
  insert into public.contact_messages (name, email, phone, topic, booking_reference, message)
  values (v_name, v_email, left(v_phone, 30), v_topic, left(v_ref, 20), v_message)
  returning id into v_id;

  v_payload := jsonb_build_object(
    'message_id', v_id, 'name', v_name, 'email', v_email, 'phone', v_phone,
    'topic', v_topic, 'booking_reference', v_ref, 'message', v_message);
  perform public.notify_team('team_contact_message', null, null, v_payload);
  perform public.queue_notification('contact_received', v_email, null, null,
    jsonb_build_object('name', v_name, 'topic', v_topic));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff: mark a message handled (or reopen it)
-- ---------------------------------------------------------------------------
create or replace function public.set_contact_message_status(p_id uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.require_staff();
  if p_status not in ('new', 'handled') then
    perform public.raise_app('INVALID_STATE', 'Choose handled or new.');
  end if;
  update public.contact_messages
     set status = p_status,
         handled_by = case when p_status = 'handled' then auth.uid() end,
         handled_at = case when p_status = 'handled' then now() end
   where id = p_id;
  if not found then
    perform public.raise_app('NOT_FOUND', 'That message no longer exists.');
  end if;
end;
$$;

revoke execute on function
  public.create_contact_message(jsonb),
  public.set_contact_message_status(uuid, text)
from public, anon, authenticated;
grant execute on function public.set_contact_message_status(uuid, text) to authenticated;
grant execute on function
  public.create_contact_message(jsonb),
  public.set_contact_message_status(uuid, text)
to service_role;

-- ---------------------------------------------------------------------------
-- Studio line supplied by Art I Do (calls and WhatsApp). Only fills blanks,
-- so numbers already saved in Admin → Settings are kept.
-- ---------------------------------------------------------------------------
update public.settings
   set phone = coalesce(phone, '+234 911 715 9677'),
       whatsapp = coalesce(whatsapp, '2349117159677')
 where id = 1;

-- >>> 20261219001100_venue_rooms_and_prices.sql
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

-- >>> 20261219001200_fast_bookable_check.sql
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

-- >>> 20261219001300_brochure_copy.sql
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

-- >>> 20261219001400_studio_capacity.sql
-- Figurine Painting at the Art I Do Studio takes 10 guests per session.
-- The Splatter Room keeps its own room of 5.
update public.locations set default_capacity = 10
 where slug = 'art-i-do-studio' and default_capacity is null;

-- >>> 20261220000100_team_email.sql
-- The studio's public email is now team@artidostudio.com: contact page,
-- footer, email reply-to, team alerts and the policy pages.
alter table public.settings alter column enquiries_email set default 'team@artidostudio.com';

update public.settings
   set enquiries_email = 'team@artidostudio.com'
 where id = 1 and enquiries_email = 'enquiries@artidostudio.com';

update public.settings
   set terms_md        = replace(terms_md,        'enquiries@artidostudio.com', 'team@artidostudio.com'),
       cancellation_md = replace(cancellation_md, 'enquiries@artidostudio.com', 'team@artidostudio.com'),
       privacy_md      = replace(privacy_md,      'enquiries@artidostudio.com', 'team@artidostudio.com')
 where id = 1;

update public.faq_items
   set answer_md = replace(answer_md, 'enquiries@artidostudio.com', 'team@artidostudio.com')
 where answer_md like '%enquiries@artidostudio.com%';

-- >>> 20261220000200_venue_rules.sql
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

-- >>> seed.sql
-- =============================================================================
-- ART I DO · Seed data
-- Values the client has not supplied are left NULL (prices, Romeo's House
-- capacity, bank details, add-on prices). The site shows
-- clear placeholders and refuses bookings that depend on missing values.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
insert into public.settings (id, enquiries_email, instagram_url, phone, whatsapp, terms_md, cancellation_md, privacy_md)
values (
  1,
  'team@artidostudio.com',
  'https://www.instagram.com/forartido',
  '+234 911 715 9677',  -- studio line supplied by Art I Do (calls and WhatsApp)
  '2349117159677',
$md$
# Booking Terms

These terms apply to every standard booking with Art I Do. By ticking the box at checkout, you accept them on behalf of everyone in your booking.

## Your session
- Every session lasts **two and a half hours** and starts with the **30-minute Art I Do Universe icebreaker**.
- Please arrive **at least 10 minutes before** your session starts.
- Sessions **end on time at the two-and-a-half-hour mark**, even if guests arrive late.

## Booking types
- **The Duo** is for exactly **two guests**.
- **The Squad** is for exactly **four guests**, in the Splatter Room.
- **The Crew** is for groups of **6 to 12 guests**, for Figurine Painting.
- Groups larger than 12 and private events need an **approved quotation**. They can't be booked at an automatic price.

## Children
- Children are welcome. The organiser must tell us if anyone in the group is under 18.
- Under-18s can book **daytime sessions only**. Evening sessions are **18+**.
- **Sally's** in Ikoyi is **18+ at every session**.

## Holding your places and payment
- When you submit a booking, we hold your places for a short payment period (shown at checkout). Unpaid reservations expire and their places are released.
- Payment is by **bank transfer only**, to the account shown on your payment page. Use your booking reference as the narration.
- Your booking is **confirmed only after we verify your payment** in our bank account. Uploading a receipt does not confirm a booking on its own.

## Changes and refunds
- **Bank transfers are non-refundable.**
- You can **reschedule with at least 48 hours' notice**, because fresh platters are prepared for every session. Contact us to reschedule.

## Allergies and dietary needs
- Every guest, including the organiser, must tell us about allergies and dietary requirements **before attending**, by registering with the group code.
- We prepare food in line with each venue's confirmed menu and can't promise options beyond it.

## Safety
- Guests must follow studio safety instructions at all times, including in the Splatter Room.
- Aprons are provided. Paint can occasionally find clothes and shoes, so dress for fun.

## Contact
Questions about these terms: **team@artidostudio.com**.
$md$,
$md$
# Cancellation Policy

We prepare materials and fresh platters for every guest in every session, so our policy is simple.

## Refunds
- **Bank transfers are non-refundable.** Once a booking is paid, we don't issue refunds, including for guests who don't attend.

## Rescheduling
- You can **reschedule a confirmed booking with at least 48 hours' notice** before your session starts.
- Rescheduling depends on availability at your chosen studio, date and session.
- Requests made less than 48 hours before the session can't be rescheduled.
- To reschedule, contact us with your booking reference at **team@artidostudio.com** or on WhatsApp.

## Unpaid bookings
- Places are held for a short payment period. If payment isn't made in time, the reservation expires and the places are released. Nothing is owed.

## Late arrival
- Sessions end on time at the two-and-a-half-hour mark, even if guests arrive late. Late arrival isn't a cancellation and isn't refunded.

## If we need to cancel
- If Art I Do has to cancel a session, we'll contact you to reschedule at no cost or arrange a full refund of what you paid.

## Private events
- Private events follow the payment terms in your quotation.
$md$,
$md$
# Privacy Policy

Art I Do ("we") respects your privacy and handles personal data in line with the **Nigeria Data Protection Act 2023**. This policy explains what we collect, why, and how long we keep it.

## What we collect
- **Organisers:** full name, email address, WhatsApp number (optional), booking details, group allergies and dietary needs, the ages of any under-18s you tell us about (as free text, never dates of birth).
- **Guests:** full name, optional nickname, email address, age range, allergies and dietary requirements.
- **Payments:** your bank transfer reference and the receipt you upload. We never collect card details.
- **Private event enquiries:** the contact and event details you send us.
- **Website:** basic technical logs needed to run and secure the site.

## Why we collect it
- To take and manage your booking, verify your payment and send confirmations and reminders.
- To prepare the right materials, figurines and food for your group, and to keep guests with allergies safe.
- To reply to private event enquiries and send quotations.
- To meet our legal and accounting obligations.

We don't sell your data or use it for advertising.

## Who we share it with
Only the service providers we need to run the platform: our database and hosting providers, and our email provider. Allergy and dietary information is shared with the venue's kitchen team for your session only.

## How long we keep it
- **Allergy and dietary details** are removed 90 days after your session.
- **Booking and payment records** are kept for 6 years for tax and accounting purposes.
- **Private event enquiries** that don't become bookings are deleted after 12 months.

## Your rights
You can ask to see, correct or delete your personal data, or object to how we use it, by emailing **team@artidostudio.com**. We'll respond within 30 days. You can also complain to the Nigeria Data Protection Commission.

## Children
We collect only an age range for guests under 18, provided by the organiser or the guest, so we can prepare a suitable session.
$md$
);

-- ---------------------------------------------------------------------------
-- Session templates (Lagos time), 2.5 hours each. Daytime sessions open to under-18s.
-- ---------------------------------------------------------------------------
insert into public.session_templates (label, start_time, duration_min, open_to_under_18, sort_order) values
  ('12:00 PM – 2:30 PM', '12:00', 150, true,  1),
  ('3:00 PM – 5:30 PM',  '15:00', 150, true,  2),
  ('6:00 PM – 8:30 PM',  '18:00', 150, false, 3),
  ('9:00 PM – 11:30 PM', '21:00', 150, false, 4);

-- ---------------------------------------------------------------------------
-- Experiences
-- ---------------------------------------------------------------------------
insert into public.experiences (name, slug, short_desc, description, price_per_person, duration_min, inclusions, status, sort_order) values
(
  'Figurine Painting', 'figurine-painting',
  'Pick it. Paint it. Make it yours.',
  'Choose a figurine and turn it into your own personalised masterpiece. Minimalist, maximalist or just experimenting, there are no rules. Your figurine. Your colours. Your imagination.',
  100000,  -- per guest; Sally's has its own price (location_experiences)
  150,
  array[
    'Over 20 figurine designs to choose from',
    'More than 100 colours to explore',
    'The Art I Do Universe icebreaker and a character card',
    'Paints, brushes, materials and aprons provided',
    'Guidance from the Art I Do team throughout',
    'Food platters and drinks',
    'Your finished piece to take home',
    'A two-and-a-half-hour session'
  ],
  'active', 1
),
(
  'The Splatter Room', 'the-splatter-room',
  'Let loose. Get messy. Have fun.',
  'Sometimes creativity needs no rules at all. Suit up, experiment with colour and make art through movement, spontaneity and pure fun. Great for friends, birthdays, group outings and anyone who needs a little creative release. Come ready to make a mess. We''ll take care of the rest. Book it for 2 or 4 guests.',
  60000,
  150,
  array[
    'The Art I Do Universe icebreaker and a character card',
    'Full protective gear',
    'Paints and equipment',
    'Your splatter canvas to take home',
    'Help from the Art I Do team',
    'Food platters and drinks',
    'A two-and-a-half-hour session, for 2 or 4 guests'
  ],
  'active', 2
);

-- ---------------------------------------------------------------------------
-- Locations
-- ---------------------------------------------------------------------------
insert into public.locations (name, slug, tagline, address, area, status, default_capacity, adults_only, sort_order) values
  ('Romeo''s House', 'romeos-house', null,
   '7 Bishop Aboyade Cole St, Victoria Island, Lagos 106104', 'Victoria Island',
   'inactive', null, false,  -- closed (December 2026); kept so past bookings keep their venue
   1),
  ('Sally''s Fine Wines and Spirits', 'sallys-fine-wines-and-spirits', null,
   '15 Glover Rd, Ikoyi, Lagos 106104', 'Ikoyi',
   'active', 10, true, 2),  -- 18+ at every session
  ('Art I Do Studio', 'art-i-do-studio', 'Figurine Painting and the Splatter Room',
   '2 Dele Adedeji Street, Lekki Phase I, Lekki 106104, Lagos', 'Lekki Phase 1',
   'active', 12, false,  -- Figurine Painting; the Splatter Room has its own room of 5
   3);

insert into public.location_experiences (location_id, experience_id, price_per_person, capacity)
select l.id, e.id,
  case when l.slug = 'sallys-fine-wines-and-spirits' then 80000 end,  -- Sally's price per guest
  case when e.slug = 'the-splatter-room' then 5 end                   -- the Splatter Room's own room
from public.locations l
join public.experiences e on
  (l.slug in ('romeos-house', 'sallys-fine-wines-and-spirits', 'art-i-do-studio') and e.slug = 'figurine-painting')
  or (l.slug = 'art-i-do-studio' and e.slug = 'the-splatter-room');

-- ---------------------------------------------------------------------------
-- Booking types
-- ---------------------------------------------------------------------------
-- No group discounts. experience_ids limits a type to some experiences (empty = all).
insert into public.packages (code, name, tagline, min_guests, max_guests, adjustment_percent, inclusions, sort_order, experience_ids) values
  ('duo',   'The Duo',   'For any two people: friends, family or colleagues.', 2, 2, 0,
   array['Everything in the experience, for two'], 1, '{}'),
  ('squad', 'The Squad', 'For four in the Splatter Room.', 4, 4, 0,
   array['Everything in the experience, for four', 'One payment for everyone, then each guest registers'], 2,
   array(select id from public.experiences where slug = 'the-splatter-room')),
  ('crew',  'The Crew',  'For groups of 6 to 12.', 6, 12, 0,
   array['Everything in the experience, for the whole group', 'One payment for everyone, then each guest registers'], 3,
   array(select id from public.experiences where slug = 'figurine-painting'));

-- Sally's has no 9 PM session (weekly closure; editable in admin).
insert into public.location_weekly_closures (location_id, weekday, session_template_id)
select l.id, d, t.id
  from public.locations l, generate_series(1, 7) d, public.session_templates t
 where l.slug = 'sallys-fine-wines-and-spirits' and t.start_time = '21:00';

-- ---------------------------------------------------------------------------
-- Add-ons: names from the brief; prices to be set by the owner (inactive until then)
-- ---------------------------------------------------------------------------
insert into public.addons (name, description, price, charged_per, active, sort_order) values
  ('Celebration table decor with a sparkler', 'Make it a celebration: decorated table and a sparkler moment.', null, 'booking', false, 1),
  ('Gift box for each figurine', 'A gift box so every guest can take their figurine home in style.', null, 'guest', false, 2),
  ('Extra platter', 'One more platter for the table.', null, 'booking', false, 3),
  ('Drinks upgrade', 'Upgrade the drinks for your group.', null, 'guest', false, 4);

-- ---------------------------------------------------------------------------
-- FAQ
-- ---------------------------------------------------------------------------
insert into public.faq_items (category, question, answer_md, sort_order) values
-- About the experience
('experience', 'What is Art I Do?',
 'Art I Do is a creative studio and social experience in Lagos. You come to create, connect, eat, drink and make memories, and you leave with something you made. Come as you are. Leave with a creation and a memory.', 1),
('experience', 'Do I need any artistic experience?',
 'None at all. The Art I Do team is there to help, and nobody is grading you (except maybe Chief Brushwell, if he turns up).', 2),
('experience', 'What''s included?',
 'Every standard booking includes the Art I Do Universe icebreaker and a character card, your creative activity and figurine, paints, brushes and equipment, aprons, help from our team, food platters and drinks, all in a two-and-a-half-hour session.', 3),
('experience', 'Can I take my artwork home?',
 'Yes. Your creation goes home with you.', 4),
('experience', 'How long is a session?',
 'Two and a half hours, starting with the 30-minute Art I Do Universe icebreaker.', 5),
('experience', 'What times are the sessions?',
$faq$Every session is **two and a half hours**. Pick your date and time when you book.

**Art I Do Studio, Lekki Phase 1**
- 12:00 PM – 2:30 PM
- 3:00 PM – 5:30 PM
- 6:00 PM – 8:30 PM (18+)
- 9:00 PM – 11:30 PM (18+)

**Sally's, Ikoyi** (18+ at every session)
- 12:00 PM – 2:30 PM
- 3:00 PM – 5:30 PM
- 6:00 PM – 8:30 PM$faq$, 6),
('experience', 'How does the icebreaker work?',
 'When you arrive, you pick a mystery number. After a short guessing game run by your host, you receive the character card that matches your number: a fictional name, a profession, a personality and one fun mission. You keep your new identity while you create. It''s included in every standard booking at no extra cost, and you never choose a character in advance.', 7),
('experience', 'What is the Splatter Room?',
 'The Splatter Room is open at the Art I Do Studio in Lekki Phase 1. Book it for 2 guests (The Duo) or 4 guests (The Squad). Suit up, grab the paint and let it fly.', 8),
-- Bookings
('bookings', 'Can I book for just two people?',
 'Yes. The Duo is for exactly two guests: friends, family, colleagues, anyone.', 1),
('bookings', 'Can one person pay for the whole group?',
 'Yes. The organiser pays for everyone in one bank transfer. Once the payment is verified, you get a group code to share, and each guest registers with their own age range and allergies.', 2),
('bookings', 'What about groups larger than 12?',
 'Groups larger than 12 at the Art I Do Studio, or 10 at Sally''s, are private events. Send us an enquiry and we''ll prepare a quotation.', 3),
('bookings', 'Can children come?',
 'Yes, at the Art I Do Studio. Tell us at booking if anyone is under 18, with their ages, so we can prepare the right figurines, food and setup. Under-18s can book the daytime sessions (12:00 PM and 3:00 PM); evening sessions are 18+. Sally''s in Ikoyi is 18+ at every session.', 4),
('bookings', 'How do I pay?',
 'By bank transfer only. After you book, you''ll see our account details, the exact amount and your booking reference to use as the narration. Upload your receipt, and we confirm your booking once we''ve verified the payment.', 5),
('bookings', 'Can I change my booking?',
 'You can reschedule with at least 48 hours'' notice, because fresh platters are prepared for every session. Bank transfers are non-refundable.', 6),
-- Food and drinks
('food', 'Is food included?',
 'Yes. Every standard booking includes food platters and drinks. Each venue''s menu is shown on its location page.', 1),
('food', 'What if I have allergies?',
 'Tell us. The organiser can add the group''s allergies when booking, and every guest adds their own when they register with the group code. If it''s after the registration deadline, message us on WhatsApp.', 2),
('food', 'Are there vegetarian options?',
 'Let us know your dietary needs when you book or register. We follow each venue''s confirmed menu and can''t promise options beyond it.', 3),
('food', 'Can we have a special menu for a private event?',
 'Yes, private events can include special menus. Tell us what you need in your enquiry and we''ll include it in your quotation.', 4),
-- Practical information
('practical', 'Where are you?',
 'See our Locations page for every studio address. Each booking shows exactly where you''re going.', 1),
('practical', 'When should I arrive?',
 'At least 10 minutes before your session starts, so you can pick your mystery number.', 2),
('practical', 'What if I''m late?',
 'Sessions end on time at the two-and-a-half-hour mark, even if guests arrive late, so please give yourself time.', 3),
('practical', 'Is there parking?',
 'Parking varies by venue. Message us on WhatsApp and we''ll tell you what to expect.', 4),
('practical', 'What should I wear?',
 'Something you''re happy to have fun in. Aprons are provided, though paint can occasionally find sneakers.', 5);

-- ---------------------------------------------------------------------------
-- Art I Do Universe characters (30) and sets
-- ---------------------------------------------------------------------------
insert into public.characters (name, profession, personality, mission) values
('Madam Glitter Okonkwo', 'Retired opera singer, now a florist', 'Dramatic about everything, especially snacks', 'Hum your answer to the next question anyone asks you'),
('Chief Brushwell Adeyemi', 'Undercover art critic', 'Secretly grading every canvas in the room', 'Give three people a very serious one-word review of their work'),
('Captain Splash Martins', 'Professional puddle inspector', 'Fearless, slightly damp', 'Find the boldest colour in the room and name it like a racehorse'),
('Dr. Vinyl Bassey', 'DJ to the royal family', 'Speaks only in song titles when nervous', 'Start a 10-second dance break once before the session ends'),
('Professor Sparkle Eze', 'Inventor of the self-buttering bread', 'Believes every problem needs a gadget', 'Explain your figurine to someone as if it''s your newest invention'),
('Lady Velvet Danjuma', 'Head of the National Pillow Council', 'Extremely relaxed, deeply fluffy', 'Tell someone their brushwork is "very soft, very cushion"'),
('Agent Zigzag Okafor', 'Secret agent searching for the perfect jollof', 'Suspicious of all rice', 'Lean in and whisper "the jollof is safe" to someone at your table'),
('Uncle Thunder Babatunde', 'Weather forecaster who is always wrong', 'Confident, cheerful, never correct', 'Give your table a dramatic forecast for the next 10 minutes'),
('Aunty Rhythm Nwosu', 'Director of a choir that doesn''t exist yet', 'Conducts every conversation with her hands', 'Conduct the room for five seconds the next time the song changes'),
('Sir Doodle Ogunleye', 'Royal doodler to a very small kingdom', 'Polite to a fault, bows a lot', 'Bow to everyone who compliments your work'),
('Miss Confetti Ibrahim', 'Party planner for goldfish birthdays', 'Celebrates absolutely everything', 'Throw a tiny celebration every time someone at your table finishes a colour'),
('Baron Teacup Eniola', 'Professional tea taster who doesn''t like tea', 'Sophisticated, mildly confused', 'Describe your drink to someone like a very fine wine'),
('Coach Hurricane Obi', 'Motivational coach for houseplants', 'Encourages everything, loudly', 'Give someone a full pep talk about their figurine in under 10 seconds'),
('Duchess Pepper Akande', 'Spice queen of a famous suya spot', 'Everything is "too sweet" or "not enough pepper"', 'Rate three colours on a pepper scale from 1 to 10'),
('Mr. Echo Uchenna', 'Professional echo for hire', 'Agrees with everyone… everyone… everyone', 'Echo the last word of someone''s sentence three times today'),
('Commander Pixel Hassan', 'Video game tester who never wins', 'Very competitive about very small things', 'Challenge someone to a slow-motion race to the paint water'),
('Madame Mirage Coker', 'Fortune teller who only predicts snacks', 'Mysterious, always hungry', 'Predict which snack the person next to you will pick next'),
('Engineer Wobble Ojo', 'Builds bridges for ants', 'Extremely careful, extremely tiny', 'Narrate one brushstroke like a delicate engineering operation'),
('Princess Puddle Ayodele', 'Heir to the throne of the Rain Kingdom', 'Gracious, loves a grand entrance', 'Make a royal entrance the next time you return to your seat'),
('Detective Crumbs Nnamdi', 'Investigator of missing biscuits', 'Asks questions, takes notes, solves nothing', 'Interview someone about where they were when the platter arrived'),
('Granny Turbo Adebayo', 'Retired rally driver, now knits', 'Calm until someone says "go"', 'Say "vroom" quietly every time you pick up a new brush'),
('Mister Moonwalk Effiong', 'Astronaut who only walks backwards', 'Very smooth, slightly lost', 'Moonwalk one step the next time you stand up'),
('Countess Ribbon Abubakar', 'Three-time gift-wrapping champion', 'Can''t resist putting a bow on things', 'Name your finished figurine and introduce it to the table like a guest of honour'),
('Maestro Swirl Okeke', 'Conductor of a colour orchestra', 'Hears music in every colour', 'Tell someone what song their colour choices sound like'),
('Admiral Bubbles Oyelaran', 'Captain of a ship that only sails in bathtubs', 'Brave, proud, quite damp', 'Salute everyone you see using the colour blue'),
('Chef Biscuit Olawale', 'Runs a restaurant that serves dessert first', 'Has strong opinions about anything sweet', 'Describe your figurine as if it''s the star dessert on a menu'),
('Mr. Tinsel Chukwuma', 'Chief elf supervisor', 'Very jolly, slightly stressed', 'Wish three people "Merry Christmas": one whisper, one opera voice, one robot voice'),
('Mrs. Snowflake Adewale', 'Imports snow to Lagos (business is slow)', 'Unshakeably optimistic', 'Convince someone it will snow in Lagos this year'),
('Sergeant Sleigh Bello', 'Head of reindeer traffic control', 'Strict about parking, soft about cookies', 'Direct the brush traffic at your table for 10 seconds'),
('Aunty Carol Agbaje', 'Carol singer for lifts and elevators', 'Can''t stop humming', 'Hum a few notes of a carol whenever someone says "colour"');

insert into public.character_sets (name, description) values
  ('Classic', 'The everyday Art I Do Universe line-up.'),
  ('Corporate-friendly', 'Gentle missions that work for colleagues and team bonding.'),
  ('Christmas', 'Festive characters for December sessions.');

-- Classic: everyone except the Christmas specials
insert into public.character_set_items (set_id, character_id)
select s.id, c.id
from public.character_sets s, public.characters c
where s.name = 'Classic'
  and c.name not in ('Mr. Tinsel Chukwuma', 'Mrs. Snowflake Adewale', 'Sergeant Sleigh Bello', 'Aunty Carol Agbaje');

insert into public.character_set_items (set_id, character_id)
select s.id, c.id
from public.character_sets s, public.characters c
where s.name = 'Corporate-friendly'
  and c.name in (
    'Chief Brushwell Adeyemi', 'Professor Sparkle Eze', 'Agent Zigzag Okafor',
    'Uncle Thunder Babatunde', 'Baron Teacup Eniola', 'Coach Hurricane Obi',
    'Duchess Pepper Akande', 'Commander Pixel Hassan', 'Madame Mirage Coker',
    'Engineer Wobble Ojo', 'Detective Crumbs Nnamdi', 'Countess Ribbon Abubakar',
    'Maestro Swirl Okeke', 'Chef Biscuit Olawale', 'Captain Splash Martins',
    'Sir Doodle Ogunleye'
  );

insert into public.character_set_items (set_id, character_id)
select s.id, c.id
from public.character_sets s, public.characters c
where s.name = 'Christmas'
  and c.name in (
    'Mr. Tinsel Chukwuma', 'Mrs. Snowflake Adewale', 'Sergeant Sleigh Bello',
    'Aunty Carol Agbaje', 'Madam Glitter Okonkwo', 'Dr. Vinyl Bassey',
    'Lady Velvet Danjuma', 'Miss Confetti Ibrahim', 'Baron Teacup Eniola',
    'Princess Puddle Ayodele', 'Countess Ribbon Abubakar', 'Chef Biscuit Olawale'
  );


create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations (version, name) values
  ('20261216000100', 'schema'),
  ('20261216000200', 'security'),
  ('20261216000300', 'storage'),
  ('20261216000400', 'booking_engine'),
  ('20261216000500', 'cron'),
  ('20261217000600', 'notifications'),
  ('20261217000700', 'cron_reminders'),
  ('20261217000800', 'payment_safeguards'),
  ('20261217000900', 'opening_days'),
  ('20261219001000', 'contact_messages'),
  ('20261219001100', 'venue_rooms_and_prices'),
  ('20261219001200', 'fast_bookable_check'),
  ('20261219001300', 'brochure_copy'),
  ('20261219001400', 'studio_capacity'),
  ('20261220000100', 'team_email'),
  ('20261220000200', 'venue_rules')
on conflict (version) do nothing;

commit;
