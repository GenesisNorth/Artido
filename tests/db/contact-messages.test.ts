import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asRole, createTestDb } from "./harness";

type Q = Pick<PGlite, "query" | "exec">;
let db: PGlite;
const staffId = "00000000-0000-0000-0000-0000000000c3";

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = [], q: Q = db): Promise<T> {
  return (await q.query<T>(sql, params)).rows[0];
}
const svc = <T = Record<string, unknown>,>(sql: string, p: unknown[] = []) => asRole(db, "service_role", null, (tx) => one<T>(sql, p, tx));
const staff = <T = Record<string, unknown>,>(sql: string, p: unknown[] = []) => asRole(db, "authenticated", staffId, (tx) => one<T>(sql, p, tx));
const anon = (sql: string, p: unknown[] = []) => asRole(db, "anon", null, (tx) => one(sql, p, tx));

const send = (p: Record<string, unknown>) =>
  svc<{ id: string }>("select create_contact_message($1) as id", [JSON.stringify({
    name: "Ada Obi", email: "Ada@Example.test", topic: "general", message: "Do you have parking at Sally's?", ...p,
  })]);

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${staffId}', 'staff@example.test');
    insert into staff (user_id, full_name, role) values ('${staffId}', 'Sade Staff', 'staff');`);
}, 60_000);

beforeEach(async () => {
  await db.exec("delete from notifications; delete from contact_messages;");
});

describe("contact messages", () => {
  it("saves the message, emails the team and acknowledges the sender", async () => {
    const { id } = await send({ topic: "booking", booking_reference: " aido-abcde " });
    const m = await one<{ email: string; topic: string; booking_reference: string; status: string }>(
      "select email::text, topic, booking_reference, status from contact_messages where id = $1", [id]);
    expect(m).toEqual({ email: "ada@example.test", topic: "booking", booking_reference: "AIDO-ABCDE", status: "new" });

    const sent = (await db.query<{ template: string; recipient: string }>(
      "select template, recipient from notifications order by template")).rows;
    expect(sent.map((n) => n.template)).toEqual(["contact_received", "team_contact_message"]);
    expect(sent[0].recipient).toBe("ada@example.test");
  });

  it("rejects incomplete messages with a friendly reason", async () => {
    await expect(send({ email: "not-an-email" })).rejects.toThrow("INVALID_EMAIL");
    await expect(send({ message: "Hi" })).rejects.toThrow("MESSAGE_TOO_SHORT");
    await expect(send({ topic: "spam" })).rejects.toThrow("INVALID_TOPIC");
  });

  it("is private: the public can neither send directly nor read", async () => {
    await expect(anon("select create_contact_message('{}'::jsonb)")).rejects.toThrow(/permission denied/);
    await send({});
    expect((await asRole(db, "anon", null, (tx) => tx.query("select * from contact_messages"))).rows).toHaveLength(0);
  });

  it("lets staff read messages and mark them handled", async () => {
    const { id } = await send({});
    expect(await staff<{ n: number }>("select count(*)::int as n from contact_messages")).toEqual({ n: 1 });
    await staff("select set_contact_message_status($1, 'handled')", [id]);
    const m = await one<{ status: string; handled_by: string; handled: boolean }>(
      "select status, handled_by::text, handled_at is not null as handled from contact_messages where id = $1", [id]);
    expect(m).toEqual({ status: "handled", handled_by: staffId, handled: true });
    await expect(anon("select set_contact_message_status($1, 'new')", [id])).rejects.toThrow(/permission denied/);
  });
});
