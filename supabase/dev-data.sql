-- =============================================================================
-- LOCAL DEVELOPMENT ONLY. Never run against production.
-- Fills the gaps the client hasn't supplied yet so the booking flow can be
-- exercised locally. Values are obviously labelled test data.
-- =============================================================================
update public.experiences set price_per_person = 25000 where slug = 'figurine-painting';
update public.packages set adjustment_percent = -10 where code = 'crew';
update public.locations set default_capacity = 10 where slug = 'romeos-house';
update public.addons set price = 15000, active = true where name like 'Celebration%';
update public.addons set price = 3000,  active = true where name like 'Gift box%';
update public.addons set price = 12000, active = true where name like 'Extra platter%';
update public.addons set price = 4000,  active = true where name like 'Drinks upgrade%';
update public.settings set
  bank_account_name = 'TEST ACCOUNT (DEV ONLY)',
  bank_name = 'Test Bank (dev only)',
  bank_account_number = '0000000000';
insert into public.events (title, slug, description, location_id, experience_id, event_date, session_template_id, published)
select 'Christmas gift-making', 'christmas-gift-making-dev',
       'Paint figurines to give as Christmas gifts. Gift boxes on the table. (Dev sample event.)',
       l.id, e.id, public.lagos_today() + 6, t.id, true
from public.locations l, public.experiences e, public.session_templates t
where l.slug = 'sallys-fine-wines-and-spirits' and e.slug = 'figurine-painting' and t.start_time = '15:00'
on conflict do nothing;
