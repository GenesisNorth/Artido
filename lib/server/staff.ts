import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";

export type StaffMember = { userId: string; email: string; fullName: string; role: "staff" | "owner" };

/**
 * The signed-in, active staff member, or a redirect to the login page.
 *
 * Fast path: getClaims() verifies the session token's signature locally (no
 * trip to the Auth server when the project uses asymmetric signing keys), and
 * React cache() means the layout and the page share one lookup per request.
 * The database still checks the token and staff role on every query (RLS).
 */
export const requireStaff = cache(async (): Promise<StaffMember> => {
  const sb = await serverClient();
  const { data } = await sb.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/admin/login");
  const { data: staff } = await sb.from("staff").select("full_name, role, active").eq("user_id", claims.sub).maybeSingle();
  if (!staff?.active) redirect("/admin/login?error=not_staff");
  return { userId: claims.sub, email: typeof claims.email === "string" ? claims.email : "", fullName: staff.full_name, role: staff.role };
});

export async function requireOwner(): Promise<StaffMember> {
  const me = await requireStaff();
  if (me.role !== "owner") redirect("/admin?error=owner_only");
  return me;
}
