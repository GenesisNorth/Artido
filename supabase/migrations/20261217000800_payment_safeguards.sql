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
