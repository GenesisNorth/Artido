# ART I DO: Build Plan (MVP to Phase 3)

> Website and bank-transfer booking platform for Art I Do, Lagos.
> Status: **Week 1 (foundations) in progress**, see §17. Decisions in §1 approved 2026-12-16.

---

## 0. TL;DR

- **Stack:** Next.js 16 (App Router, Cache Components, TypeScript) on Vercel, Supabase (Postgres, Auth, Storage, pg_cron) and Resend for email. Tailwind and shadcn/ui for the interface. No card payments anywhere.
- **Core of the job:** the booking engine. Capacity, holds, expiry, approval and group codes all live in **Postgres functions** that run in one transaction. The website calls those functions and nothing else changes booking state.
- **Phase 1 estimate:** about **6–7 weeks** for one experienced full-stack developer, or about 4–5 weeks with heavy AI assistance, **provided the content and accounts in §2 arrive on time**. Missing photos, bank details and DNS access are the most likely causes of delay, more than the code.
- **Running cost:** about **$45–70 a month** (Supabase Pro $25, Vercel Pro $20, Resend $0–20). WhatsApp API messaging costs are extra, from Phase 2.

---

## 1. Decisions (approved 2026-12-16)

The brief has a few contradictions and gaps. All recommendations below were approved; the **bold** answer is what gets built.

| # | Question | Recommendation |
|---|----------|----------------|
| D1 | Booking reference format: the brief shows both `AID-7Q4K2` and `AIDO-2026-0012`. | **`AIDO-XXXXX`**: 5 random characters with no ambiguous ones (no 0/O/1/I/L). It's short enough for a bank narration and can't be guessed in sequence. |
| D2 | Group code format: the brief shows both `ART-829L` and `AIDO-7K92X`. | **`ART-XXXXXX`** (6 characters). 4 characters is only about 1M combinations, which is too easy to guess even with rate limits. It also looks different from the booking reference, so people won't mix them up. |
| D3 | 15-minute payment hold. Bank transfer, finding the receipt and uploading it often take longer. | **Default 30 minutes**, configurable in admin settings. The grace rule in D4 also applies. |
| D4 | Someone transfers at minute 14 and uploads at minute 16, after the hold has expired. | **Accept late proof for up to 24 hours.** If the slot still has room, re-take the places and move the booking to Awaiting Verification. If the slot is full, mark it *Expired – paid late* and alert the team to reschedule or refund. Capacity is never exceeded. |
| D5 | After a rejected proof, the booking returns to Pending Payment. How long is the new hold? | **A new hold of the standard length**, taken only if capacity is still free. Otherwise the same path as D4. |
| D6 | "Rescheduled" as a status. | **Treat it like Confirmed** for capacity, registration and session sheets. It only records that the booking moved. The old slot is kept in the history. |
| D7 | The brief says photos go in private buckets. | **Marketing photos and videos go in a public bucket** (fast, cacheable). **Receipts stay private** and only admins can open them, through signed URLs. |
| D8 | What can staff do compared with the owner? | **Staff:** bookings, payment approval, session sheets, characters, enquiries. **Owner only:** settings, bank details, prices, add-ons, reports and revenue, staff accounts. |
| D9 | "Limited" availability badge threshold. | **Limited when 4 or fewer places remain, or under 35% of capacity.** |
| D10 | Price adjustment for each booking type. | **Percentage per guest** (for example Crew −10%), rounded to whole Naira. |
| D11 | Are the organiser's places part of the paid guest count? | **Yes.** A Crew of 8 means 8 registrations, including the organiser. |
| D12 | Is WhatsApp sending through the Business API in Phase 1? | **No.** The brief lists it in Phase 2. Phase 1 sends email plus WhatsApp share links (`wa.me`), and admin settings show WhatsApp API as "Not connected". The notification code is built so that WhatsApp is a configuration change later. |

---

## 2. What the client must supply (blocks launch)

| Item | Needed by | Notes |
|------|-----------|-------|
| Logo files (SVG or high-res PNG, white wordmark) | Week 1 | The design system starts here |
| **Real guest photos and video** (hero, experiences, locations, gallery) | Week 2 | The premium look depends on these. Without them, the site will look like a template. A half-day shoot is worth booking. |
| Figurine Painting price per person; Duo and Crew adjustments | Week 2 | |
| Add-on list and prices (decor and sparkler, gift box, platter, drinks upgrade) | Week 2 | Each one is charged per booking or per guest |
| Romeo's House capacity per session | Week 2 | The brief says "to be confirmed" |
| Food and drink menu and dietary information for each venue | Week 3 | |
| Opening hours, photos and parking notes for each venue | Week 3 | |
| Phone, WhatsApp number, social handles | Before launch | Clearly labelled placeholders until then |
| **Business bank details** (account name, bank, number) | Before launch | Never invented; the payment page shows "not configured" until they're entered |
| **DNS access for artidostudio.com** | Week 1 | Needed to verify the Resend sending domain (SPF, DKIM, DMARC) and point the site at Vercel |
| A working `enquiries@artidostudio.com` inbox | Before launch | |
| Sign-off on 24+ character cards | Week 4 | I'll draft them in the brand tone |
| Legal review of Terms, Cancellation and Privacy | Before launch | Drafts provided; check against the Nigeria Data Protection Act 2023 (NDPA) |
| Accounts: Supabase, Vercel, Resend (owned by the client) | Week 1 | The developer is invited, so the client owns everything |

---

## 3. Architecture

```
 Browser (mobile first)
   │
   ▼
 Next.js on Vercel ─── public pages (server-rendered, cached, revalidated when admins edit)
   │                   booking flow (client steps + server actions)
   │                   /admin (authenticated, role-checked)
   │
   │  server actions / route handlers (secrets stay on the server)
   ▼
 Supabase
   ├─ Postgres: tables + RLS + SECURITY DEFINER functions (all booking logic)
   ├─ pg_cron: expire holds every minute
   ├─ Auth: admin email/password only (public sign-up off)
   └─ Storage: media (public), receipts (private)
   │
   ▼
 Resend (email)  ·  WhatsApp Cloud API (Phase 2)  ·  Paystack (Phase 2)
```

**Principles**

1. **The database is the only judge of capacity.** Every state change goes through a Postgres function that takes a lock, checks, writes and writes an audit row, all in one transaction.
2. **Customers have no Supabase session.** Public writes go through Next.js server actions that call the functions with the service key. Bookings are reached with a per-booking access token (in the URL and an httpOnly cookie), or with reference plus email on My Booking.
3. **Admins use Supabase Auth.** RLS checks `is_staff()` and `is_owner()` against a `staff` table.
4. **Outbox for notifications.** Functions insert `notifications` rows with status `queued` in the same transaction. A dispatcher sends them right after the request (`after()` in Next.js) and a cron retries failures. If an email fails, the booking still goes through, and nothing claims a message was sent when it wasn't.
5. **Time:** Lagos is UTC+1 all year (no daylight saving). Store `session_date` (date in Lagos) and `starts_at`/`ends_at` (timestamptz, UTC). Show everything in `Africa/Lagos`.
6. **Money:** whole Naira as `integer`. Prices are copied onto the booking when it's made.

---

## 4. Data model

All tables have `id uuid pk`, `created_at` and `updated_at`. RLS is on for every table.

### 4.1 Catalogue (public can read active rows)

```sql
locations(id, name, slug unique, address, area, map_url, phone, whatsapp,
          hours jsonb, food_info text, parking_info text, photos text[],
          status location_status ('active','coming_soon','inactive'),
          default_capacity int, sort_order int)

experiences(id, name, slug, short_desc, description, price_per_person int,
            duration_min int default 120, inclusions text[], photos text[],
            status ('active','coming_soon','inactive'), sort_order)

location_experiences(location_id, experience_id, pk(location_id, experience_id))

packages(id, code ('duo','crew'), name, tagline, min_guests, max_guests,
         adjustment_percent int,      -- e.g. -10
         inclusions text[], active, sort_order)
-- Duo: min=max=2. Crew: 6..12. Checked by a constraint and in create_booking.

addons(id, name, description, price int, charged_per ('booking','guest'),
       active, sort_order)

session_templates(id, label, start_time time, duration_min int default 120,
                  open_to_under_18 bool, active, sort_order)
-- Seeded: 12:00 (u18 ✔), 15:00 (u18 ✔), 19:00, 21:00

session_capacity(location_id, session_template_id, capacity int,
                 pk(location_id, session_template_id))
-- Falls back to locations.default_capacity when there's no row.

blocked_slots(id, location_id, date, session_template_id null, -- null = whole day
              reason, enquiry_id null, created_by)

events(id, title, slug, description, photos, location_id, experience_id,
       date, session_template_id, price_per_person int null, -- null = experience price
       capacity int null,                                   -- null = session capacity
       published bool)

gallery_items(id, kind ('image','video'), url, poster_url, caption,
              category ('figurine','events','private','groups','celebrations','splatter'),
              location_id null, sort_order, published)

faq_items(id, category ('experience','bookings','food','practical'),
          question, answer_md, sort_order, published)

settings(singleton id = 1, enquiries_email, phone, whatsapp, instagram, tiktok, …,
         bank_account_name, bank_name, bank_account_number,
         hold_minutes int default 15, late_proof_grace_hours int default 24,
         registration_deadline_hours int default 24, booking_window_days int default 60,
         terms_md, cancellation_md, privacy_md)
-- Bank fields can only be read through a view that exposes them for active payment pages.
```

### 4.2 Bookings and payments (no public RLS access; functions only)

```sql
bookings(
  id, reference text unique,                 -- AIDO-XXXXX
  access_token_hash text,                    -- for /book/pay link
  location_id, experience_id, package_id, event_id null,
  session_date date, session_template_id, starts_at timestamptz, ends_at timestamptz,
  guests int,
  has_under_18 bool, under_18_count int, under_18_ages text,
  unit_price int, adjustment_percent int, price_per_guest int,
  subtotal int, addon_total int, discount_total int default 0, total int,
  organiser_name, organiser_email citext, organiser_whatsapp null,
  group_allergies text[], group_dietary text[], allergy_notes text,
  status booking_status,                     -- pending_payment | awaiting_verification |
                                             -- confirmed | rescheduled | cancelled | expired
  hold_expires_at timestamptz null,
  group_code text unique null,
  confirmed_at, cancelled_at, cancel_reason,
  internal_notes text,
  terms_accepted_at timestamptz,
  -- ready for later phases, unused in Phase 1:
  customer_id uuid null, promo_code_id uuid null, voucher_id uuid null, source text
)
index on (location_id, session_date, session_template_id, status)

booking_addons(booking_id, addon_id, name, unit_price, charged_per, quantity, line_total)

payments(id, booking_id null, enquiry_id null,    -- one of the two is set
         provider ('manual','paystack','flutterwave') default 'manual',
         transfer_reference, receipt_path, amount_claimed int null,
         amount_received int null, submitted_at,
         decision ('pending','approved','rejected'), reason, reviewed_by, reviewed_at,
         internal_notes)

guest_registrations(id, booking_id, full_name, nickname, email citext,
                    age_range ('18_plus','13_17','6_12','under_6'),
                    allergies text[], dietary text[], allergy_notes,
                    is_organiser bool, registered_at,
                    unique(booking_id, email))

booking_events(id, booking_id, kind, from_status, to_status, data jsonb, actor, at)
-- the history shown to customers and admins
```

### 4.3 Characters

```sql
characters(id, name, profession, personality, mission, active)
character_sets(id, name, description)
character_set_items(set_id, character_id, pk(set_id, character_id))
session_characters(id, location_id, session_date, session_template_id,
                   number int, character_id,
                   unique(location_id, session_date, session_template_id, number),
                   unique(location_id, session_date, session_template_id, character_id))
```

### 4.4 Private events

```sql
enquiries(id, name, company, email, phone, whatsapp, preferred_location_id,
          event_type, guests int, preferred_date, preferred_time, duration,
          budget_band, activities text[], food_requirements, additional_info,
          status ('new','contacted','quoted','accepted','deposit_paid',
                  'paid_in_full','confirmed','lost'),
          quote_total int, deposit_percent int, quote_expiry date, payment_terms text,
          quote_sent_at, amount_received int default 0,
          confirmed_location_id, confirmed_date, confirmed_session_template_id null,
          notes text)
```

### 4.5 System

```sql
staff(user_id pk references auth.users, full_name, role ('staff','owner'), active)
audit_log(id, actor_id null, actor_label, action, table_name, record_id,
          before jsonb, after jsonb, at)
notifications(id, channel ('email','whatsapp'), recipient, template, payload jsonb,
              booking_id null, enquiry_id null, status ('queued','sent','failed','skipped'),
              provider_id, error, attempts, sent_at)
rate_limits(key text, window_start timestamptz, count int, pk(key, window_start))
```

### 4.6 Ready for later phases (no tables yet)

`customer_id`, `promo_code_id`, `voucher_id` and `discount_total` are already on `bookings`. The price calculation is one function (`quote_price`), so promo codes, vouchers and premium figurines only change that function. Gift vouchers and "buy for someone" become a voucher that pays a booking. Customer accounts link to `organiser_email` later.

---

## 5. Booking engine (Postgres functions)

Everything in this section is `SECURITY DEFINER`, takes a transaction-scoped lock, and writes `booking_events` and `audit_log`.

### 5.1 Places used and availability

```sql
-- Places used in a slot. Pending holds count only while not expired, so capacity
-- stays correct even if the expiry cron runs late.
slot_used(loc, date, tmpl) =
  sum(guests) where status in ('confirmed','rescheduled','awaiting_verification')
            or (status = 'pending_payment' and hold_expires_at > now())

slot_capacity(loc, date, tmpl) =
  coalesce(event.capacity, session_capacity.capacity, locations.default_capacity)

get_availability(location_id, from_date, to_date, guests int, has_under_18 bool)
  → rows (date, template_id, label, starts_at, capacity, remaining,
          state: 'available'|'limited'|'sold_out'|'closed'|'adults_only'|'too_small')
-- closed: blocked_slots, past start, inactive template, date beyond booking window
-- adults_only: has_under_18 and not open_to_under_18
-- too_small: remaining < guests
-- The calendar colours each day by its best session for this group size.

bookable_locations() → active locations with ≥1 open slot in the next 60 days
```

### 5.2 `create_booking(payload jsonb) → (reference, access_token, hold_expires_at)`

1. Validate: location is active and offers the experience; the experience is active; guests fit the package min and max; under-18 rules; date within the window and not in the past; add-ons are active; terms are accepted.
2. `pg_advisory_xact_lock(hashtext(location_id || date || template_id))` serialises everyone booking that slot. Two people submitting at the same moment are handled one after the other.
3. Check that the slot isn't blocked, the session suits under-18s if needed, and `slot_used + guests <= slot_capacity`. If not, raise `SLOT_FULL` with the places remaining.
4. Calculate prices **on the server** (`quote_price`). The total sent by the client is ignored.
5. Insert the booking (status `pending_payment`, `hold_expires_at = now() + hold_minutes`), add-on rows and the history row.
6. Queue notifications: organiser "booking received" and team "new booking".
7. Return the reference and a one-time access token (only its hash is stored).

### 5.3 Payment and state changes

| Function | Who calls it | Effect |
|----------|--------------|--------|
| `submit_payment_proof(ref, token, transfer_ref, receipt_path)` | Customer | Allowed from `pending_payment`, or from `expired` within the grace window if the places can be re-taken under the lock (D4). Status becomes `awaiting_verification` and the hold no longer expires. Queues "under review" for the organiser and "payment to verify" for the team. **Never confirms.** |
| `approve_payment(booking_id, notes)` | Staff | Requires `awaiting_verification`. Issues a unique group code, sets `confirmed`, queues the confirmation email with the code, link and deadline. |
| `reject_payment(booking_id, reason)` | Staff | Status goes back to `pending_payment` with a new hold if capacity allows; otherwise `expired` and a team alert. Queues the "payment rejected" email with the reason. |
| `expire_holds()` | pg_cron, every minute | `pending_payment` past its hold becomes `expired`, and the "reservation released" email is queued. |
| `cancel_booking(id, reason)` | Staff | Status becomes `cancelled` and places are freed. Notifies the organiser and registered guests. |
| `reschedule_booking(id, new_date, new_tmpl)` | Staff | Locks the **new** slot, checks capacity and under-18 rules, moves the booking, sets `rescheduled`. Notifies everyone. Characters dealt for the old slot are flagged. |
| `register_guest(code, …)` | Guest | `SELECT … FOR UPDATE` on the booking; requires confirmed or rescheduled; checks `count < guests` and that the email is unique for the booking; inserts the guest; queues "you're on the list". |
| `deal_characters(loc, date, tmpl, set_id, n)` | Staff | Clears undealt numbers, picks n distinct active characters from the set at random, assigns numbers 1..n. Unique constraints prevent duplicates. |
| `swap_character(session_character_id, character_id)` | Staff | Swaps one card; the unique constraint blocks duplicates. |
| `confirm_private_event(enquiry_id, loc, date, tmpl or null)` | Owner | Creates `blocked_slots`. Warns if bookings already exist in that slot and requires an explicit override. |

**Rate limiting:** `check_rate_limit(key, max, window)` runs in Postgres. It's applied to group code lookups (10 a minute per IP, 30 an hour per IP), My Booking lookups, enquiry submissions and booking creation.

**Receipt upload:** the server action checks the type (JPG, PNG, PDF by magic bytes, not just the extension) and size (≤ 5 MB), uploads to `receipts/{booking_id}/{uuid}` with the service key, then calls `submit_payment_proof`. Admins see receipts through 5-minute signed URLs.

---

## 6. Website structure (routes)

```
/                          Home (11 sections, in the order in the brief)
/experiences               All experiences (cards built from location_experiences)
/experiences/[slug]
/locations                 All active + coming-soon locations
/locations/[slug]
/whats-on                  Published events
/private-events            Page + enquiry form (?location=slug fills in the studio)
/about  /contact  /faq
/gallery                   Filterable gallery
/terms  /cancellation-policy  /privacy

/book                      The booking flow (?location=&experience=&event= preselect)
/book/pay/[ref]            Complete your payment (token required)
/my-booking                Look up by reference + email
/my-booking/[ref]          Status, payment page, or confirmation + guest tracker
/register                  "Got a group code?" (enter code)
/register/[code]           Registration form

/admin/login
/admin                     Overview
/admin/bookings  /admin/bookings/[id]
/admin/payments
/admin/sessions            Session sheets (+ /print/attendance, /print/characters, /print/numbers)
/admin/locations  /admin/experiences  /admin/packages  /admin/addons
/admin/events  /admin/gallery  /admin/faq
/admin/enquiries  /admin/enquiries/[id]
/admin/characters          Library + sets
/admin/reports
/admin/settings            Contact, bank, timings, policies, integrations status, staff

/api/cron/dispatch         Vercel Cron: retry queued notifications, queue 24h reminders
```

**Global layout:** contact strip (tap-to-call, WhatsApp, email, labelled placeholders until real values exist), sticky header with **LET'S DO ART**, "Got a group code? Register here", mobile menu, sticky mobile bottom bar (LET'S DO ART + WhatsApp), and a footer that lists addresses from the `locations` table.

**Caching:** public pages use ISR with tags (`locations`, `experiences`, …). Admin edits call `revalidateTag`, so changes go live in seconds without a rebuild.

---

## 7. Booking flow (UX detail)

State lives in a client store (Zustand) and is mirrored to the URL so the back button and refresh work. Steps that can't apply are skipped automatically.

| Step | Contents | Notes |
|------|----------|-------|
| 1. Studio | Cards: name, area, experiences, "up to N guests" | Only `bookable_locations()`. Coming-soon studios appear greyed out with "Coming soon", not clickable. |
| 2. Experience | Only if the location offers more than one | Skipped for both launch venues |
| 3. Duo or Crew | Two large cards. Crew stepper limited to 6..min(12, largest session capacity). Under-18 question, count and ages. "More than 12? Plan a private event" link. | Live price per guest and total |
| 4. Date and session | Month calendar with states for this group size; four session tiles with live badges; the arrival and apron notice | Refreshes availability on focus and when the step loads. Under-18 groups see evening sessions locked as "18+ session". |
| 5. Details and pay | Name, email, WhatsApp (optional), group allergies and dietary needs, age summary with a Change link, add-ons (live total), bank transfer pre-selected (the only option), itemised summary, terms tick | **Book and pay by transfer**. If `SLOT_FULL` comes back, show a friendly message and return to step 4 with fresh availability. |
| → Payment page | Reference + Copy, bank details + Copy, exact amount and breakdown, countdown, narration instruction, "What happens next?", transfer reference, receipt upload | After upload: "Payment under review: your spots are reserved!" No success message until an admin approves. |
| → Confirmation | "One booking. Everyone gets invited.": group code, link, Share on WhatsApp, Copy, "Register myself and my allergies", deadline, progress bar, Guest 01…N slots | The same view appears on My Booking |

**Summary panel:** a sticky sidebar on desktop and a collapsible bottom bar on mobile, always showing studio, experience, booking type, guests, date and time, and total.

**Validation:** Zod schemas shared by the client and the server. Errors appear inline and clear as the user types. Server errors map to friendly text; nothing fails silently.

**Speed target (the "under 3 minutes on a phone" check):** at most 5 screens, big touch targets, no account, autofill on name and email, no page reloads between steps.

---

## 8. Admin dashboard

Built with shadcn/ui tables (TanStack Table) and server actions. Every action is role-checked on the server, not just hidden in the interface.

- **Overview:** today's sessions per location (guests, registered/paid, allergy flag), awaiting-verification count, new enquiries, confirmed revenue this month, outstanding (pending and awaiting) totals.
- **Bookings:** search by reference or name; filter by date range, location, status; a red **allergy badge** on any row where the organiser or any guest has declared one. The detail page shows organiser, ages, add-ons, guests and allergies, payments and receipts, history, internal notes, and the actions approve, reject, resend confirmation, cancel and reschedule. CSV export of bookings and guest lists.
- **Payments:** two queues (pending, awaiting verification); receipt preview; approve, or reject with a reason; totals.
- **Session sheets:** pick a location, date and session. Shows each booking (type, guests, ages, add-ons, status), registered vs paid, kitchen and host allergy list, and character dealing (suggested N = total confirmed guests, editable; choose a set; **Deal cards**; swap by hand). Print views:
  - Attendance list (A4)
  - Character cards: A4, 8 per page (2×4), dashed cut lines, `@page` print CSS. Number, name, profession, personality, mission.
  - Number cards: A4, 12 per page, large numbers in the brand style.
- **Catalogue:** CRUD for locations (status, capacity per session, closures), experiences, packages, add-ons, events, gallery, FAQ. Image upload to the media bucket, resized on upload.
- **Enquiries:** list with status pipeline; quote form (total, deposit %, expiry, terms); **Email quotation**; record amounts received (writes `payments` rows); confirm (blocks the slot).
- **Characters:** library CRUD and retire; sets; 24+ seeded cards in a Classic set plus a Corporate-friendly set.
- **Reports:** SQL views. Bookings, guests, revenue and add-on revenue by studio, booking type, session time and month; private quotes won and amounts received. CSV export. No charts in Phase 1 beyond simple totals.
- **Settings:** contact details, bank details, timings, session templates (time, under-18 flag), policies (Markdown editor), **integration status** (Resend: Connected / Not connected; WhatsApp: Not connected; Paystack: Not connected), staff invites and roles.

---

## 9. Notifications

- **Email:** Resend with React Email templates in the brand colours. From `bookings@artidostudio.com` (or `hello@`), reply-to `enquiries@artidostudio.com`.
- **Outbox:** functions queue messages. The dispatcher renders and sends them, and records the provider ID or error. Cron retries up to 3 times. Admin settings shows a red **Not connected** if `RESEND_API_KEY` is missing, and those messages are marked `skipped`, never `sent`.
- **WhatsApp:** Phase 1 uses `wa.me` share links (group invite, enquiry details filled in). The `whatsapp` channel exists in the dispatcher but returns `skipped: not connected` until Phase 2.
- **Templates (Phase 1):** booking received (organiser + team) · proof uploaded (organiser + team) · approved/confirmed · rejected · expired · guest registered · cancelled · rescheduled · 24h reminder (organiser + guests) · resent confirmation · enquiry acknowledgement + team · quotation · private event confirmed.
- **Reminders:** an hourly cron queues reminders for confirmed bookings starting in 23–25 hours. A `(booking_id, template)` uniqueness rule stops duplicates.

---

## 10. Security and compliance

- RLS on every table. Public `select` only on active catalogue rows. Bookings, payments, guests and enquiries have **no** anon policies.
- Service key, Resend key and cron secret are server-only environment variables. `NEXT_PUBLIC_*` holds only the Supabase URL and anon key.
- Admin: Supabase Auth email/password, public sign-up disabled, staff created by invite. **TOTP 2FA required for owners** (Supabase supports it).
- Booking tokens: 32-byte random values, only the hash is stored, links are unguessable. My Booking requires reference **and** email.
- Rate limits on every public endpoint that writes or looks something up. Honeypot field plus Cloudflare Turnstile (free) on the enquiry and booking forms.
- Audit log: a generic trigger on bookings, payments, enquiries, settings and staff records actor, before and after. Functions set `app.actor` so service-key actions are still attributed.
- Privacy (NDPA 2023): collect the minimum. Allergies are health data, so use them only for the session. Under-18 ages are stored as ranges and free text, never dates of birth. **Retention:** guest allergy and dietary data anonymised 90 days after the session; bookings and payments kept 6 years for tax records. A monthly cron does the anonymising.

---

## 11. Design system (short)

- **Colour tokens:** `--turquoise #0097B2` (dominant), `--white`, `--cream #FFF6E9` (to confirm), `--red #950808 → #A3141A` (heading shadows, allergy badges, small accents only).
- **Type:** a bold display face for headings with the logo's **hard red offset shadow** (`text-shadow: 3px 3px 0 var(--red)`, no blur). Candidates: *Bricolage Grotesque* (variable, Google Fonts) or *Clash Display* (Fontshare). Body text in *Inter* or *General Sans*. Self-hosted with `next/font`.
- **Shapes:** rounded 24px cards, pill buttons, generous spacing, editorial asymmetric photo layouts.
- **Motion:** one signature moment only, the **mystery-number card flipping to a character card** (CSS 3D, respects `prefers-reduced-motion`). Everything else is subtle.
- **Imagery:** large real photos. The hero is a muted, looping, compressed MP4 (under 3 MB) with a poster image for mobile data.
- **Accessibility:** white on #0097B2 is about 3.5:1, which passes for large text and buttons but **not small body text**. Use white on turquoise only for headings and buttons; body copy sits on cream or white in dark ink, or on a darker turquoise shade (#007A90) for small text on blue.

---

## 12. Project structure

```
artido/
├─ app/
│  ├─ (site)/…               public pages
│  ├─ book/…                 booking flow + pay
│  ├─ my-booking/…  register/…
│  ├─ admin/…                dashboard (layout checks staff session)
│  └─ api/cron/…
├─ components/{ui,site,booking,admin,print}/
├─ lib/
│  ├─ supabase/{server,admin,browser}.ts
│  ├─ booking/{schemas,pricing,format}.ts    Zod + display helpers
│  ├─ notifications/{dispatch,templates}.ts
│  └─ time.ts                                 Africa/Lagos helpers
├─ emails/                                    React Email templates
├─ supabase/
│  ├─ migrations/            0001_schema.sql, 0002_rls.sql, 0003_functions.sql, 0004_cron.sql …
│  ├─ seed.sql               locations, experiences, packages, sessions, 24+ characters, FAQ, policies
│  └─ tests/                 pgTAP tests for functions
├─ tests/e2e/                Playwright
└─ PLAN.md
```

---

## 13. Delivery plan (Phase 1)

Each milestone ends with something that can be demonstrated. Estimates assume one developer.

| Week | Milestone | Done when |
|------|-----------|-----------|
| **1** | **Foundations.** Repo, Next.js, Tailwind, shadcn, Supabase project (London region), CI (typecheck, lint, tests), Vercel preview deployments. Full schema, RLS, seed data. Design tokens, fonts, logo, header, footer, contact strip, mobile bar. Resend domain verification started (DNS). | Preview URL loads the layout with live data from the database |
| **2** | **Booking engine.** `get_availability`, `create_booking`, `quote_price`, `expire_holds` + pg_cron, `submit_payment_proof`, `approve_payment`, `reject_payment`, `register_guest`, rate limits, audit triggers. **pgTAP tests including a concurrency test** (50 parallel bookings for a 12-place slot → never more than 12 places). | All engine tests pass |
| **3** | **Booking flow.** Steps 1–5, summary panel, calendar, payment page with countdown, receipt upload, My Booking, confirmation page with group code and guest tracker, guest registration. | A real booking goes from start to Awaiting Verification on a phone |
| **4** | **Admin core.** Auth and roles, overview, bookings list and detail, payment queue with approve and reject, cancel and reschedule, CSV export, session sheets with allergy list, character library, sets, dealing, all three print views. | Approve a booking and print its session sheet and cards |
| **5** | **Site and content.** All homepage sections, Experiences, Locations, What's On, Gallery, FAQ, About, Contact, Private Events page and enquiry form, legal pages. Admin CRUD for catalogue, events, gallery, FAQ, settings, policies. ISR revalidation. | Admin edits appear live in seconds |
| **6** | **Notifications and enquiries.** All Phase 1 email templates, outbox dispatcher, reminder cron, integration status. Quotation workflow, quote email, record amounts, confirm (blocks slot). Reports views. | Every row of the Phase 1 notification table can be triggered and is logged |
| **7** | **Hardening and launch.** Playwright end-to-end tests for the acceptance checklist, mobile QA on real Android and iPhone devices, Lighthouse (aim for ≥90 performance on mobile, image optimisation), accessibility pass, security review (RLS, keys, rate limits), backups confirmed, domain cutover, owner and staff training (30 minutes plus a one-page guide). | All of §15 passes on production |

**Buffer:** add 1 week for content delays and feedback rounds. Run a **soft launch** (friends and family bookings for real, with real transfers) before public promotion.

---

## 14. Phase 2 and Phase 3 (outline only, not built now)

**Phase 2: growth (about 4–6 weeks)**
- **Paystack "Pay with Transfer" / Dedicated Virtual Accounts** (cards disabled) with signed webhooks that call the same `approve_payment` path with `provider='paystack'`. This removes most manual checking. Requires a Paystack business account with CAC documents.
- WhatsApp Cloud API: Meta Business verification (allow 1–3 weeks) plus approved message templates. Turn on the existing channel.
- Gift vouchers and "buy for someone" (voucher → booking), promo codes (changes to `quote_price`), customer reviews (after the session, moderated), a basic loyalty programme, advanced reports with charts.

**Phase 3: expansion**
- Art I Do Studio + Splatter Room: **already possible through data** (set the location to Active, offer the Splatter Room, set capacity). Phase 3 adds Splatter-specific safety acknowledgements, gear sizing and inclusions.
- Location-specific packages (a `location_packages` table), more experiences, customer accounts (Supabase Auth magic link linked by email), memberships, analytics.

---

## 15. Acceptance checklist and how each item is tested

| Requirement | Test |
|-------------|------|
| Book a Crew of 6 at Romeo's House on a phone in under 3 minutes; total visible before paying | Playwright on a mobile viewport + timed manual run on a mid-range Android |
| Duo is always 2; Crew is 6–12 | Zod unit tests + pgTAP (`create_booking` rejects 1, 3, 5, 13) |
| Under-18 groups only see daytime sessions; evenings show 18+ | pgTAP on `get_availability` + Playwright |
| Launch venues show only Figurine Painting; Studio shows Splatter Room coming soon | Seed + Playwright on the home and studio steps |
| Add-ons update the total live and appear on the payment page and session sheet | Playwright |
| Bank transfer is the only payment method | Code search check in CI for card fields; manual |
| A full session can't be booked, even with simultaneous submissions | **pgTAP / script concurrency test** with parallel connections |
| Unpaid booking expires after 15 minutes and places reappear | pgTAP with fake time + a manual check in staging |
| Uploading a receipt never confirms | pgTAP: status after `submit_payment_proof` is `awaiting_verification` |
| Approval issues a group code; registration stops at the paid count; age range required | pgTAP + Playwright |
| No guest ever sees or chooses a character | No public route or RLS policy can reach `characters`; code review check |
| Admin can open a session sheet, deal unique characters and print | Playwright admin flow + print preview checked by hand |
| Private events are quoted and never bookable at an automatic price | Enquiry → quote → confirm flow; no booking path for >12 |
| Activating the Art I Do Studio makes the Splatter Room bookable with no code change | Playwright: flip status in admin → studio appears in the booking flow |

---

## 16. Risks

| Risk | Mitigation |
|------|------------|
| Manual verification is slow (evenings, weekends) and customers feel uncertain | Clear "spots reserved" messaging; admin overview highlights the queue; Paystack transfers early in Phase 2 |
| Emails land in spam | Verify SPF, DKIM and DMARC in week 1; plain, branded templates; send from a subdomain |
| Content and photos arrive late | Design with temporary photography marked "replace"; don't launch publicly without real photos |
| Hold too short for bank transfers | Configurable, plus the late-proof grace rule (D4) |
| Venue partner capacity or menus change | All data-driven; admin closes slots |
| Scope creep into Phase 2 | Phase 1 checklist is the definition of done; anything new goes to the Phase 2 backlog |

---

## 17. Progress log

### Week 1: foundations (2026-12-16)

**Done**
- Next.js 16 app scaffolded (TypeScript, Tailwind 4, Cache Components), pnpm, ESLint.
- Database: full schema (`supabase/migrations/…0100_schema.sql`), RLS and audit triggers (`…0200_security.sql`), storage buckets (`…0300_storage.sql`), seed (`supabase/seed.sql`) with launch studios, 4 sessions, Duo/Crew, add-ons (unpriced), 22 FAQs, draft Terms/Cancellation/Privacy, 30 character cards in 3 sets.
- Database tests: 16 tests in embedded Postgres covering seed, RLS (public can't see characters, bookings, bank details; staff can't change prices or booking status), audit log and uniqueness rules.
- Design tokens, fonts (Bricolage Grotesque + Inter), temporary text wordmark, contact strip, sticky header, full-screen mobile menu, sticky mobile bar, footer (studios from the database), 404 page, homepage hero.
- Supabase CLI config (public sign-up off), `.env.example`, CI workflow, README.

**Waiting on the client**
- Supabase, Vercel and Resend accounts, then DNS access for artidostudio.com.
- Logo files, real photos, prices, Romeo's House capacity, add-on prices, contact numbers, bank details.

**Notes**
- Romeo's House has no capacity set yet, so it can't take bookings until capacity is entered in admin. This is intentional.
- `bookings.access_token_hash` and the pricing snapshot columns are ready for week 2's booking functions.

### Weeks 2–5 brought forward: booking engine and all UI (2026-12-16)

**Done**
- Booking engine in Postgres (`…0400_booking_engine.sql`): availability, pricing, holds with per-slot locks, proof of payment (D4 late proof), approve/reject/cancel/reschedule, guest registration, private-event quotes and slot blocking, character dealing, admin read models. Cron jobs (`…0500_cron.sql`): expire holds, purge rate limits, anonymise allergies after 90 days.
- Tests: 37, including a real-Postgres test where 30 simultaneous Crew bookings for a 12-place slot let exactly 2 through.
- Public site: all pages from §6, the booking flow (`/book`), payment and status page (`/my-booking/[ref]`, reached by signed cookie, emailed link or reference + email), guest registration (`/register/[code]`), private-event enquiry form.
- Route change from §6: payment lives at `/my-booking/[ref]` rather than `/book/pay/[ref]`, so one page covers paying, under review and confirmed.
- Admin dashboard (`/admin`): overview, bookings (search, filters, CSV of bookings and guests), booking detail (approve, reject with reason, resend, cancel, reschedule, notes, receipts, history, message log), payments queue, session sheets (allergy list, ages, add-ons, character dealing and swaps), A4 print views (attendance, character cards 8 per page, number cards), private events (quote, record payments, confirm and block slot), characters and sets, locations (capacity per session, closures, photos), experiences, booking types, add-ons, What's On, gallery uploads, FAQ, reports (owner), settings (owner: contact, bank, booking rules, sessions, policies, integration status, team), my account (change password).
- Staff vs owner (D8) enforced twice: hidden in the UI and refused by RLS / database functions.
- Browser QA on desktop and 390 px phone: booking → proof → admin approval → group code → guest registration; private enquiry → quote → deposit → confirm; FAQ edit shows on the public site immediately.

**Not built yet**
- (Done 2026-12-17, see below.) Email sending and reminders.

**Waiting on the client** (unchanged): accounts, logo, photos, prices, Romeo's House capacity, contact numbers, bank details, legal review of the draft policies.

### Week 6 brought forward: email sender and reminders (2026-12-17)

**Done**
- Outbox migration (`…0600_notifications.sql`): safe claiming (`SKIP LOCKED`), retries with backoff (1/5/15/60 min, 5 attempts), staff retry, `queue_reminders()` (day-before reminder for organiser and registered guests; registration nudge in the 24 h before registration closes). pg_cron queues reminders hourly (`…0700`).
- Resend sender over HTTPS with idempotency keys (no double sends); 21 templates (customer, guest, private events, team) with HTML and plain text; content loaded fresh at send time; out-of-date messages skipped.
- Emails link to My Booking with a signed token, so organisers can open their booking from any device.
- Sending happens straight after each action, plus `/api/cron/notifications` every 5 minutes (`vercel.json`) for reminders and retries.
- Dashboard → Messages: log with status filters, errors, retry, "send queued now", template previews, test email (owner).
- Tests: 76 (outbox, reminders, templates incl. escaping and "never invent details", sender error handling). End-to-end on local Supabase against a stand-in Resend server: booking, enquiry and staff emails, reminders, dedupe, outage and recovery.

**Needs before launch**
- Resend account, verified sending domain (DNS for artidostudio.com), `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET` in Vercel; Vercel Pro (or an external scheduler) for 5-minute cron.
- Client review of email wording (previews in the dashboard).

### Manual payment safeguards (2026-12-17)

Paystack is paused (account verification pending), so the manual bank-transfer flow was hardened instead (`…0800_payment_safeguards.sql`).

**Done**
- Approving needs the amount staff can see in the bank account. A mismatch is refused; only the owner can accept a different amount, with a note. The amount and approver are stored and shown.
- Receipts are fingerprinted (SHA-256) and transfer references normalised; a receipt or reference reused on another booking is flagged in the queue and on the booking.
- Refunds: cancelling a paid (or unverified) booking, or a late payment that finds the session full, records a refund owed. The owner records refunded (up to the amount owed) or not refunded (with a reason).
- Owner reconciliation page (`/admin/payments/reconcile`): money in and out for any day, who approved or refunded, refunds still owed.
- Bank detail changes email every owner plus the old and new team inbox (last 4 digits only) and show a 48-hour banner to all staff.
- Overdue verifications (waiting 12+ hours, or the session within 24 hours) are flagged on the overview and queue, and the team is emailed once.
- Staff can correct or remove a guest registration (reason required; logged in the booking history).
- New functions are explicitly revoked from `anon`/`authenticated` (Supabase grants new functions to them by default).
- Tests: 94 (plus the real-Postgres concurrency test). Browser QA as staff and owner.

### Opening days (2026-12-17)
- Migration `20261217000900_opening_days.sql`. Per location: a weekly grid of which sessions run on which weekday (`location_weekly_closures`, default open), extra open days (`location_open_dates`), and dated closures that can now cover a range of days or every location at once (`add_closures`).
- `slot_runs()` feeds `slot_blocked()`, so the public calendar, `create_booking` and `reschedule_booking` all respect it. A published What's On event, or an extra open day, opens a normally closed weekday. Dated closures always win.
- Sessions that don't run are left out of `get_availability`, so the public calendar greys the whole day.
- `bookings_on_closed_slots()` lists live bookings that land on newly closed times. They are shown on the location page and the overview; they stay booked until staff reschedule them.
- Admin: Locations → (location) → Opening days.
