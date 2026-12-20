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
const svc = <T,>(sql: string, params: unknown[] = []) => asRole(db, "service_role", null, (tx) => tx.query<T>(sql, params));
const staff = <T,>(sql: string, params: unknown[] = []) => asRole(db, "authenticated", staffId, (tx) => tx.query<T>(sql, params));

/** A confirmed Crew booking, then moved so it starts `hoursAhead` from now. */
let dayOffset = 7;
async function confirmedBooking(hoursAhead: number, email = "ada@example.test") {
  // A different day each time so slots never fill up; starts_at is overridden below anyway.
  const day = (await one<{ d: string }>("select (lagos_today() + $1::int)::text as d", [dayOffset++])).d;
  const { rows } = await svc<{ b: { booking_id: string } }>("select create_booking($1) as b", [JSON.stringify({
    location_id: ids.sallys, experience_id: ids.figurine, package_id: ids.crew, session_date: day,
    session_template_id: ids.noon, guests: 6, organiser_name: "Ada Obi", organiser_email: email, terms_accepted: true,
  })]);
  const id = rows[0].b.booking_id;
  await svc("select submit_payment_proof($1, 'TRF', 'r.pdf')", [id]);
  await staff("select approve_payment($1, (select total from bookings where id = $1))", [id]);
  await db.query(
    "update bookings set starts_at = now() + make_interval(hours => $2), ends_at = now() + make_interval(hours => $2 + 2), confirmed_at = now() - interval '2 days' where id = $1",
    [id, hoursAhead],
  );
  return id;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into auth.users (id) values ('${staffId}');
    insert into staff (user_id, full_name, role) values ('${staffId}', 'Staff', 'staff');
    update experiences set price_per_person = 25000 where slug = 'figurine-painting';
    update location_experiences set price_per_person = null; -- tests price by the experience
    update locations set default_capacity = 12, adults_only = false where slug = 'sallys-fine-wines-and-spirits';
    delete from location_weekly_closures;`);
  const r = await db.query<{ k: string; id: string }>(`
    select 'sallys' k, id from locations where slug = 'sallys-fine-wines-and-spirits' union all
    select 'figurine', id from experiences where slug = 'figurine-painting' union all
    select 'crew', id from packages where code = 'crew' union all
    select 'noon', id from session_templates where start_time = '12:00'`);
  for (const row of r.rows) ids[row.k] = row.id;
}, 60_000);

beforeEach(async () => {
  await db.exec("delete from notifications; delete from guest_registrations; delete from payments; delete from bookings;");
});

describe("outbox claiming", () => {
  it("claims due rows once, retries with backoff and fails after 5 attempts", async () => {
    await db.exec("insert into notifications (channel, recipient, template) values ('email', 'a@example.test', 'booking_received')");
    const first = await svc<{ id: string; attempts: number }>("select * from claim_notifications(10, '{email}')");
    expect(first.rows).toHaveLength(1);
    expect(first.rows[0].attempts).toBe(1);
    // Claimed rows aren't handed out again.
    expect((await svc("select * from claim_notifications(10, '{email}')")).rows).toHaveLength(0);

    const id = first.rows[0].id;
    await svc("select finish_notification($1, false, null, 'Resend 500', true)", [id]);
    const after1 = await one<{ status: string; next_attempt_at: string; claimed_at: string | null }>("select status, next_attempt_at, claimed_at from notifications where id = $1", [id]);
    expect(after1.status).toBe("queued");
    expect(after1.claimed_at).toBeNull();
    expect(new Date(after1.next_attempt_at).getTime()).toBeGreaterThan(Date.now());
    // Not due yet.
    expect((await svc("select * from claim_notifications(10, '{email}')")).rows).toHaveLength(0);

    await db.query("update notifications set attempts = 5 where id = $1", [id]);
    await svc("select finish_notification($1, false, null, 'still failing', true)", [id]);
    expect((await one<{ status: string }>("select status from notifications where id = $1", [id])).status).toBe("failed");
  });

  it("does not retry permanent failures and records successes", async () => {
    await db.exec(`insert into notifications (channel, recipient, template) values
      ('email', 'bad@example.test', 'x'), ('email', 'good@example.test', 'y')`);
    const { rows } = await svc<{ id: string; recipient: string }>("select * from claim_notifications(10, '{email}')");
    const bad = rows.find((r) => r.recipient.startsWith("bad"))!;
    const good = rows.find((r) => r.recipient.startsWith("good"))!;
    await svc("select finish_notification($1, false, null, 'Resend 422', false)", [bad.id]);
    await svc("select finish_notification($1, true, 'msg_123')", [good.id]);
    const res = await db.query<{ recipient: string; status: string; provider_id: string | null; sent_at: string | null }>(
      "select recipient, status, provider_id, sent_at from notifications order by recipient");
    expect(res.rows[0]).toMatchObject({ recipient: "bad@example.test", status: "failed" });
    expect(res.rows[1]).toMatchObject({ recipient: "good@example.test", status: "sent", provider_id: "msg_123" });
    expect(res.rows[1].sent_at).not.toBeNull();
  });

  it("only hands out the requested channels and re-claims abandoned claims", async () => {
    await db.exec(`insert into notifications (channel, recipient, template) values ('whatsapp', '2348000000000', 'booking_received')`);
    expect((await svc("select * from claim_notifications(10, '{email}')")).rows).toHaveLength(0);
    expect((await svc("select * from claim_notifications(10, '{whatsapp}')")).rows).toHaveLength(1);
    await db.exec("update notifications set claimed_at = now() - interval '10 minutes'");
    expect((await svc("select * from claim_notifications(10, '{whatsapp}')")).rows).toHaveLength(1);
  });

  it("keeps the outbox functions away from the public and lets staff retry", async () => {
    await expect(asRole(db, "anon", null, (tx) => tx.query("select * from claim_notifications(1, '{email}')"))).rejects.toThrow(/permission denied/);
    await expect(staff("select * from claim_notifications(1, '{email}')")).rejects.toThrow(/permission denied/);
    await expect(staff("select queue_reminders()")).rejects.toThrow(/permission denied/);

    await db.exec("insert into notifications (channel, recipient, template, status, attempts, error) values ('email', 'a@example.test', 't', 'failed', 5, 'boom')");
    const id = (await one<{ id: string }>("select id from notifications")).id;
    await staff("select retry_notification($1)", [id]);
    expect(await one("select status, attempts, error from notifications where id = $1", [id])).toEqual({ status: "queued", attempts: 0, error: null });
    await expect(staff("select retry_notification($1)", [id])).rejects.toThrow("INVALID_STATE");
    await expect(asRole(db, "anon", null, (tx) => tx.query("select retry_notification($1)", [id]))).rejects.toThrow(/permission denied/);
  });
});

describe("reminders", () => {
  const reminders = async () =>
    (await db.query<{ template: string; recipient: string }>(
      "select template, recipient from notifications where template in ('reminder_24h','guest_reminder_24h','registration_nudge') order by template, recipient")).rows;

  it("queues the day-before reminder for the organiser and registered guests, once", async () => {
    const id = await confirmedBooking(20);
    const code = (await one<{ group_code: string }>("select group_code from bookings where id = $1", [id])).group_code;
    await svc("select register_guest($1, $2)", [code, JSON.stringify({ full_name: "Bola Guest", email: "bola@example.test", age_range: "18_plus" })]);
    await svc("select register_guest($1, $2)", [code, JSON.stringify({ full_name: "Ada Obi", email: "ada@example.test", age_range: "18_plus" })]);

    await svc("select queue_reminders()");
    await svc("select queue_reminders()"); // running again changes nothing
    expect(await reminders()).toEqual([
      { template: "guest_reminder_24h", recipient: "bola@example.test" },
      { template: "reminder_24h", recipient: "ada@example.test" },
    ]);
  });

  it("skips sessions too far away, too close, or not confirmed", async () => {
    await confirmedBooking(40, "far@example.test");
    await confirmedBooking(6, "soon@example.test");
    const id = await confirmedBooking(20, "gone@example.test");
    await db.query("update bookings set status = 'cancelled' where id = $1", [id]);
    await svc("select queue_reminders()");
    expect((await reminders()).filter((r) => r.template !== "registration_nudge")).toEqual([]);
  });

  it("re-reminds after a reschedule (new start time, new dedupe key)", async () => {
    const id = await confirmedBooking(20);
    await svc("select queue_reminders()");
    await db.query("update bookings set starts_at = starts_at + interval '1 hour' where id = $1", [id]);
    await svc("select queue_reminders()");
    expect((await reminders()).filter((r) => r.template === "reminder_24h")).toHaveLength(2);
  });

  it("nudges the organiser in the day before registration closes, if guests are missing", async () => {
    // Deadline defaults to 24 h before the start, so a 40 h start is 16 h before the deadline.
    const id = await confirmedBooking(40);
    await svc("select queue_reminders()");
    expect(await reminders()).toEqual([{ template: "registration_nudge", recipient: "ada@example.test" }]);

    // Everyone registered: no nudge.
    await db.exec("delete from notifications");
    await db.query(
      "insert into guest_registrations (booking_id, full_name, email, age_range) select $1, 'G' || n, 'g' || n || '@example.test', '18_plus' from generate_series(1, 6) n",
      [id]);
    await db.query("update bookings set starts_at = starts_at + interval '1 minute' where id = $1", [id]);
    await svc("select queue_reminders()");
    expect(await reminders()).toEqual([]);
  });
});
