"use server";

import { dispatchSoon } from "@/lib/email/dispatch";
import { z } from "zod";
import { serviceClient } from "@/lib/supabase/admin";
import { allow } from "@/lib/server/rate-limit";
import { toAppError } from "@/lib/server/db-errors";

const schema = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(120),
  company: z.string().trim().max(160).optional(),
  email: z.email("Please enter a valid email address.").max(254),
  phone: z.string().trim().min(7, "Please enter a phone number we can call.").max(30),
  whatsapp: z.string().trim().max(30).optional(),
  preferred_location_id: z.string().optional(),
  event_type: z.string().trim().min(2, "Please tell us the type of event."),
  guests: z.coerce.number({ error: "How many guests?" }).int().min(2, "How many guests?").max(500, "For more than 500 guests, please email us."),
  preferred_date: z.string().optional(),
  preferred_time: z.string().max(60).optional(),
  duration: z.string().max(60).optional(),
  budget_band: z.string().max(60).optional(),
  activities: z.array(z.string().max(60)).max(10),
  food_requirements: z.string().max(2000).optional(),
  additional_info: z.string().max(4000).optional(),
});

export type EnquiryState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors?: Record<string, string>; values?: Record<string, unknown> }
  | { status: "success"; name: string; summary: string };

export async function submitEnquiry(_prev: EnquiryState, form: FormData): Promise<EnquiryState> {
  // Honeypot: bots fill hidden fields. Pretend success, store nothing.
  if (form.get("website")) return { status: "success", name: "", summary: "" };

  const raw = {
    ...Object.fromEntries([...form.entries()].filter(([k]) => k !== "activities")),
    activities: form.getAll("activities").map(String),
  };
  for (const k of Object.keys(raw)) if ((raw as Record<string, unknown>)[k] === "") delete (raw as Record<string, unknown>)[k];
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors, values: raw };
  }

  if (!(await allow("enquiry", 5, 3600))) {
    return { status: "error", message: "You've sent several enquiries already. Please message us on WhatsApp instead.", values: raw };
  }

  const { error } = await serviceClient().rpc("create_enquiry", { p: parsed.data });
  if (error) return { status: "error", message: toAppError(error).message, values: raw };
  dispatchSoon();

  const d = parsed.data;
  const summary = [
    `Hi Art I Do! I've just sent a private event enquiry.`,
    `Name: ${d.name}${d.company ? ` (${d.company})` : ""}`,
    `Event: ${d.event_type}, ${d.guests} guests`,
    d.preferred_date ? `Preferred date: ${d.preferred_date}${d.preferred_time ? `, ${d.preferred_time}` : ""}` : null,
    d.activities.length ? `Activities: ${d.activities.join(", ")}` : null,
  ].filter(Boolean).join("\n");
  return { status: "success", name: d.name.split(" ")[0], summary };
}
