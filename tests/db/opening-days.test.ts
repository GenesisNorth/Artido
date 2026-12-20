import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asRole, createTestDb } from "./harness";

type Q = Pick<PGlite, "query" | "exec">;
let db: PGlite;
const staffId = "00000000-0000-0000-0000-0000000000b2";
const ids: Record<string, string> = {};

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = [], q: Q = db): Promise<T> {
  return (await q.query<T>(sql, params)).rows[0];
}
const svc = <T = Record<string, unknown>,>(sql: string, p: unknown[] = []) => asRole(db, "service_role", null, (tx) => one<T>(sql, p, tx));
const staff = <T = Record<string, unknown>,>(sql: string, p: unknown[] = []) => asRole(db, "authenticated", staffId, (tx) => one<T>(sql, p, tx));
const anon = (sql: string, p: unknown[] = []) => asRole(db, "anon", null, (tx) => one(sql, p, tx));

/** A date `n` days ahead and its ISO weekday (1 = Monday). */
async function day(n: number) {
  return one<{ d: string; wd: number }>("select (lagos_today() + $1::int)::text as d, extract(isodow from lagos_today() + $1::int)::int as wd", [n]);
}
async function slots(d: string) {
  return (await db.query<{ session_template_id: string; state: string }>(
    "select session_template_id, state from get_availability($1, $2::date, $2::date, 2, false)", [ids.sallys, d])).rows;
}
function book(d: string, tmpl = ids.noon) {
  return svc<{ b: { booking_id: string; reference: string } }>("select create_booking($1) as b", [JSON.stringify({
    location_id: ids.sallys, experience_id: ids.figurine, package_id: ids.crew, session_date: d,
    session_template_id: tmpl, guests: 6, organiser_name: "Ada Obi", organiser_email: "ada@example.test", terms_accepted: true,
  })]);
}
const closeWeekday = (wd: number, tmpl = ids.noon) =>
  staff("select save_weekly_schedule($1, $2)", [ids.sallys, JSON.stringify([{ weekday: wd, session: tmpl }])]);

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${staffId}', 'staff@example.test');
    insert into staff (user_id, full_name, role) values ('${staffId}', 'Sade Staff', 'staff');
    update experiences set price_per_person = 25000 where slug = 'figurine-painting';
    update location_experiences set price_per_person = null; -- tests price by the experience
    update locations set default_capacity = 12, adults_only = false where slug = 'sallys-fine-wines-and-spirits';
    delete from location_weekly_closures;`);
  const r = await db.query<{ k: string; id: string }>(`
    select 'sallys' k, id from locations where slug = 'sallys-fine-wines-and-spirits' union all
    select 'figurine', id from experiences where slug = 'figurine-painting' union all
    select 'crew', id from packages where code = 'crew' union all
    select 'noon', id from session_templates where start_time = '12:00' union all
    select 'three', id from session_templates where start_time = '15:00'`);
  for (const x of r.rows) ids[x.k] = x.id;
}, 60_000);

beforeEach(async () => {
  await db.exec(`delete from notifications; delete from payments; delete from bookings;
    delete from location_weekly_closures; delete from location_open_dates; delete from blocked_slots; delete from events;`);
});

describe("weekly opening", () => {
  it("hides a session on its closed weekday and refuses bookings for it", async () => {
    const { d, wd } = await day(10);
    expect((await slots(d)).some((s) => s.session_template_id === ids.noon)).toBe(true);
    await closeWeekday(wd);
    const after = await slots(d);
    expect(after.some((s) => s.session_template_id === ids.noon)).toBe(false);
    expect(after.some((s) => s.session_template_id === ids.three)).toBe(true);
    await expect(book(d)).rejects.toThrow("SLOT_CLOSED");
    await expect(book(d, ids.three)).resolves.toBeTruthy();
  });

  it("keeps the same session open on other weekdays", async () => {
    const { d, wd } = await day(10);
    await closeWeekday(wd);
    const other = await day(11);
    expect((await slots(other.d)).some((s) => s.session_template_id === ids.noon)).toBe(true);
    expect(d).not.toBe(other.d);
  });

  it("an extra open day reopens a normally closed date", async () => {
    const { d, wd } = await day(12);
    await closeWeekday(wd);
    await staff("insert into location_open_dates (location_id, open_date) values ($1, $2)", [ids.sallys, d]);
    expect((await slots(d)).some((s) => s.session_template_id === ids.noon)).toBe(true);
    await expect(book(d)).resolves.toBeTruthy();
  });

  it("a published What's On event runs even on a closed weekday", async () => {
    const { d, wd } = await day(13);
    await closeWeekday(wd);
    await svc(`insert into events (title, slug, event_date, location_id, session_template_id, experience_id, published)
      values ('Special', 'special-test', $1, $2, $3, $4, true)`, [d, ids.sallys, ids.noon, ids.figurine]);
    expect((await slots(d)).some((s) => s.session_template_id === ids.noon)).toBe(true);
  });

  it("saving replaces the whole schedule; only staff can save", async () => {
    const { wd } = await day(10);
    await closeWeekday(wd);
    await staff("select save_weekly_schedule($1, '[]')", [ids.sallys]);
    expect((await one<{ n: number }>("select count(*)::int n from location_weekly_closures")).n).toBe(0);
    await expect(anon("select save_weekly_schedule($1, '[]')", [ids.sallys])).rejects.toThrow();
  });

  it("lists live bookings that now fall on a closed weekday", async () => {
    const { d, wd } = await day(14);
    const { b } = await book(d);
    await closeWeekday(wd);
    const list = await asRole(db, "authenticated", staffId, async (tx) =>
      (await tx.query<{ reference: string }>("select * from bookings_on_closed_slots($1)", [ids.sallys])).rows);
    expect(list.map((x) => x.reference)).toEqual([b.reference]);
  });
});

describe("closed dates", () => {
  it("closes a run of days in one go and skips days already closed", async () => {
    const a = await day(20);
    const c = await day(24);
    expect((await staff<{ n: number }>("select add_closures(array[$1]::uuid[], $2, $3) as n", [ids.sallys, a.d, c.d])).n).toBe(5);
    expect((await staff<{ n: number }>("select add_closures(array[$1]::uuid[], $2, $3) as n", [ids.sallys, a.d, c.d])).n).toBe(0);
    expect(await slots(a.d)).toSatisfy((rows: { state: string }[]) => rows.every((r) => r.state === "closed"));
    await expect(book(c.d)).rejects.toThrow("SLOT_CLOSED");
  });

  it("refuses past dates, reversed ranges and the public", async () => {
    const past = await day(-1);
    const a = await day(5);
    const b = await day(3);
    await expect(staff("select add_closures(array[$1]::uuid[], $2, null)", [ids.sallys, past.d])).rejects.toThrow("INVALID_INPUT");
    await expect(staff("select add_closures(array[$1]::uuid[], $2, $3)", [ids.sallys, a.d, b.d])).rejects.toThrow("INVALID_INPUT");
    await expect(anon("select add_closures(array[$1]::uuid[], $2, null)", [ids.sallys, a.d])).rejects.toThrow();
  });
});
