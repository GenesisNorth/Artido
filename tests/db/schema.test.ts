import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asRole, createTestDb } from "./harness";

let db: PGlite;
const ownerId = "00000000-0000-0000-0000-0000000000a1";
const staffId = "00000000-0000-0000-0000-0000000000b2";
const strangerId = "00000000-0000-0000-0000-0000000000c3";

const count = async (sql: string, tx: Pick<PGlite, "query"> = db) =>
  Number((await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`)).rows[0].n);

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into auth.users (id, email) values
      ('${ownerId}', 'owner@example.test'),
      ('${staffId}', 'staff@example.test'),
      ('${strangerId}', 'stranger@example.test');
    insert into public.staff (user_id, full_name, role) values
      ('${ownerId}', 'Owner', 'owner'),
      ('${staffId}', 'Staff', 'staff');
  `);
}, 60_000);

describe("seed", () => {
  it("has Sally's and the Art I Do Studio open, and Romeo's House closed", async () => {
    const { rows } = await db.query<{ slug: string; status: string }>(
      "select slug, status from locations order by sort_order",
    );
    expect(rows).toEqual([
      { slug: "romeos-house", status: "inactive" },
      { slug: "sallys-fine-wines-and-spirits", status: "active" },
      { slug: "art-i-do-studio", status: "active" },
    ]);
  });

  it("offers Figurine Painting at every venue and the Splatter Room, in its own room of 5, at the studio", async () => {
    const { rows } = await db.query<{ location: string; experience: string; price: number; room: number | null }>(`
      select l.slug as location, e.slug as experience, venue_price(l.id, e.id) as price, le.capacity as room
      from location_experiences le
      join locations l on l.id = le.location_id
      join experiences e on e.id = le.experience_id
      order by l.sort_order, e.sort_order`);
    expect(rows).toEqual([
      { location: "romeos-house", experience: "figurine-painting", price: 100000, room: null },
      { location: "sallys-fine-wines-and-spirits", experience: "figurine-painting", price: 80000, room: null },
      { location: "art-i-do-studio", experience: "figurine-painting", price: 100000, room: null },
      { location: "art-i-do-studio", experience: "the-splatter-room", price: 60000, room: 5 },
    ]);
  });

  it("has four sessions, daytime open to under-18s", async () => {
    const { rows } = await db.query<{ start_time: string; open_to_under_18: boolean }>(
      "select start_time::text, open_to_under_18 from session_templates order by start_time",
    );
    expect(rows).toEqual([
      { start_time: "12:00:00", open_to_under_18: true },
      { start_time: "15:00:00", open_to_under_18: true },
      { start_time: "18:00:00", open_to_under_18: false },
      { start_time: "21:00:00", open_to_under_18: false },
    ]);
  });

  it("has Duo = 2 (all), Squad = 4 (Splatter Room), Crew = 6–12 (Figurine Painting), no discounts", async () => {
    const { rows } = await db.query(`
      select p.code, p.min_guests, p.max_guests, p.adjustment_percent,
             array(select e.slug from experiences e where e.id = any (p.experience_ids) order by e.slug) as for_experiences
      from packages p order by p.sort_order`);
    expect(rows).toEqual([
      { code: "duo", min_guests: 2, max_guests: 2, adjustment_percent: 0, for_experiences: [] },
      { code: "squad", min_guests: 4, max_guests: 4, adjustment_percent: 0, for_experiences: ["the-splatter-room"] },
      { code: "crew", min_guests: 6, max_guests: 12, adjustment_percent: 0, for_experiences: ["figurine-painting"] },
    ]);
  });

  it("Sally's: 10 a session, 18+, no 9 PM session; the Studio takes 12", async () => {
    const { rows } = await db.query(`
      select l.slug, l.default_capacity, l.adults_only,
             (select count(*)::int from location_weekly_closures w where w.location_id = l.id) as weekly_closures
      from locations l where l.status = 'active' order by l.slug`);
    expect(rows).toEqual([
      { slug: "art-i-do-studio", default_capacity: 12, adults_only: false, weekly_closures: 0 },
      { slug: "sallys-fine-wines-and-spirits", default_capacity: 10, adults_only: true, weekly_closures: 7 },
    ]);
  });

  it("seeds at least 24 characters and three sets", async () => {
    expect(await count("select 1 from characters where active")).toBeGreaterThanOrEqual(24);
    const { rows } = await db.query<{ name: string; n: number }>(`
      select s.name, count(*)::int as n from character_sets s
      join character_set_items i on i.set_id = s.id group by s.name order by s.name`);
    expect(rows).toEqual([
      { name: "Christmas", n: 12 },
      { name: "Classic", n: 26 },
      { name: "Corporate-friendly", n: 16 },
    ]);
  });

  it("never invents contact or bank details", async () => {
    const { rows } = await db.query(
      "select phone, whatsapp, bank_account_name, bank_name, bank_account_number, hold_minutes from settings",
    );
    // The phone/WhatsApp line was supplied by Art I Do; bank details have not been.
    expect(rows[0]).toEqual({
      phone: "+234 911 715 9677", whatsapp: "2349117159677", bank_account_name: null,
      bank_name: null, bank_account_number: null, hold_minutes: 30,
    });
  });

  it("covers every FAQ category and publishes the policies", async () => {
    expect(await count("select distinct category from faq_items")).toBe(4);
    const { rows } = await db.query<{ t: number; c: number; p: number }>(
      "select length(terms_md) t, length(cancellation_md) c, length(privacy_md) p from settings",
    );
    expect(rows[0].t).toBeGreaterThan(500);
    expect(rows[0].c).toBeGreaterThan(300);
    expect(rows[0].p).toBeGreaterThan(500);
  });
});

describe("row-level security", () => {
  it("lets the public read the catalogue but not inactive rows", async () => {
    await db.exec("insert into locations (name, slug, status) values ('Old Venue', 'old-venue', 'inactive')");
    const n = await asRole(db, "anon", null, (tx) => count("select 1 from locations", tx));
    expect(n).toBe(2); // Sally's and the studio; Romeo's House and Old Venue are inactive
  });

  it("hides characters, bookings, guests, payments, enquiries and settings from the public", async () => {
    for (const table of [
      "characters", "character_sets", "session_characters", "bookings", "guest_registrations",
      "payments", "enquiries", "settings", "audit_log", "notifications", "staff",
    ]) {
      const n = await asRole(db, "anon", null, (tx) => count(`select 1 from ${table}`, tx));
      expect(n, table).toBe(0);
    }
  });

  it("hides characters from signed-in users who are not staff", async () => {
    const n = await asRole(db, "authenticated", strangerId, (tx) => count("select 1 from characters", tx));
    expect(n).toBe(0);
  });

  it("exposes public settings without bank details", async () => {
    const { rows } = await asRole(db, "anon", null, (tx) =>
      tx.query<{ s: Record<string, unknown> }>("select get_public_settings() as s"),
    );
    const s = rows[0].s;
    expect(s.enquiries_email).toBe("team@artidostudio.com");
    expect(s.bank_configured).toBe(false);
    expect(Object.keys(s).some((k) => k.startsWith("bank_account"))).toBe(false);
  });

  it("lets staff read characters and edit locations, with an audit record", async () => {
    await asRole(db, "authenticated", staffId, async (tx) => {
      expect(await count("select 1 from characters", tx)).toBeGreaterThanOrEqual(24);
      await tx.exec("update locations set tagline = 'Paint by the sea' where slug = 'romeos-house'");
    });
    const { rows } = await db.query<{ actor_id: string; action: string }>(`
      select actor_id, action from audit_log
      where table_name = 'locations' and after->>'tagline' = 'Paint by the sea'`);
    expect(rows).toEqual([{ actor_id: staffId, action: "UPDATE" }]);
  });

  it("stops staff changing prices and settings; lets the owner", async () => {
    await asRole(db, "authenticated", staffId, async (tx) => {
      await tx.exec("update experiences set price_per_person = 1 where slug = 'figurine-painting'");
      await tx.exec("update settings set phone = '000'");
    });
    let { rows } = await db.query("select price_per_person from experiences where slug = 'figurine-painting'");
    expect(rows[0]).toEqual({ price_per_person: 100000 });
    ({ rows } = await db.query("select phone from settings"));
    expect(rows[0]).toEqual({ phone: "+234 911 715 9677" });

    await asRole(db, "authenticated", ownerId, (tx) =>
      tx.exec("update experiences set price_per_person = 25000 where slug = 'figurine-painting'"),
    );
    ({ rows } = await db.query("select price_per_person from experiences where slug = 'figurine-painting'"));
    expect(rows[0]).toEqual({ price_per_person: 25000 });
  });

  it("lets staff set a venue's room size but only the owner its price", async () => {
    const venuePrice = "update location_experiences set price_per_person = 1 where price_per_person = 80000";
    await expect(asRole(db, "authenticated", staffId, (tx) => tx.exec(venuePrice))).rejects.toThrow("OWNER_ONLY");
    await asRole(db, "authenticated", staffId, (tx) =>
      tx.exec("update location_experiences set capacity = 6 where capacity = 5"));
    await asRole(db, "authenticated", ownerId, (tx) => tx.exec(venuePrice));
    const { rows } = await db.query("select count(*)::int n from location_experiences where price_per_person = 1 or capacity = 6");
    expect(rows[0]).toEqual({ n: 2 });
    await db.exec("update location_experiences set price_per_person = 80000 where price_per_person = 1; update location_experiences set capacity = 5 where capacity = 6");
  });

  it("does not let staff change a booking status directly", async () => {
    await expect(
      asRole(db, "authenticated", staffId, (tx) => tx.exec("update bookings set status = 'confirmed'")),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("constraints", () => {
  it("enforces unique characters and numbers per session", async () => {
    const { rows } = await db.query<{ loc: string; tmpl: string }>(`
      select (select id from locations where slug = 'sallys-fine-wines-and-spirits') loc,
             (select id from session_templates order by start_time limit 1) tmpl`);
    const { loc, tmpl } = rows[0];
    const chars = (await db.query<{ id: string }>("select id from characters order by name limit 2")).rows;
    const insert = (n: number, c: string) =>
      db.query(
        `insert into session_characters (location_id, session_date, session_template_id, number, character_id)
         values ($1, '2027-01-09', $2, $3, $4)`,
        [loc, tmpl, n, c],
      );
    await insert(1, chars[0].id);
    await expect(insert(2, chars[0].id)).rejects.toThrow(/unique/);
    await expect(insert(1, chars[1].id)).rejects.toThrow(/unique/);
  });

  it("refuses to activate an add-on without a price", async () => {
    await expect(db.exec("update addons set active = true where price is null")).rejects.toThrow(/check/);
  });
});
