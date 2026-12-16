# Art I Do

Website and bank-transfer booking platform for Art I Do, Lagos. The full plan, decisions and delivery schedule are in [PLAN.md](PLAN.md).

**Stack:** Next.js 16 (App Router, Cache Components) · Supabase (Postgres, Auth, Storage) · Tailwind CSS 4 · Resend · Vercel.

## Run it locally

```bash
pnpm install
cp .env.example .env.local   # fill in Supabase keys when the project exists
pnpm dev                     # http://localhost:3000
```

The site runs without Supabase. Contact details show labelled placeholders and the footer shows no studios until the database is connected.

### Full local stack (Docker)

```bash
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,realtime,postgres-meta
npx supabase status -o env          # copy API URL, anon and service_role keys into .env.local
psql "$DATABASE_URL" -f supabase/dev-data.sql   # LOCAL ONLY: test prices, capacity, test bank account
node scripts/dev-setup.mjs          # LOCAL ONLY: owner@artido.local / staff@artido.local
pnpm dev
```

`dev-data.sql` and `dev-setup.mjs` refuse to run against anything but a local database. Never run them in production.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test        # database tests: migrations + seed + RLS + booking engine in embedded Postgres (no Docker needed)
DATABASE_URL=… pnpm test   # also runs the real-Postgres concurrency test (30 simultaneous bookings)
pnpm build
```

CI runs all four on every push and pull request (`.github/workflows/ci.yml`).

## Database

- `supabase/migrations/`: schema, row-level security, storage buckets. Every table has RLS.
- `supabase/seed.sql`: launch studios, sessions, booking types, add-ons, FAQ, draft policies and 30 character cards. Values the client hasn't supplied (prices, Romeo's House capacity, phone, WhatsApp, bank details) are left empty on purpose.
- `tests/db/`: PGlite test harness with stand-ins for Supabase's `auth` and `storage` schemas.

### Connect a Supabase project

1. Create the project (London region) in the client's Supabase account.
2. Turn off public sign-ups: Authentication → Providers → Email.
3. Link and push:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push            # applies migrations
   psql "$DATABASE_URL" -f supabase/seed.sql   # once, on a fresh database
   ```
4. Create the owner account in Authentication → Users, then:
   ```sql
   insert into public.staff (user_id, full_name, role)
   values ('<auth user id>', '<name>', 'owner');
   ```
5. Add the keys to `.env.local` and to Vercel.

## Layout

```
app/(site)/          public pages, booking flow (/book), payment and status (/my-booking/[ref]), guest registration (/register/[code])
app/admin/           staff dashboard (/admin, signed-in staff only; proxy.ts guards it)
app/admin/print/     A4 print views: attendance, character cards, number cards
components/site/     site chrome
components/booking/  booking flow, payment panel, status pages
components/admin/    dashboard UI kit, sidebar, form fields
components/ui/       shared UI pieces
lib/supabase/        public (cache-safe), server (staff session), admin (service role, server-only)
lib/data/            cached reads, tagged for on-demand revalidation
lib/server/          booking access cookies, rate limits, admin action helper, session sheets
supabase/            migrations, seed, CLI config
tests/db/            database tests
```
# Artido
