-- =============================================================================
-- ART I DO · Live update for the EXISTING production project
-- Paste into Supabase Dashboard → SQL Editor and Run, once.
-- The studio email becomes team@artidostudio.com.
-- All or nothing: if anything fails, nothing changes.
-- =============================================================================
begin;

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

insert into supabase_migrations.schema_migrations (version, name)
values ('20261220000100', 'team_email') on conflict (version) do nothing;

commit;
