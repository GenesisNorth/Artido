"use server";

import { dispatchSoon } from "@/lib/email/dispatch";
import { z } from "zod";
import { publicClient } from "@/lib/supabase/public";
import { serviceClient } from "@/lib/supabase/admin";
import { allow } from "@/lib/server/rate-limit";
import { toAppError } from "@/lib/server/db-errors";
import { grantAccess } from "@/lib/server/booking-access";

export type SlotState = "available" | "limited" | "too_small" | "adults_only" | "sold_out" | "closed";
export type Slot = {
  session_date: string;
  session_template_id: string;
  label: string;
  start_time: string;
  open_to_under_18: boolean;
  capacity: number | null;
  remaining: number;
  state: SlotState;
  event_id: string | null;
  event_title: string | null;
};

const availabilitySchema = z.object({
  locationId: z.uuid(),
  experienceId: z.uuid().nullable(),
  from: z.iso.date(),
  to: z.iso.date(),
  guests: z.number().int().min(1).max(50),
  hasUnder18: z.boolean(),
});

/** Live availability for a month. Read-only; safe for the public. */
export async function fetchAvailability(input: z.infer<typeof availabilitySchema>): Promise<{ ok: true; slots: Slot[] } | { ok: false; message: string }> {
  const p = availabilitySchema.safeParse(input);
  if (!p.success) return { ok: false, message: "Please choose a studio and group first." };
  const sb = publicClient();
  if (!sb) return { ok: false, message: "Booking isn't available right now. Please try again shortly." };
  const { data, error } = await sb.rpc("get_availability", {
    p_location: p.data.locationId,
    p_from: p.data.from,
    p_to: p.data.to,
    p_guests: p.data.guests,
    p_has_under_18: p.data.hasUnder18,
    p_experience: p.data.experienceId,
  });
  if (error) return { ok: false, message: toAppError(error).message };
  return { ok: true, slots: data as Slot[] };
}

const bookingSchema = z.object({
  location_id: z.uuid(),
  experience_id: z.uuid(),
  package_id: z.uuid(),
  session_date: z.iso.date(),
  session_template_id: z.uuid(),
  guests: z.number().int().min(1).max(12),
  has_under_18: z.boolean(),
  under_18_count: z.number().int().min(1).max(12).nullable(),
  under_18_ages: z.string().trim().max(200).nullable(),
  organiser_name: z.string().trim().min(2, "Please enter your full name.").max(120),
  organiser_email: z.email("Please enter a valid email address.").max(254),
  organiser_whatsapp: z.string().trim().max(30).regex(/^[+\d\s()-]*$/, "Use digits only, for example +234 801 234 5678.").optional(),
  allergies: z.array(z.enum(["nuts", "dairy", "gluten", "eggs", "seafood", "sesame", "other"])),
  dietary: z.array(z.enum(["vegetarian", "vegan", "halal", "other"])),
  allergy_notes: z.string().trim().max(1000).optional(),
  addons: z.array(z.object({ addon_id: z.uuid() })).max(20),
  terms_accepted: z.literal(true, { error: "Please accept the booking terms to continue." }),
});

export type CreateBookingResult =
  | { ok: true; reference: string }
  | { ok: false; code: string; message: string; fieldErrors?: Record<string, string> };

export async function createBooking(input: unknown): Promise<CreateBookingResult> {
  const p = bookingSchema.safeParse(input);
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of p.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { ok: false, code: "VALIDATION", message: "Please check the highlighted fields.", fieldErrors };
  }
  if (!(await allow("booking", 8, 600))) {
    return { ok: false, code: "RATE_LIMITED", message: "Too many booking attempts. Please wait a few minutes, or message us on WhatsApp." };
  }

  const { data, error } = await serviceClient().rpc("create_booking", { p: p.data });
  if (error) {
    const e = toAppError(error);
    return { ok: false, code: e.code, message: e.message };
  }
  const result = data as { booking_id: string; reference: string };
  await grantAccess(result.reference, result.booking_id);
  dispatchSoon();
  return { ok: true, reference: result.reference };
}
