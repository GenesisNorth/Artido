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
