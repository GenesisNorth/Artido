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
