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
