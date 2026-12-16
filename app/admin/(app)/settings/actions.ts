"use server";

import { z } from "zod";
import { adminAction, bool, int, opt, str, type ActionResult } from "@/lib/server/admin";
import { serviceClient } from "@/lib/supabase/admin";
import { requireOwner } from "@/lib/server/staff";
import { CATALOGUE_TAGS } from "@/lib/data/catalogue";
import { TAGS } from "@/lib/data/site";

const settingsTags = [TAGS.settings, CATALOGUE_TAGS.policies, CATALOGUE_TAGS.availability];

export async function saveContact(_p: ActionResult, f: FormData) {
  const email = str(f, "enquiries_email");
  if (!z.email().safeParse(email).success) return { ok: false, message: "Enter a valid enquiries email." };
  const urls = ["instagram_url", "tiktok_url", "facebook_url", "x_url"];
  for (const u of urls) if (opt(f, u) && !z.url().safeParse(str(f, u)).success) return { ok: false, message: "Social links must be full web addresses (https://…)." };
  const wa = opt(f, "whatsapp")?.replace(/\D/g, "") || null;
  if (wa && !/^234\d{10}$/.test(wa)) return { ok: false, message: "WhatsApp must be a Nigerian number in international format, e.g. 2348012345678." };
  return adminAction({ owner: true, success: "Contact details saved. The site updates straight away.", tags: settingsTags }, (sb) =>
    sb.from("settings").update({ enquiries_email: email, phone: opt(f, "phone"), whatsapp: wa, ...Object.fromEntries(urls.map((u) => [u, opt(f, u)])) }).eq("id", 1));
}

export async function saveBank(_p: ActionResult, f: FormData) {
  const number = str(f, "bank_account_number").replace(/\s/g, "");
  if (number && !/^\d{10}$/.test(number)) return { ok: false, message: "A NUBAN account number has exactly 10 digits." };
  const name = opt(f, "bank_account_name"), bank = opt(f, "bank_name");
  if ((name || bank || number) && !(name && bank && number)) return { ok: false, message: "Fill in all three bank fields, or clear all three." };
  return adminAction({ owner: true, success: "Bank details saved. Customers see them on the payment page.", tags: settingsTags }, (sb) =>
    sb.from("settings").update({ bank_account_name: name, bank_name: bank, bank_account_number: number || null }).eq("id", 1));
}

export async function saveTimings(_p: ActionResult, f: FormData) {
  const keys = ["hold_minutes", "late_proof_grace_hours", "registration_deadline_hours", "booking_window_days", "limited_threshold", "booking_cutoff_minutes"] as const;
  const row: Record<string, number> = {};
  for (const k of keys) {
    const v = int(f, k);
    if (v === null || Number.isNaN(v)) return { ok: false, message: "All timing fields need whole numbers." };
    row[k] = v;
  }
  return adminAction({ owner: true, success: "Booking rules saved.", tags: settingsTags }, (sb) => sb.from("settings").update(row).eq("id", 1));
}

export async function savePolicies(_p: ActionResult, f: FormData) {
  return adminAction({ owner: true, success: "Policies published.", tags: settingsTags }, (sb) =>
    sb.from("settings").update({ terms_md: str(f, "terms_md"), cancellation_md: str(f, "cancellation_md"), privacy_md: str(f, "privacy_md") }).eq("id", 1));
}

export async function saveSessionTemplate(_p: ActionResult, f: FormData) {
  const id = str(f, "id");
  if (!str(f, "label") || !/^\d{2}:\d{2}/.test(str(f, "start_time"))) return { ok: false, message: "Give the session a label and a start time." };
  const row = { label: str(f, "label"), start_time: str(f, "start_time"), duration_min: int(f, "duration_min") ?? 120, open_to_under_18: bool(f, "open_to_under_18"), active: bool(f, "active"), sort_order: int(f, "sort_order") ?? 0 };
  return adminAction({ owner: true, success: "Session saved. Existing bookings keep their times.", tags: [CATALOGUE_TAGS.sessions, CATALOGUE_TAGS.availability] }, (sb) =>
    id ? sb.from("session_templates").update(row).eq("id", id) : sb.from("session_templates").insert(row));
}

/* ---------- Staff accounts (owner) ---------- */
export async function addStaff(_p: ActionResult, f: FormData): Promise<ActionResult> {
  await requireOwner();
  const email = str(f, "email").toLowerCase();
  const name = str(f, "full_name");
  const password = str(f, "password");
  const role = str(f, "role") === "owner" ? "owner" : "staff";
  if (!z.email().safeParse(email).success || !name) return { ok: false, message: "Enter the person's name and email." };
  if (password.length < 12) return { ok: false, message: "Set a starting password of at least 12 characters. Share it with them privately; they can change it under My account." };
  let admin;
  try { admin = serviceClient(); } catch { return { ok: false, message: "Staff accounts need SUPABASE_SERVICE_ROLE_KEY on the server. It isn't set." }; }
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error || !data.user) return { ok: false, message: /already/i.test(error?.message ?? "") ? "An account with that email already exists." : "Couldn't create the account. Try again." };
  return adminAction({ owner: true, success: `${name} can now sign in at /admin/login.` }, (sb) =>
    sb.from("staff").insert({ user_id: data.user.id, full_name: name, role }));
}

export async function updateStaff(_p: ActionResult, f: FormData) {
  const me = await requireOwner();
  const id = str(f, "user_id");
  if (id === me.userId && (!bool(f, "active") || str(f, "role") !== "owner")) return { ok: false, message: "You can't remove your own owner access. Ask another owner." };
  return adminAction({ owner: true, success: "Saved." }, (sb) =>
    sb.from("staff").update({ full_name: str(f, "full_name"), role: str(f, "role") === "owner" ? "owner" : "staff", active: bool(f, "active") }).eq("user_id", id));
}
