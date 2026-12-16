// LOCAL DEVELOPMENT ONLY: applies supabase/dev-data.sql and creates an owner
// and a staff login. Usage: node --env-file=.env.local scripts/dev-setup.mjs
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";

const { DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!DATABASE_URL?.includes("127.0.0.1") && !DATABASE_URL?.includes("localhost")) {
  console.error("Refusing to run: DATABASE_URL is not a local database.");
  process.exit(1);
}

const sql = postgres(DATABASE_URL);
await sql.unsafe(readFileSync(new URL("../supabase/dev-data.sql", import.meta.url), "utf8"));

const admin = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
for (const [email, name, role] of [
  ["owner@artido.local", "Dev Owner", "owner"],
  ["staff@artido.local", "Dev Staff", "staff"],
]) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: "artido-dev-123", email_confirm: true });
  const id = data?.user?.id ?? (await sql`select id from auth.users where email = ${email}`)[0]?.id;
  if (!id) throw error;
  await sql`insert into public.staff (user_id, full_name, role) values (${id}, ${name}, ${role})
            on conflict (user_id) do update set role = excluded.role`;
  console.log(`${role}: ${email} / artido-dev-123`);
}
await sql.end();
