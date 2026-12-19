"use server";

import { z } from "zod";
import { dispatchSoon } from "@/lib/email/dispatch";
import { serviceClient } from "@/lib/supabase/admin";
import { allow } from "@/lib/server/rate-limit";
import { toAppError } from "@/lib/server/db-errors";
import { CONTACT_TOPICS } from "@/lib/contact";

const topics = CONTACT_TOPICS.map((t) => t.value) as [string, ...string[]];

const schema = z.object({
  name: z.string({ error: "Please enter your name." }).trim().min(2, "Please enter your name.").max(120),
  email: z.email({ error: "Please enter a valid email address." }).max(254),
  phone: z.string().trim().max(30).optional(),
  topic: z.enum(topics, { error: "Please choose what your message is about." }),
  booking_reference: z.string().trim().max(20).optional(),
  message: z
    .string({ error: "Please write your message." })
    .trim()
    .min(10, "Please write a little more so we can help.")
    .max(4000, "Please keep your message under 4,000 characters."),
});

export type ContactState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors?: Record<string, string>; values?: Record<string, unknown> }
  | { status: "success"; name: string };

export async function sendMessage(_prev: ContactState, form: FormData): Promise<ContactState> {
  // Honeypot: bots fill hidden fields. Pretend success, store nothing.
  if (form.get("website")) return { status: "success", name: "" };

  const raw: Record<string, unknown> = Object.fromEntries(form.entries());
  delete raw.website;
  for (const k of Object.keys(raw)) if (raw[k] === "") delete raw[k];
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors, values: raw };
  }

  if (!(await allow("contact", 5, 3600))) {
    return { status: "error", message: "You've sent several messages already. Please call or WhatsApp us instead.", values: raw };
  }

  const { error } = await serviceClient().rpc("create_contact_message", { p: parsed.data });
  if (error) return { status: "error", message: toAppError(error).message, values: raw };
  dispatchSoon();

  return { status: "success", name: parsed.data.name.split(" ")[0] };
}
