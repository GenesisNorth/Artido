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
