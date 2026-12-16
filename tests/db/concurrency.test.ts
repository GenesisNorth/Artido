/**
 * True concurrency test against a real Postgres (local Supabase).
 * Runs only when DATABASE_URL is set: `DATABASE_URL=… pnpm test`.
 * Fires many bookings at one slot over separate connections at the same
 * moment and checks capacity is never exceeded.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("simultaneous bookings (real Postgres)", () => {
  let sql: postgres.Sql;
  let payload: Record<string, unknown>;
  let restorePrice: number | null;
  const marker = `concurrency-${Date.now()}`;

  beforeAll(async () => {
    sql = postgres(url!, { max: 40 });
    const [ids] = await sql`
      select
        (select id from locations where slug = 'sallys-fine-wines-and-spirits') loc,
        (select id from experiences where slug = 'figurine-painting') exp,
        (select price_per_person from experiences where slug = 'figurine-painting') price,
        (select id from packages where code = 'crew') pkg,
        (select id from session_templates where start_time = '15:00') tmpl,
        (select d::date::text from generate_series(lagos_today() + 20, lagos_today() + 55, interval '1 day') d
          where not exists (select 1 from blocked_slots b join locations l on l.id = b.location_id
                            where l.slug = 'sallys-fine-wines-and-spirits' and b.blocked_date = d::date)
            and not exists (select 1 from bookings b join locations l on l.id = b.location_id
                            where l.slug = 'sallys-fine-wines-and-spirits' and b.session_date = d::date)
            and not exists (select 1 from events e join locations l on l.id = e.location_id
                            where l.slug = 'sallys-fine-wines-and-spirits' and e.event_date = d::date)
          order by d limit 1) as d`;
    restorePrice = ids.price;
    await sql`update experiences set price_per_person = coalesce(price_per_person, 25000) where id = ${ids.exp}`;
    payload = {
      location_id: ids.loc, experience_id: ids.exp, package_id: ids.pkg,
      session_date: ids.d, session_template_id: ids.tmpl, guests: 6,
      organiser_name: "Load Test", terms_accepted: true, allergy_notes: marker,
    };
  });

  afterAll(async () => {
    await sql`delete from bookings where allergy_notes = ${marker}`;
    await sql`delete from notifications where booking_id is null and template like 'team_%' and created_at > now() - interval '5 minutes'`;
    await sql`update experiences set price_per_person = ${restorePrice} where slug = 'figurine-painting'`;
    await sql.end();
  });

  it("lets exactly two Crews of 6 into a 12-place session out of 30 simultaneous attempts", async () => {
    const attempts = Array.from({ length: 30 }, (_, i) =>
      sql.begin(async (tx) => {
        await tx`set local role service_role`;
        const [r] = await tx`select create_booking(${tx.json({ ...payload, organiser_email: `load${i}@example.test` } as never)}) as b`;
        return r.b;
      }),
    );
    const results = await Promise.allSettled(attempts);
    const ok = results.filter((r) => r.status === "fulfilled");
    const full = results.filter((r) => r.status === "rejected" && String(r.reason).includes("SLOT_FULL"));
    expect(ok).toHaveLength(2);
    expect(full).toHaveLength(28);

    const [{ used }] = await sql`
      select coalesce(sum(guests), 0)::int used from bookings where allergy_notes = ${marker}`;
    expect(used).toBe(12);
  }, 60_000);
});
