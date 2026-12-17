import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { serviceClient } from "@/lib/supabase/admin";

/**
 * Customers have no accounts. Access to a booking is a signed, httpOnly cookie
 * per booking reference, granted after one of:
 *   - creating the booking (this browser),
 *   - opening the emailed link with the one-time access token,
 *   - entering reference + email on My Booking.
 */

const COOKIE_PREFIX = "aido_b_";
const MAX_AGE = 60 * 60 * 24 * 90; // 90 days

function secret() {
  const s = process.env.BOOKING_COOKIE_SECRET;
  if (!s || s.length < 32) throw new Error("BOOKING_COOKIE_SECRET must be set (32+ characters).");
  return s;
}

function sign(bookingId: string) {
  return createHmac("sha256", secret()).update(bookingId).digest("base64url");
}

/**
 * Token for links in emails. Derived from the booking id with the server
 * secret, so it can be rebuilt for every email (the token from booking
 * creation is only stored as a hash). Distinct from the cookie value.
 */
export function emailLinkToken(bookingId: string) {
  return createHmac("sha256", secret()).update(`email-link:${bookingId}`).digest("base64url");
}

export function verifyEmailLinkToken(bookingId: string, token: string) {
  const expected = Buffer.from(emailLinkToken(bookingId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export async function grantAccess(reference: string, bookingId: string) {
  (await cookies()).set(COOKIE_PREFIX + reference, sign(bookingId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

/** Returns the booking id if this browser holds a valid access cookie for the reference. */
export async function accessibleBookingId(reference: string): Promise<string | null> {
  const ref = reference.toUpperCase();
  const value = (await cookies()).get(COOKIE_PREFIX + ref)?.value;
  if (!value) return null;
  const { data } = await serviceClient().from("bookings").select("id").eq("reference", ref).maybeSingle();
  if (!data) return null;
  const expected = Buffer.from(sign(data.id));
  const given = Buffer.from(value);
  return expected.length === given.length && timingSafeEqual(expected, given) ? data.id : null;
}

export type CustomerBooking = {
  id: string;
  reference: string;
  status: "pending_payment" | "awaiting_verification" | "confirmed" | "rescheduled" | "cancelled" | "expired";
  location: { name: string; slug: string; address: string | null; map_url: string | null };
  experience: { name: string; slug: string; inclusions: string[] };
  package: { code: string; name: string };
  event_title: string | null;
  session_date: string;
  session_label: string;
  starts_at: string;
  ends_at: string;
  guests: number;
  has_under_18: boolean;
  under_18_count: number | null;
  under_18_ages: string | null;
  price_per_guest: number;
  subtotal: number;
  addons: { name: string; quantity: number; unit_price: number; charged_per: string; line_total: number }[];
  addon_total: number;
  total: number;
  organiser_name: string;
  organiser_email: string;
  hold_expires_at: string | null;
  late_proof_deadline: string | null;
  group_code: string | null;
  registration_deadline: string;
  registrations: { first_name: string; nickname: string | null; is_organiser: boolean; registered_at: string }[];
  latest_payment: { decision: string; reason: string | null; submitted_at: string; transfer_reference: string | null } | null;
  bank: { account_name: string | null; bank_name: string | null; account_number: string | null; configured: boolean } | null;
};

export async function loadCustomerBooking(bookingId: string): Promise<CustomerBooking | null> {
  const { data, error } = await serviceClient().rpc("customer_booking_view", { p_booking: bookingId });
  if (error) {
    console.error("[booking] view failed", error);
    return null;
  }
  return data as CustomerBooking | null;
}
