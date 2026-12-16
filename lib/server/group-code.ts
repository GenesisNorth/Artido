import "server-only";
import { serviceClient } from "@/lib/supabase/admin";
import { allow } from "@/lib/server/rate-limit";

export type CodeLookup =
  | { ok: true; code: string; location_name: string; location_address: string | null; experience_name: string; session_date: string; session_label: string; starts_at: string; guests: number; registered: number; deadline: string; deadline_passed: boolean }
  | { ok: false; reason: "not_found" | "inactive" | "past" | "rate_limited" | "invalid" };

export const CODE_MESSAGES: Record<string, string> = {
  not_found: "We couldn't find that group code. Please check it with your organiser.",
  inactive: "This group code isn't active yet, or the booking was cancelled. Please check with your organiser.",
  past: "This session has already happened. Hope it was fun!",
  rate_limited: "Too many attempts. Please wait a few minutes and try again.",
  invalid: "Group codes look like ART-7K92XQ.",
};

export function normaliseCode(raw: string) {
  const c = raw.trim().toUpperCase().replace(/\s+/g, "");
  return c.startsWith("ART-") ? c : c.length === 6 ? `ART-${c}` : c;
}

export async function lookupCode(raw: string): Promise<CodeLookup> {
  const code = normaliseCode(raw);
  if (!/^ART-[A-Z2-9]{6}$/.test(code)) return { ok: false, reason: "invalid" };
  if (!(await allow("code", 20, 900))) return { ok: false, reason: "rate_limited" };
  const { data, error } = await serviceClient().rpc("lookup_group_code", { p_code: code });
  if (error || !data) return { ok: false, reason: "not_found" };
  return data as CodeLookup;
}

