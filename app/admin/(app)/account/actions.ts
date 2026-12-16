"use server";

import { requireStaff } from "@/lib/server/staff";
import { serverClient } from "@/lib/supabase/server";
import { str, type ActionResult } from "@/lib/server/admin";

export async function changePassword(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const me = await requireStaff();
  const current = str(f, "current"), next = str(f, "next");
  if (next.length < 12) return { ok: false, message: "Use at least 12 characters." };
  if (next !== str(f, "confirm")) return { ok: false, message: "The new passwords don't match." };
  const sb = await serverClient();
  const { error: authErr } = await sb.auth.signInWithPassword({ email: me.email, password: current });
  if (authErr) return { ok: false, message: "Your current password isn't right." };
  const { error } = await sb.auth.updateUser({ password: next });
  return error ? { ok: false, message: "Couldn't change the password. Try again." } : { ok: true, message: "Password changed." };
}
