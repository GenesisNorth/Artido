"use server";

import { adminAction, opt, str, type ActionResult } from "@/lib/server/admin";
import { CATALOGUE_TAGS } from "@/lib/data/catalogue";

const avail = [CATALOGUE_TAGS.availability];

export async function approvePayment(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Payment approved. The booking is confirmed and the organiser has been sent their group code.", tags: avail }, (sb) =>
    sb.rpc("approve_payment", { p_booking: str(f, "id"), p_notes: opt(f, "notes") }));
}

export async function rejectPayment(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Payment rejected. The organiser has a new hold to send a correct receipt.", tags: avail }, (sb) =>
    sb.rpc("reject_payment", { p_booking: str(f, "id"), p_reason: str(f, "reason") }));
}

export async function cancelBooking(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Booking cancelled and the places released.", tags: avail }, (sb) =>
    sb.rpc("cancel_booking", { p_booking: str(f, "id"), p_reason: str(f, "reason") }));
}

export async function rescheduleBooking(_p: ActionResult, f: FormData) {
  if (!str(f, "date") || !str(f, "session")) return { ok: false, message: "Choose a new date and session." };
  return adminAction({ success: "Booking moved. The organiser and registered guests will be notified.", tags: avail }, (sb) =>
    sb.rpc("reschedule_booking", { p_booking: str(f, "id"), p_date: str(f, "date"), p_tmpl: str(f, "session") }));
}

export async function resendConfirmation(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Confirmation queued to resend." }, (sb) => sb.rpc("resend_confirmation", { p_booking: str(f, "id") }));
}

export async function saveNotes(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Notes saved." }, (sb) =>
    sb.from("bookings").update({ internal_notes: opt(f, "notes") }).eq("id", str(f, "id")));
}
