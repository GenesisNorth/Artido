import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asRole, createTestDb } from "./harness";

type Q = Pick<PGlite, "query" | "exec">;
let db: PGlite;
const ownerId = "00000000-0000-0000-0000-0000000000a1";
const staffId = "00000000-0000-0000-0000-0000000000b2";
const ids: Record<string, string> = {};
let dayOffset = 5;

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = [], q: Q = db): Promise<T> {
  return (await q.query<T>(sql, params)).rows[0];
}
const svc = <T = Record<string, unknown>,>(sql: string, p: unknown[] = []) => asRole(db, "service_role", null, (tx) => one<T>(sql, p, tx));
const staff = <T = Record<string, unknown>,>(sql: string, p: unknown[] = []) => asRole(db, "authenticated", staffId, (tx) => one<T>(sql, p, tx));
const owner = <T = Record<string, unknown>,>(sql: string, p: unknown[] = []) => asRole(db, "authenticated", ownerId, (tx) => one<T>(sql, p, tx));
const anon = (sql: string, p: unknown[] = []) => asRole(db, "anon", null, (tx) => one(sql, p, tx));

/** A Crew booking for 6 on its own day (6 × ₦25,000 = ₦150,000). */
async function book(over: Record<string, unknown> = {}) {
  const day = (await one<{ d: string }>("select (lagos_today() + $1::int)::text as d", [dayOffset++])).d;
  const r = await svc<{ b: { booking_id: string; reference: string; total: number } }>("select create_booking($1) as b", [JSON.stringify({
    location_id: ids.sallys, experience_id: ids.figurine, package_id: ids.crew, session_date: day,
    session_template_id: ids.noon, guests: 6, organiser_name: "Ada Obi", organiser_email: "ada@example.test",
    terms_accepted: true, ...over,
  })]);
  return r.b;
}
async function awaiting(ref = "GTB-000123456", hash: string | null = null, over: Record<string, unknown> = {}) {
  const b = await book(over);
  await svc("select submit_payment_proof($1, $2, 'r.pdf', $3)", [b.booking_id, ref, hash]);
  return b;
}
async function confirmed() {
  const b = await awaiting();
  await staff("select approve_payment($1, 150000)", [b.booking_id]);
  return b;
}
/** payment_checks only answers signed-in staff. */
const checks = <T,>(bookingIds: string[]) =>
  asRole(db, "authenticated", staffId, async (tx) => (await tx.query<T>("select * from payment_checks($1)", [bookingIds])).rows);
const row = (id: string) => one<Record<string, unknown>>("select * from bookings where id = $1", [id]);
const payment = (id: string) => one<Record<string, unknown>>("select * from payments where booking_id = $1 order by submitted_at desc limit 1", [id]);

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${ownerId}', 'owner@example.test'), ('${staffId}', 'staff@example.test');
    insert into staff (user_id, full_name, role) values ('${ownerId}', 'Olu Owner', 'owner'), ('${staffId}', 'Sade Staff', 'staff');
    update experiences set price_per_person = 25000 where slug = 'figurine-painting';
    update location_experiences set price_per_person = null; -- tests price by the experience
    update locations set default_capacity = 12, adults_only = false where slug = 'sallys-fine-wines-and-spirits';
    delete from location_weekly_closures;
    update packages set adjustment_percent = 0 where code = 'crew';`);
  const r = await db.query<{ k: string; id: string }>(`
    select 'sallys' k, id from locations where slug = 'sallys-fine-wines-and-spirits' union all
    select 'figurine', id from experiences where slug = 'figurine-painting' union all
    select 'crew', id from packages where code = 'crew' union all
    select 'noon', id from session_templates where start_time = '12:00'`);
  for (const x of r.rows) ids[x.k] = x.id;
}, 60_000);

beforeEach(async () => {
  await db.exec("delete from notifications; delete from guest_registrations; delete from payments; delete from bookings;");
});

describe("approving needs the amount seen in the bank", () => {
  it("records the amount and who approved it", async () => {
    const b = await awaiting();
    expect(b.total).toBe(150000);
    await staff("select approve_payment($1, 150000, 'Seen in app')", [b.booking_id]);
    const p = await payment(b.booking_id);
    expect(p.amount_received).toBe(150000);
    expect(p.reviewed_by).toBe(staffId);
    expect((await row(b.booking_id)).status).toBe("confirmed");
  });

  it("refuses a missing or short amount, even with the override box, for staff", async () => {
    const b = await awaiting();
    await expect(staff("select approve_payment($1, null)", [b.booking_id])).rejects.toThrow("AMOUNT_REQUIRED");
    await expect(staff("select approve_payment($1, 50000)", [b.booking_id])).rejects.toThrow("AMOUNT_MISMATCH");
    await expect(staff("select approve_payment($1, 50000, 'trust me', true)", [b.booking_id])).rejects.toThrow("FORBIDDEN");
    expect((await row(b.booking_id)).status).toBe("awaiting_verification");
  });

  it("lets the owner accept a different amount only with a note", async () => {
    const b = await awaiting();
    await expect(owner("select approve_payment($1, 140000, null, true)", [b.booking_id])).rejects.toThrow("NOTE_REQUIRED");
    await owner("select approve_payment($1, 140000, 'Bank charge; balance paid in cash', true)", [b.booking_id]);
    const p = await payment(b.booking_id);
    expect(p.amount_received).toBe(140000);
    expect(p.amount_override_note).toBe("Bank charge; balance paid in cash");
  });
});

describe("reused receipts and references", () => {
  it("flags the same receipt file and the same (normalised) reference on another booking", async () => {
    const first = await awaiting("GTB 000 123 456", HASH_A);
    const second = await awaiting("gtb-000123456", HASH_A, { organiser_email: "b@example.test" });
    const clean = await awaiting("ZEN-999888777", HASH_B, { organiser_email: "c@example.test" });
    const r = await checks<{ booking_id: string; same_reference: string[]; same_receipt: string[] }>([first.booking_id, second.booking_id, clean.booking_id]);
    const by = new Map(r.map((x) => [x.booking_id, x]));
    expect(by.get(second.booking_id)!.same_receipt).toEqual([first.reference]);
    expect(by.get(second.booking_id)!.same_reference).toEqual([first.reference]);
    expect(by.get(clean.booking_id)!.same_receipt).toEqual([]);
    expect(by.get(clean.booking_id)!.same_reference).toEqual([]);
  });

  it("ignores very short references, which collide by chance", async () => {
    await awaiting("T1");
    const b = await awaiting("T1", null, { organiser_email: "b@example.test" });
    const r = await checks<{ same_reference: string[] }>([b.booking_id]);
    expect(r[0].same_reference).toEqual([]);
  });
});

describe("refunds", () => {
  it("cancelling a paid booking records the refund owed; an unpaid hold owes nothing", async () => {
    const paid = await confirmed();
    await staff("select cancel_booking($1, 'Customer request')", [paid.booking_id]);
    expect(await row(paid.booking_id)).toMatchObject({ refund_status: "owed", refund_due: 150000 });

    const unpaid = await book({ organiser_email: "u@example.test" });
    await staff("select cancel_booking($1, 'No show')", [unpaid.booking_id]);
    expect((await row(unpaid.booking_id)).refund_status).toBeNull();
  });

  it("cancelling an unverified payment asks the owner to check the bank first", async () => {
    const b = await awaiting();
    await staff("select cancel_booking($1, 'Duplicate')", [b.booking_id]);
    const r = await row(b.booking_id);
    expect(r).toMatchObject({ refund_status: "owed", refund_due: 150000 });
    expect(r.refund_note).toMatch(/never verified/);
  });

  it("a late payment that finds the session full is a refund owed", async () => {
    const late = await book({ guests: 6 });
    await db.query("update bookings set hold_expires_at = now() - interval '5 minutes' where id = $1", [late.booking_id]);
    const day = (await row(late.booking_id)).session_date as string;
    await svc("select create_booking($1)", [JSON.stringify({
      location_id: ids.sallys, experience_id: ids.figurine, package_id: ids.crew, session_date: day,
      session_template_id: ids.noon, guests: 12, organiser_name: "Taker", organiser_email: "t@example.test", terms_accepted: true,
    })]);
    const r = await svc<{ r: { status: string } }>("select submit_payment_proof($1, 'LATE-123456', 'r.pdf') as r", [late.booking_id]);
    expect(r.r.status).toBe("expired_conflict");
    expect(await row(late.booking_id)).toMatchObject({ status: "expired", refund_status: "owed", refund_due: 150000 });
  });

  it("only the owner records the outcome, within the amount owed", async () => {
    const b = await confirmed();
    await staff("select cancel_booking($1, 'x')", [b.booking_id]);
    await expect(staff("select record_refund($1, 'refunded', 150000)", [b.booking_id])).rejects.toThrow("FORBIDDEN");
    await expect(owner("select record_refund($1, 'refunded', 200000)", [b.booking_id])).rejects.toThrow("AMOUNT_TOO_HIGH");
    await expect(owner("select record_refund($1, 'not_refunded')", [b.booking_id])).rejects.toThrow("NOTE_REQUIRED");
    await owner("select record_refund($1, 'refunded', 100000, 'Policy: 2/3 back')", [b.booking_id]);
    expect(await row(b.booking_id)).toMatchObject({ refund_status: "refunded", refund_amount: 100000, refund_by: ownerId });
    await expect(owner("select record_refund($1, 'refunded', 1)", [b.booking_id])).rejects.toThrow("INVALID_STATE");
  });
});

describe("daily reconciliation", () => {
  it("lists the day's approvals and refunds with who did them; owner only", async () => {
    const a = await confirmed();
    const c = await confirmed();
    await staff("select cancel_booking($1, 'x')", [c.booking_id]);
    await owner("select record_refund($1, 'refunded', 150000)", [c.booking_id]);
    const r = await owner<{ r: { money_in: { label: string; amount: number; approved_by: string }[]; money_out: { amount: number; by: string }[] } }>(
      "select admin_reconciliation(lagos_today()) as r");
    expect(r.r.money_in.map((x) => x.label).sort()).toEqual([a.reference, c.reference].sort());
    expect(r.r.money_in[0]).toMatchObject({ amount: 150000, approved_by: "Sade Staff" });
    expect(r.r.money_out).toEqual([expect.objectContaining({ amount: 150000, by: "Olu Owner" })]);
    await expect(staff("select admin_reconciliation(lagos_today())")).rejects.toThrow("FORBIDDEN");
  });
});

describe("bank detail changes", () => {
  it("alerts every owner and the old and new team inboxes, and shows a banner", async () => {
    await db.exec("update settings set enquiries_email = 'team@example.test', bank_name = 'Old Bank', bank_account_name = 'Art I Do', bank_account_number = '0123456789'");
    await db.exec("delete from notifications");
    await asRole(db, "authenticated", ownerId, (tx) =>
      tx.query("update settings set bank_account_number = '9876543210', enquiries_email = 'new@example.test' where id = 1"));
    const r = await db.query<{ recipient: string; payload: Record<string, string> }>(
      "select recipient, payload from notifications where template = 'team_bank_details_changed' order by recipient");
    expect(r.rows.map((x) => x.recipient)).toEqual(["new@example.test", "owner@example.test", "team@example.test"]);
    expect(r.rows[0].payload).toMatchObject({ changed_by: "Olu Owner", old_last4: "6789", new_last4: "3210" });
    expect(JSON.stringify(r.rows[0].payload)).not.toContain("9876543210"); // never the full number

    const notice = await staff<{ n: { changed_by: string } }>("select bank_change_notice() as n");
    expect(notice.n.changed_by).toBe("Olu Owner");
  });

  it("stays quiet when other settings change", async () => {
    await db.exec("delete from notifications");
    await db.exec("update settings set phone = '08000000000'");
    expect((await one<{ n: number }>("select count(*)::int n from notifications")).n).toBe(0);
  });
});

describe("overdue verification", () => {
  it("flags receipts waiting 12+ hours and nudges the team once", async () => {
    const b = await awaiting();
    expect((await staff<{ r: { verification_overdue: number } }>("select admin_overview() as r")).r.verification_overdue).toBe(0);
    await db.query("update payments set submitted_at = now() - interval '13 hours' where booking_id = $1", [b.booking_id]);
    expect((await staff<{ r: { verification_overdue: number } }>("select admin_overview() as r")).r.verification_overdue).toBe(1);
    await svc("select queue_reminders()");
    await svc("select queue_reminders()");
    expect((await one<{ n: number }>("select count(*)::int n from notifications where template = 'team_payment_overdue'")).n).toBe(1);
  });

  it("flags a receipt whose session starts within 24 hours", async () => {
    const b = await awaiting();
    await db.query("update bookings set starts_at = now() + interval '20 hours', ends_at = now() + interval '22 hours' where id = $1", [b.booking_id]);
    const r = await checks<{ overdue: boolean }>([b.booking_id]);
    expect(r[0].overdue).toBe(true);
    // Not staff: nothing.
    const outsider = await asRole(db, "authenticated", "00000000-0000-0000-0000-0000000000ff", (tx) =>
      tx.query("select * from payment_checks($1)", [[b.booking_id]]));
    expect(outsider.rows).toHaveLength(0);
  });
});

describe("staff guest corrections", () => {
  async function withGuests() {
    const b = await confirmed();
    const code = (await row(b.booking_id)).group_code as string;
    for (const email of ["one@example.test", "two@example.test"]) {
      await svc("select register_guest($1, $2)", [code, JSON.stringify({ full_name: "Guest " + email, email, age_range: "18_plus" })]);
    }
    const g = await db.query<{ id: string; email: string }>("select id, email from guest_registrations order by email");
    return { b, one: g.rows[0], two: g.rows[1] };
  }
  const edit = (email: string) => JSON.stringify({ full_name: "Fixed Name", email, age_range: "18_plus", allergies: ["nuts"] });

  it("staff can correct a typo but not reuse another guest's email", async () => {
    const { one: g1, two } = await withGuests();
    await staff("select staff_update_guest($1, $2)", [g1.id, edit("ONE.fixed@example.test")]);
    expect(await one("select full_name, email, allergies from guest_registrations where id = $1", [g1.id]))
      .toMatchObject({ full_name: "Fixed Name", email: "one.fixed@example.test", allergies: ["nuts"] });
    await expect(staff("select staff_update_guest($1, $2)", [g1.id, edit(two.email)])).rejects.toThrow("ALREADY_REGISTERED");
  });

  it("removing needs a reason, frees the place and is logged", async () => {
    const { b, one: g1 } = await withGuests();
    await expect(staff("select staff_remove_guest($1, '')", [g1.id])).rejects.toThrow("REASON_REQUIRED");
    await staff("select staff_remove_guest($1, 'Not in this group')", [g1.id]);
    expect((await one<{ n: number }>("select count(*)::int n from guest_registrations where booking_id = $1", [b.booking_id])).n).toBe(1);
    const ev = await one<{ data: { reason: string } }>("select data from booking_events where booking_id = $1 and kind = 'guest_removed'", [b.booking_id]);
    expect(ev.data.reason).toContain("Not in this group");
  });
});

describe("locked down", () => {
  it("anonymous users can't call any of the new functions", async () => {
    const b = await awaiting();
    for (const sql of [
      "select submit_payment_proof($1, 'X', 'y', null)",
      "select approve_payment($1, 1)",
      "select record_refund($1, 'refunded', 1)",
      "select staff_remove_guest($1, 'x')",
    ]) {
      await expect(anon(sql, [b.booking_id])).rejects.toThrow(/permission denied/);
    }
    await expect(anon("select queue_reminders()")).rejects.toThrow(/permission denied/);
    await expect(anon("select admin_reconciliation(current_date)")).rejects.toThrow(/permission denied/);
  });
});
