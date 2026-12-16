"use server";

import { redirect } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";
import { allow } from "@/lib/server/rate-limit";

export async function signIn(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/admin");
  if (!email || !password) return { error: "Enter your email and password." };
  if (!(await allow("admin-login", 10, 900))) return { error: "Too many attempts. Wait 15 minutes and try again." };

  const sb = await serverClient();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "That email and password don't match a staff account." };
  const { data: staff } = await sb.from("staff").select("active").eq("user_id", data.user.id).maybeSingle();
  if (!staff?.active) {
    await sb.auth.signOut();
    return { error: "This account doesn't have dashboard access." };
  }
  redirect(next.startsWith("/admin") ? next : "/admin");
}

export async function signOut() {
  const sb = await serverClient();
  await sb.auth.signOut();
  redirect("/admin/login");
}
