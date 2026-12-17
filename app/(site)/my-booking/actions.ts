"use server";

import { dispatchSoon } from "@/lib/email/dispatch";
import { createHash, randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { serviceClient } from "@/lib/supabase/admin";
import { allow } from "@/lib/server/rate-limit";
import { toAppError } from "@/lib/server/db-errors";
import { accessibleBookingId, grantAccess } from "@/lib/server/booking-access";

export type LookupState = { error?: string; reference?: string; email?: string };

export async function lookupBooking(_prev: LookupState, form: FormData): Promise<LookupState> {
  const reference = String(form.get("reference") ?? "").trim().toUpperCase();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^AIDO-[A-Z2-9]{5}$/.test(reference)) return { error: "Booking references look like AIDO-7Q4K2.", reference, email };
  if (!z.email().safeParse(email).success) return { error: "Please enter the email you booked with.", reference, email };
  if (!(await allow("lookup", 10, 900))) return { error: "Too many attempts. Please wait 15 minutes, or message us.", reference, email };

  const { data } = await serviceClient().rpc("resolve_booking_access", { p_reference: reference, p_token: null, p_email: email });
  if (!data) return { error: "We couldn't find a booking with that reference and email.", reference, email };
  await grantAccess(reference, data as string);
  redirect(`/my-booking/${reference}`);
}

export type ProofState = { error?: string; fieldErrors?: Record<string, string> };

const MAX_BYTES = 5 * 1024 * 1024;

function sniff(bytes: Uint8Array): { ext: string; type: string } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { ext: "png", type: "image/png" };
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return { ext: "pdf", type: "application/pdf" };
  return null;
}

export async function submitProof(reference: string, _prev: ProofState, form: FormData): Promise<ProofState> {
  const bookingId = await accessibleBookingId(reference);
  if (!bookingId) return { error: "Your session for this booking has ended. Please look it up again on My booking." };

  const transferRef = String(form.get("transfer_reference") ?? "").trim();
  const file = form.get("receipt");
  const fieldErrors: Record<string, string> = {};
  if (transferRef.length < 3 || transferRef.length > 80) fieldErrors.transfer_reference = "Enter the reference from your bank's transfer receipt.";
  let detected: { ext: string; type: string } | null = null;
  let bytes: Uint8Array | null = null;
  if (!(file instanceof File) || file.size === 0) {
    fieldErrors.receipt = "Please upload your transfer receipt.";
  } else if (file.size > MAX_BYTES) {
    fieldErrors.receipt = "That file is over 5 MB. Please upload a smaller screenshot or PDF.";
  } else {
    bytes = new Uint8Array(await file.arrayBuffer());
    detected = sniff(bytes);
    if (!detected) fieldErrors.receipt = "Please upload a JPG, PNG or PDF.";
  }
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  if (!(await allow("proof", 10, 3600))) return { error: "Too many uploads. Please wait a little, or message us." };

  const sb = serviceClient();
  const path = `${bookingId}/${randomUUID()}.${detected!.ext}`;
  const up = await sb.storage.from("receipts").upload(path, bytes!, { contentType: detected!.type, upsert: false });
  if (up.error) {
    console.error("[proof] upload failed", up.error);
    return { error: "We couldn't upload your receipt. Please try again." };
  }

  const { error } = await sb.rpc("submit_payment_proof", {
    p_booking: bookingId,
    p_transfer_reference: transferRef,
    p_receipt_path: path,
    p_receipt_sha256: createHash("sha256").update(bytes!).digest("hex"),
  });
  if (error) {
    await sb.storage.from("receipts").remove([path]);
    return { error: toAppError(error).message };
  }
  dispatchSoon();
  redirect(`/my-booking/${reference}`);
}
