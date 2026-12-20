import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asRole, createTestDb } from "./harness";

type Q = Pick<PGlite, "query" | "exec">;

let db: PGlite;
const ownerId = "00000000-0000-0000-0000-0000000000a1";
const staffId = "00000000-0000-0000-0000-0000000000b2";

const ids: Record<string, string> = {};
let day: string; // a date 7 days ahead (Lagos)

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = [], q: Q = db): Promise<T> {
  return (await q.query<T>(sql, params)).rows[0];
}

/** Call a function as the Next.js server does (service role). */
async function svc<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return asRole(db, "service_role", null, (tx) => one<T>(sql, params, tx));
}
async function staff<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return asRole(db, "authenticated", staffId, (tx) => one<T>(sql, params, tx));
}

function bookingPayload(over: Record<string, unknown> = {}) {
  return {
    location_id: ids.sallys,
    experience_id: ids.figurine,
    package_id: ids.crew,
    session_date: day,
    session_template_id: ids.noon,
    guests: 6,
    has_under_18: false,
    organiser_name: "Ada Obi",
    organiser_email: "ada@example.test",
    allergies: ["nuts"],
    dietary: [],
    addons: [],
    terms_accepted: true,
    ...over,
  };
}

async function book(over: Record<string, unknown> = {}) {
  const r = await svc<{ b: { booking_id: string; reference: string; access_token: string; total: number } }>(
    "select create_booking($1) as b",
    [JSON.stringify(bookingPayload(over))],
  );
  return r.b;
}

async function status(id: string) {
  return (await one<{ status: string }>("select status from bookings where id = $1", [id])).status;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into auth.users (id) values ('${ownerId}'), ('${staffId}');
    insert into staff (user_id, full_name, role) values ('${ownerId}', 'Owner', 'owner'), ('${staffId}', 'Staff', 'staff');
    update experiences set price_per_person = 25000 where slug = 'figurine-painting';
    update location_experiences set price_per_person = null; -- tests price by the experience
    update packages set adjustment_percent = -10 where code = 'crew';
    -- Most tests use Sally's as a plain 12-place venue with all four sessions;
    -- its real rules (10 places, 18+, no 9 PM) are tested on their own below.
    update locations set default_capacity = 12, adults_only = false where slug = 'sallys-fine-wines-and-spirits';
    delete from location_weekly_closures;
    update addons set price = 15000, active = true where name like 'Celebration%';
    update addons set price = 3000, active = true where name like 'Gift box%';
  `);
  const r = await db.query<{ k: string; id: string }>(`
    select 'sallys' k, id from locations where slug = 'sallys-fine-wines-and-spirits' union all
    select 'romeos', id from locations where slug = 'romeos-house' union all
    select 'studio', id from locations where slug = 'art-i-do-studio' union all
    select 'figurine', id from experiences where slug = 'figurine-painting' union all
    select 'splatter', id from experiences where slug = 'the-splatter-room' union all
    select 'duo', id from packages where code = 'duo' union all
    select 'crew', id from packages where code = 'crew' union all
    select 'squad', id from packages where code = 'squad' union all
    select 'noon', id from session_templates where start_time = '12:00' union all
    select 'three', id from session_templates where start_time = '15:00' union all
    select 'seven', id from session_templates where start_time = '18:00' union all
    select 'nine', id from session_templates where start_time = '21:00' union all
    select 'classic', id from character_sets where name = 'Classic' union all
    select 'decor', id from addons where name like 'Celebration%' union all
    select 'giftbox', id from addons where name like 'Gift box%'`);
  for (const row of r.rows) ids[row.k] = row.id;
  day = (await one<{ d: string }>("select (lagos_today() + 7)::text as d")).d;
}, 60_000);

beforeEach(async () => {
  await db.exec("delete from guest_registrations; delete from payments; delete from bookings; delete from blocked_slots;");
});

describe("availability", () => {
  it("lists only studios with a bookable experience and open sessions", async () => {
    const { rows } = await db.query<{ id: string }>("select bookable_location_ids() as id");
    // Romeo's House has closed; the studio opens with the Splatter Room's own room.
    expect(rows.map((r) => r.id).sort()).toEqual([ids.sallys, ids.studio].sort());
  });

  it("shows evening sessions as 18+ for groups with under-18s", async () => {
    const { rows } = await db.query<{ label: string; state: string }>(
      "select label, state from get_availability($1, $2::date, $2::date, 6, true)",
      [ids.sallys, day],
    );
    expect(rows.map((r) => r.state)).toEqual(["available", "available", "adults_only", "adults_only"]);
  });

  it("marks sessions limited, too small and sold out by remaining places", async () => {
    await book({ guests: 9 });
    const avail = async (guests: number) =>
      (await one<{ state: string; remaining: number }>(
        "select state, remaining from get_availability($1, $2::date, $2::date, $3, false) where session_template_id = $4",
        [ids.sallys, day, guests, ids.noon],
      ));
    expect(await avail(2)).toEqual({ state: "limited", remaining: 3 });
    expect(await avail(6)).toEqual({ state: "too_small", remaining: 3 });
    await book({ package_id: ids.duo, guests: 2, organiser_email: "b@example.test" });
    await expect(book({ package_id: ids.duo, guests: 2, organiser_email: "c@example.test" })).rejects.toThrow("SLOT_FULL");
  });

  it("closes blocked slots and whole days", async () => {
    await db.query("insert into blocked_slots (location_id, blocked_date) values ($1, $2)", [ids.sallys, day]);
    const { rows } = await db.query<{ state: string }>(
      "select state from get_availability($1, $2::date, $2::date, 2, false)", [ids.sallys, day]);
    expect(rows.every((r) => r.state === "closed")).toBe(true);
    await expect(book()).rejects.toThrow("SLOT_CLOSED");
  });
});

describe("create_booking rules", () => {
  it("keeps The Duo at exactly 2 and The Crew between 6 and 12", async () => {
    for (const [pkg, guests] of [["duo", 1], ["duo", 3], ["crew", 5], ["crew", 13]] as const) {
      await expect(book({ package_id: ids[pkg], guests }), `${pkg} ${guests}`).rejects.toThrow("INVALID_GUESTS");
    }
    await expect(book({ package_id: ids.duo, guests: 2 })).resolves.toBeTruthy();
  });

  it("refuses evening sessions for groups with under-18s", async () => {
    await expect(
      book({ session_template_id: ids.seven, has_under_18: true, under_18_count: 2, under_18_ages: "9 and 14" }),
    ).rejects.toThrow("ADULTS_ONLY");
    await expect(
      book({ session_template_id: ids.three, has_under_18: true, under_18_count: 2, under_18_ages: "9 and 14" }),
    ).resolves.toBeTruthy();
  });

  it("prices on the server: guests × adjusted price + add-ons", async () => {
    const b = await book({
      guests: 8,
      addons: [{ addon_id: ids.decor }, { addon_id: ids.giftbox }],
    });
    // 25,000 − 10% = 22,500 × 8 = 180,000; decor 15,000 per booking; gift box 3,000 × 8 = 24,000
    expect(b.total).toBe(219_000);
    const lines = await db.query("select name, quantity, line_total from booking_addons order by line_total");
    expect(lines.rows).toHaveLength(2);
  });

  it("won't book a closed venue", async () => {
    await expect(book({ location_id: ids.romeos })).rejects.toThrow("LOCATION_UNAVAILABLE");
  });

  it("prices by venue: the venue's own price wins over the experience's", async () => {
    await db.exec("update location_experiences set price_per_person = 30000 where location_id = '" + ids.sallys + "'");
    try {
      const b = await book({ package_id: ids.duo, guests: 2 });
      expect(b.total).toBe(60000);
      const s = await book({ location_id: ids.studio, experience_id: ids.splatter, package_id: ids.duo, guests: 2 });
      expect(s.total).toBe(120000); // Splatter Room ₦60,000 × 2
    } finally {
      await db.exec("update location_experiences set price_per_person = null");
    }
  });

  it("the Splatter Room has its own room of 5, apart from the studio's figurine places", async () => {
    await db.exec("update locations set default_capacity = 10 where id = '" + ids.studio + "'");
    try {
      const splatter = { location_id: ids.studio, experience_id: ids.splatter, package_id: ids.duo, guests: 2 };
      await book(splatter);
      await book({ ...splatter, organiser_email: "b@example.test" });
      await expect(book({ ...splatter, organiser_email: "c@example.test" })).rejects.toThrow("SLOT_FULL");
      // A Crew of 6 can't fit the room at all.
      const avail = await one<{ state: string; remaining: number }>(
        "select state, remaining from get_availability($1, $2::date, $2::date, 6, false, $3) where session_template_id = $4",
        [ids.studio, day, ids.splatter, ids.noon]);
      expect(avail).toEqual({ state: "too_small", remaining: 1 });
      // Figurine Painting at the studio still has all 10 places.
      const fig = await one<{ remaining: number }>(
        "select remaining from get_availability($1, $2::date, $2::date, 1, false, $3) where session_template_id = $4",
        [ids.studio, day, ids.figurine, ids.noon]);
      expect(fig.remaining).toBe(10);
      await book({ location_id: ids.studio, guests: 10, organiser_email: "d@example.test" });
      // The whole venue: 10 shared + 5 room, 14 booked.
      const venue = await one<{ cap: number; used: number }>(
        "select slot_capacity($1, $2::date, $3) as cap, slot_used($1, $2::date, $3) as used", [ids.studio, day, ids.noon]);
      expect(venue).toEqual({ cap: 15, used: 14 });
      expect((await one<{ n: number }>("select experience_max_capacity($1, $2) as n", [ids.studio, ids.splatter])).n).toBe(5);
    } finally {
      await db.exec("update locations set default_capacity = 12 where id = '" + ids.studio + "'");
    }
  });

  it("an adults-only venue refuses under-18s at every session", async () => {
    await db.exec("update locations set adults_only = true where id = '" + ids.sallys + "'");
    try {
      const { rows } = await db.query<{ state: string; open_to_under_18: boolean }>(
        "select state, open_to_under_18 from get_availability($1, $2::date, $2::date, 6, true)", [ids.sallys, day]);
      expect(rows.every((r) => r.state === "adults_only" && !r.open_to_under_18)).toBe(true);
      await expect(
        book({ session_template_id: ids.noon, has_under_18: true, under_18_count: 1, under_18_ages: "9" }),
      ).rejects.toThrow("ADULTS_ONLY");
      await expect(book()).resolves.toBeTruthy();
    } finally {
      await db.exec("update locations set adults_only = false where id = '" + ids.sallys + "'");
    }
  });

  it("a weekly closure hides a session (Sally's has no 9 PM)", async () => {
    await db.exec(`insert into location_weekly_closures (location_id, weekday, session_template_id)
      select '${ids.sallys}', d, '${ids.nine}' from generate_series(1, 7) d`);
    try {
      const { rows } = await db.query<{ start_time: string }>(
        "select start_time::text from get_availability($1, $2::date, $2::date, 2, false)", [ids.sallys, day]);
      expect(rows.map((r) => r.start_time)).toEqual(["12:00:00", "15:00:00", "18:00:00"]);
      await expect(book({ session_template_id: ids.nine })).rejects.toThrow("SLOT_CLOSED");
    } finally {
      await db.exec("delete from location_weekly_closures");
    }
  });

  it("The Squad is exactly 4 and only for the Splatter Room; The Crew is not", async () => {
    const splatter = { location_id: ids.studio, experience_id: ids.splatter };
    await expect(book({ ...splatter, package_id: ids.squad, guests: 4 })).resolves.toBeTruthy();
    await expect(book({ ...splatter, package_id: ids.squad, guests: 3, organiser_email: "b@example.test" })).rejects.toThrow("INVALID_GUESTS");
    await expect(book({ package_id: ids.squad, guests: 4, organiser_email: "c@example.test" })).rejects.toThrow("INVALID_PACKAGE");
    await expect(book({ ...splatter, package_id: ids.crew, guests: 6, organiser_email: "d@example.test" })).rejects.toThrow("INVALID_PACKAGE");
  });

  it("is not callable by the public directly", async () => {
    await expect(
      asRole(db, "anon", null, (tx) => tx.query("select create_booking($1)", [JSON.stringify(bookingPayload())])),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("payment lifecycle", () => {
  it("uploading proof moves to Awaiting Verification and never confirms", async () => {
    const b = await book();
    const r = await svc<{ r: { status: string } }>(
      "select submit_payment_proof($1, 'TRF-123', 'receipts/x.pdf') as r", [b.booking_id]);
    expect(r.r.status).toBe("awaiting_verification");
    expect(await status(b.booking_id)).toBe("awaiting_verification");
    expect((await one<{ group_code: string | null }>("select group_code from bookings where id = $1", [b.booking_id])).group_code).toBeNull();
  });

  it("approval confirms and issues a group code; rejection returns to Pending Payment with the reason", async () => {
    const b = await book();
    await svc("select submit_payment_proof($1, 'TRF-1', 'r.pdf')", [b.booking_id]);
    await staff("select reject_payment($1, 'Amount did not match')", [b.booking_id]);
    expect(await status(b.booking_id)).toBe("pending_payment");
    const n = await one<{ n: number }>(
      "select count(*)::int n from notifications where booking_id = $1 and template = 'payment_rejected' and payload->>'reason' = 'Amount did not match'",
      [b.booking_id]);
    expect(n.n).toBe(1);

    await svc("select submit_payment_proof($1, 'TRF-2', 'r2.pdf')", [b.booking_id]);
    const ok = await staff<{ r: { group_code: string } }>("select approve_payment($1, (select total from bookings where id = $1)) as r", [b.booking_id]);
    expect(ok.r.group_code).toMatch(/^ART-[A-Z2-9]{6}$/);
    expect(await status(b.booking_id)).toBe("confirmed");
  });

  it("expires unpaid holds and releases the places", async () => {
    const b = await book({ guests: 12 });
    await expect(book({ package_id: ids.duo, guests: 2, organiser_email: "x@example.test" })).rejects.toThrow("SLOT_FULL");
    await db.query("update bookings set hold_expires_at = now() - interval '1 minute' where id = $1", [b.booking_id]);
    // Places reappear even before the job runs…
    await expect(book({ package_id: ids.duo, guests: 2, organiser_email: "x@example.test" })).resolves.toBeTruthy();
    // …and the job marks it expired.
    expect((await svc<{ n: number }>("select expire_holds() as n")).n).toBe(1);
    expect(await status(b.booking_id)).toBe("expired");
  });

  it("accepts late proof only if the places are still free (D4)", async () => {
    const late = await book({ guests: 6 });
    await db.query("update bookings set hold_expires_at = now() - interval '5 minutes' where id = $1", [late.booking_id]);
    await svc("select expire_holds()");
    const r1 = await svc<{ r: { status: string } }>("select submit_payment_proof($1, 'T', 'r') as r", [late.booking_id]);
    expect(r1.r.status).toBe("awaiting_verification");

    const late2 = await book({ guests: 6, organiser_email: "l2@example.test" });
    await db.query("update bookings set hold_expires_at = now() - interval '5 minutes' where id = $1", [late2.booking_id]);
    await book({ guests: 6, organiser_email: "taker@example.test" }); // takes the last 6 places
    const r2 = await svc<{ r: { status: string } }>("select submit_payment_proof($1, 'T', 'r') as r", [late2.booking_id]);
    expect(r2.r.status).toBe("expired_conflict");
  });

  it("only staff can approve", async () => {
    const b = await book();
    await svc("select submit_payment_proof($1, 'T', 'r')", [b.booking_id]);
    await expect(
      asRole(db, "authenticated", "00000000-0000-0000-0000-0000000000ff", (tx) =>
        tx.query("select approve_payment($1, (select total from bookings where id = $1))", [b.booking_id])),
    ).rejects.toThrow("FORBIDDEN");
  });
});

describe("guest registration", () => {
  async function confirmed(guests = 6) {
    const b = await book({ guests });
    await svc("select submit_payment_proof($1, 'T', 'r')", [b.booking_id]);
    const r = await staff<{ r: { group_code: string } }>("select approve_payment($1, (select total from bookings where id = $1)) as r", [b.booking_id]);
    return { ...b, code: r.r.group_code };
  }
  const register = (code: string, email: string, age = "18_plus") =>
    svc("select register_guest($1, $2) as r", [code, JSON.stringify({ full_name: "Guest " + email, email, age_range: age })]);

  it("registers up to the paid count and not one more", async () => {
    const b = await confirmed(6);
    for (let i = 1; i <= 6; i++) await register(b.code, `g${i}@example.test`);
    await expect(register(b.code, "g7@example.test")).rejects.toThrow("BOOKING_FULL");
  });

  it("allows one registration per email and requires an age range", async () => {
    const b = await confirmed();
    await register(b.code, "same@example.test");
    await expect(register(b.code, "SAME@example.test")).rejects.toThrow("ALREADY_REGISTERED");
    await expect(register(b.code, "noage@example.test", "")).rejects.toThrow("AGE_REQUIRED");
  });

  it("flags the organiser's own registration", async () => {
    const b = await confirmed();
    await register(b.code, "ada@example.test");
    expect((await one<{ is_organiser: boolean }>("select is_organiser from guest_registrations")).is_organiser).toBe(true);
  });

  it("rejects codes of unconfirmed or cancelled bookings", async () => {
    const b = await confirmed();
    await staff("select cancel_booking($1, 'Test')", [b.booking_id]);
    const r = await svc<{ r: { ok: boolean; reason: string } }>("select lookup_group_code($1) as r", [b.code]);
    expect(r.r).toEqual({ ok: false, reason: "inactive" });
    await expect(register(b.code, "late@example.test")).rejects.toThrow("CODE_INACTIVE");
  });
});

describe("characters", () => {
  it("deals distinct characters numbered 1..N", async () => {
    await staff("select deal_characters($1, $2::date, $3, $4, 12)", [ids.sallys, day, ids.noon, ids.classic]);
    const r = await one<{ n: number; nums: number; chars: number; maxn: number }>(
      "select count(*)::int n, count(distinct number)::int nums, count(distinct character_id)::int chars, max(number) maxn from session_characters");
    expect(r).toEqual({ n: 12, nums: 12, chars: 12, maxn: 12 });
  });
});

describe("private events", () => {
  it("quotes with a deposit, tracks payments and blocks the slot on confirmation", async () => {
    const id = (await svc<{ id: string }>("select create_enquiry($1) as id", [JSON.stringify({
      name: "Tolu", email: "tolu@example.test", phone: "0800", event_type: "Birthday", guests: 20,
    })])).id;
    await staff("select send_quote($1, 500000, 50, lagos_today() + 14, 'Deposit secures the date')", [id]);
    await db.query("update enquiries set status = 'accepted' where id = $1", [id]);
    const p1 = await staff<{ r: { status: string } }>("select record_enquiry_payment($1, 250000, 'TRF', null) as r", [id]);
    expect(p1.r.status).toBe("deposit_paid");
    await staff("select confirm_private_event($1, $2, $3::date, $4, false)", [id, ids.sallys, day, ids.seven]);
    const st = await one<{ state: string }>(
      "select state from get_availability($1, $2::date, $2::date, 2, false) where session_template_id = $3",
      [ids.sallys, day, ids.seven]);
    expect(st.state).toBe("closed");
  });
});
