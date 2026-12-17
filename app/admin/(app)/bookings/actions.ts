"use server";

import { adminAction, bool, int, opt, str, type ActionResult } from "@/lib/server/admin";
import { CATALOGUE_TAGS } from "@/lib/data/catalogue";

const avail = [CATALOGUE_TAGS.availability];

export async function approvePayment(_p: ActionResult, f: FormData) {
  const amount = int(f, "amount");
  if (amount == null || Number.isNaN(amount) || amount <= 0) return { ok: false, message: "Enter the amount you can see in the bank account." };
  return adminAction({ success: "Payment approved. The booking is confirmed and the organiser has been sent their group code.", tags: avail }, (sb) =>
    sb.rpc("approve_payment", { p_booking: str(f, "id"), p_amount: amount, p_notes: opt(f, "notes"), p_override: bool(f, "override") }));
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

export async function recordRefund(_p: ActionResult, f: FormData) {
  const outcome = str(f, "outcome");
  const amount = int(f, "amount");
  if (outcome === "refunded" && (amount == null || Number.isNaN(amount) || amount <= 0)) return { ok: false, message: "Enter the amount refunded." };
  return adminAction({ owner: true, success: outcome === "refunded" ? "Refund recorded." : "Recorded as not refunded." }, (sb) =>
    sb.rpc("record_refund", { p_booking: str(f, "id"), p_outcome: outcome, p_amount: outcome === "refunded" ? amount : null, p_note: opt(f, "note") }));
}

export async function updateGuest(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Guest details updated." }, (sb) =>
    sb.rpc("staff_update_guest", {
      p_guest: str(f, "guest_id"),
      p: {
        full_name: str(f, "full_name"),
        nickname: opt(f, "nickname"),
        email: str(f, "email"),
        age_range: str(f, "age_range"),
        allergies: f.getAll("allergies").map(String),
        dietary: f.getAll("dietary").map(String),
        allergy_notes: opt(f, "allergy_notes"),
      },
    }));
}

export async function removeGuest(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Guest removed. Their place is free to register again." }, (sb) =>
    sb.rpc("staff_remove_guest", { p_guest: str(f, "guest_id"), p_reason: str(f, "reason") }));
}
