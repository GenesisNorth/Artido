"use server";

import { adminAction, bool, int, opt, str, type ActionResult } from "@/lib/server/admin";
import { CATALOGUE_TAGS } from "@/lib/data/catalogue";

const MANUAL = ["new", "contacted", "quoted", "accepted", "lost"];

export async function setEnquiryStatus(_p: ActionResult, f: FormData) {
  const status = str(f, "status");
  if (!MANUAL.includes(status)) return { ok: false, message: "That status is set automatically by payments or confirmation." };
  return adminAction({ success: "Status updated." }, (sb) => sb.from("enquiries").update({ status }).eq("id", str(f, "id")));
}

export async function saveEnquiryNotes(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Notes saved." }, (sb) => sb.from("enquiries").update({ notes: opt(f, "notes") }).eq("id", str(f, "id")));
}

export async function sendQuote(_p: ActionResult, f: FormData) {
  const total = int(f, "total"), deposit = int(f, "deposit");
  if (!total || Number.isNaN(total)) return { ok: false, message: "Enter the quoted total in Naira." };
  return adminAction({ success: "Quote saved and queued to email to the client." }, (sb) =>
    sb.rpc("send_quote", { p_enquiry: str(f, "id"), p_total: total, p_deposit_percent: deposit ?? 0, p_expiry: str(f, "expiry") || null, p_terms: str(f, "terms") }));
}

export async function recordEnquiryPayment(_p: ActionResult, f: FormData) {
  const amount = int(f, "amount");
  if (!amount || Number.isNaN(amount)) return { ok: false, message: "Enter the amount received in Naira." };
  return adminAction({ success: "Payment recorded." }, (sb) =>
    sb.rpc("record_enquiry_payment", { p_enquiry: str(f, "id"), p_amount: amount, p_transfer_reference: str(f, "reference"), p_notes: opt(f, "notes") }));
}

export async function confirmPrivateEvent(_p: ActionResult, f: FormData) {
  if (!str(f, "location") || !str(f, "date")) return { ok: false, message: "Choose the location and date." };
  return adminAction({ success: "Private event confirmed. The slot is now closed to public bookings.", tags: [CATALOGUE_TAGS.availability] }, (sb) =>
    sb.rpc("confirm_private_event", { p_enquiry: str(f, "id"), p_location: str(f, "location"), p_date: str(f, "date"), p_tmpl: str(f, "session") || null, p_override: bool(f, "override") }));
}
