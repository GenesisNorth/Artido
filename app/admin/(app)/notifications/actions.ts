"use server";

import { adminAction, str, type ActionResult } from "@/lib/server/admin";
import { dispatchNotifications } from "@/lib/email/dispatch";
import { emailConfigured, sendEmail } from "@/lib/email/resend";
import { render } from "@/lib/email/templates";
import { SAMPLE_SITE } from "@/lib/email/samples";
import { requireOwner, requireStaff } from "@/lib/server/staff";
import { siteUrl } from "@/lib/env";
import { refresh } from "next/cache";

export async function retryNotification(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Queued again. It will go out with the next send." }, (sb) => sb.rpc("retry_notification", { p_id: str(f, "id") }));
}

export async function sendQueuedNow(): Promise<ActionResult> {
  await requireStaff();
  if (!emailConfigured()) return { ok: false, message: "Email isn't connected. Add RESEND_API_KEY and EMAIL_FROM to the server environment." };
  const r = await dispatchNotifications({ maxBatches: 8 });
  refresh();
  return { ok: true, message: `Sent ${r.sent}. ${r.retrying ? `${r.retrying} will retry. ` : ""}${r.failed ? `${r.failed} failed. ` : ""}${r.skipped ? `${r.skipped} WhatsApp skipped.` : ""}`.trim() };
}

export async function sendTestEmail(): Promise<ActionResult> {
  const me = await requireOwner();
  if (!emailConfigured()) return { ok: false, message: "Email isn't connected. Add RESEND_API_KEY and EMAIL_FROM to the server environment." };
  const msg = render({ template: "enquiry_received", payload: {}, site: { ...SAMPLE_SITE, url: siteUrl() }, enquiry: { id: "test", name: me.fullName, event_type: "Test email", guests: 1, preferred_date: null, location_name: null, quote_total: null, deposit_percent: null, quote_expiry: null, payment_terms: null, amount_received: 0, confirmed_date: null, confirmed_location_name: null, confirmed_session_label: null, bank: null } });
  const r = await sendEmail({ to: me.email, ...msg, subject: `[Test] ${msg.subject}` });
  return r.ok ? { ok: true, message: `Test email sent to ${me.email}.` } : { ok: false, message: r.error };
}
