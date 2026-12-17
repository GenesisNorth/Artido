"use server";

import { dispatchSoon } from "@/lib/email/dispatch";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { serviceClient } from "@/lib/supabase/admin";
import { allow } from "@/lib/server/rate-limit";
import { toAppError } from "@/lib/server/db-errors";
import { CODE_MESSAGES, lookupCode, normaliseCode } from "@/lib/server/group-code";

export type CodeFormState = { error?: string; code?: string };

export async function enterCode(_prev: CodeFormState, form: FormData): Promise<CodeFormState> {
  const raw = String(form.get("code") ?? "");
  const r = await lookupCode(raw);
  if (!r.ok) return { error: CODE_MESSAGES[r.reason], code: raw };
  redirect(`/register/${r.code}`);
}

const schema = z.object({
  full_name: z.string().trim().min(2, "Please enter your real name.").max(120),
  nickname: z.string().trim().max(40).optional(),
  email: z.email("Please enter a valid email address.").max(254),
  age_range: z.enum(["18_plus", "13_17", "6_12", "under_6"], { error: "Please choose your age range." }),
  allergies: z.array(z.enum(["nuts", "dairy", "gluten", "eggs", "seafood", "sesame", "other"])),
  dietary: z.array(z.enum(["vegetarian", "vegan", "halal", "other"])),
  allergy_notes: z.string().trim().max(1000).optional(),
});

export type RegisterState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors?: Record<string, string>; values?: Record<string, unknown> }
  | { status: "done"; name: string; registered: number; guests: number; afterDeadline: boolean };

export async function registerGuest(code: string, _prev: RegisterState, form: FormData): Promise<RegisterState> {
  const raw = {
    full_name: String(form.get("full_name") ?? ""),
    nickname: String(form.get("nickname") ?? "") || undefined,
    email: String(form.get("email") ?? "").trim(),
    age_range: String(form.get("age_range") ?? ""),
    allergies: form.getAll("allergies").map(String),
    dietary: form.getAll("dietary").map(String),
    allergy_notes: String(form.get("allergy_notes") ?? "") || undefined,
  };
  const p = schema.safeParse(raw);
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors, values: raw };
  }
  if (!(await allow("register", 15, 900))) {
    return { status: "error", message: CODE_MESSAGES.rate_limited, values: raw };
  }
  const { data, error } = await serviceClient().rpc("register_guest", { p_code: normaliseCode(code), p: p.data });
  if (error) {
    const e = toAppError(error);
    return { status: "error", message: e.message, values: raw, fieldErrors: e.code === "ALREADY_REGISTERED" ? { email: e.message } : undefined };
  }
  const r = data as { registered: number; guests: number; after_deadline: boolean };
  dispatchSoon();
  refresh(); // update the "x of y registered" count on the invite card
  return { status: "done", name: (p.data.nickname || p.data.full_name).split(" ")[0], registered: r.registered, guests: r.guests, afterDeadline: r.after_deadline };
}
