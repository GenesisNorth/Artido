import "server-only";
import { redirect } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";

export type StaffMember = { userId: string; email: string; fullName: string; role: "staff" | "owner" };

/** The signed-in, active staff member, or a redirect to the login page. */
export async function requireStaff(): Promise<StaffMember> {
  const sb = await serverClient();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) redirect("/admin/login");
  const { data: staff } = await sb.from("staff").select("full_name, role, active").eq("user_id", auth.user.id).maybeSingle();
  if (!staff?.active) redirect("/admin/login?error=not_staff");
  return { userId: auth.user.id, email: auth.user.email ?? "", fullName: staff.full_name, role: staff.role };
}

export async function requireOwner(): Promise<StaffMember> {
  const me = await requireStaff();
  if (me.role !== "owner") redirect("/admin?error=owner_only");
  return me;
}
