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
