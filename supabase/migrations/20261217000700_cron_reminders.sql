-- pglite:skip (pg_cron is not available in the embedded test database)
-- =============================================================================
-- ART I DO · 0007 · Queue reminders every hour (sending is done by the app's
-- /api/cron/notifications route, which also queues reminders itself).
-- =============================================================================
select cron.schedule('queue-reminders', '5 * * * *', $$select public.queue_reminders()$$);
