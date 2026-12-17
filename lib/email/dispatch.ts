import "server-only";
import { after } from "next/server";
import { serviceClient } from "@/lib/supabase/admin";
import { publicSupabaseEnv, siteUrl } from "@/lib/env";
import { emailLinkToken, loadCustomerBooking } from "@/lib/server/booking-access";
import { emailConfigured, sendEmail, type SendResult } from "./resend";
import { MissingContextError, render, UnknownTemplateError, type BookingInfo, type EnquiryInfo, type SiteInfo } from "./templates";

export type DispatchResult = { emailConnected: boolean; sent: number; retrying: number; failed: number; skipped: number };

type Row = { id: string; channel: "email" | "whatsapp"; recipient: string; template: string; payload: Record<string, unknown>; booking_id: string | null; enquiry_id: string | null; attempts: number };
type Sb = ReturnType<typeof serviceClient>;

/**
 * Messages that only make sense while the booking is in a given state. A
 * delayed send (retry, provider outage) is skipped rather than telling a
 * customer to pay for a booking that is already confirmed.
 */
const VALID_WHILE: Record<string, string[]> = {
  booking_received: ["pending_payment"],
  payment_rejected: ["pending_payment"],
  payment_under_review: ["awaiting_verification"],
  team_payment_to_verify: ["awaiting_verification"],
  team_payment_overdue: ["awaiting_verification"],
  booking_expired: ["expired"],
  reminder_24h: ["confirmed", "rescheduled"],
  guest_reminder_24h: ["confirmed", "rescheduled"],
  registration_nudge: ["confirmed", "rescheduled"],
};

const whatsappConnected = () => !!process.env.WHATSAPP_API_TOKEN && !!process.env.WHATSAPP_PHONE_NUMBER_ID;

/**
 * Sends due messages from the outbox. Safe to run concurrently (rows are
 * claimed with SKIP LOCKED) and safe to re-run (Resend idempotency key =
 * notification id). Without RESEND_API_KEY nothing is sent and email rows
 * stay queued; WhatsApp rows are marked skipped until the API is connected.
 */
export async function dispatchNotifications({ batch = 25, maxBatches = 4, send = sendEmail }: { batch?: number; maxBatches?: number; send?: typeof sendEmail } = {}): Promise<DispatchResult> {
  const result: DispatchResult = { emailConnected: emailConfigured(), sent: 0, retrying: 0, failed: 0, skipped: 0 };
  if (!publicSupabaseEnv() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return result;
  const sb = serviceClient();

  const channels = [...(result.emailConnected ? ["email"] : []), ...(whatsappConnected() ? [] : ["whatsapp"])];
  if (!channels.length) return result;

  const site = await loadSite(sb);
  const bookings = new Map<string, BookingInfo | null>();
  const enquiries = new Map<string, EnquiryInfo | null>();

  for (let i = 0; i < maxBatches; i++) {
    const { data, error } = await sb.rpc("claim_notifications", { p_limit: batch, p_channels: channels });
    if (error) {
      console.error("[email] claim failed", error);
      break;
    }
    const rows = (data ?? []) as Row[];
    if (!rows.length) break;

    for (const n of rows) {
      if (n.channel === "whatsapp") {
        await finish(sb, n.id, { skip: true, error: "WhatsApp Business API not connected (Phase 2)." });
        result.skipped++;
        continue;
      }
      let outcome: SendResult;
      try {
        const booking = n.booking_id ? await cached(bookings, n.booking_id, () => loadBooking(sb, n.booking_id!, site)) : undefined;
        const enquiry = n.enquiry_id ? await cached(enquiries, n.enquiry_id, () => loadEnquiry(sb, n.enquiry_id!)) : undefined;
        const allowed = VALID_WHILE[n.template];
        if (allowed && booking && !allowed.includes(booking.status)) {
          await finish(sb, n.id, { skip: true, error: `Not sent: booking is now ${booking.status.replace(/_/g, " ")}.` });
          result.skipped++;
          continue;
        }
        if (n.template === "registration_nudge" && booking && booking.registered >= booking.guests) {
          await finish(sb, n.id, { skip: true, error: "Not sent: everyone has registered." });
          result.skipped++;
          continue;
        }
        const msg = render({ template: n.template, payload: n.payload ?? {}, site, booking: booking ?? undefined, enquiry: enquiry ?? undefined });
        outcome = await send({ to: n.recipient, ...msg, replyTo: site.enquiriesEmail, idempotencyKey: `notification-${n.id}` });
      } catch (e) {
        const permanent = e instanceof UnknownTemplateError || e instanceof MissingContextError;
        outcome = { ok: false, error: (e as Error).message, retryable: !permanent };
        if (!permanent) console.error("[email] render failed", n.template, e);
      }

      if (outcome.ok) {
        await finish(sb, n.id, { ok: true, providerId: outcome.id });
        result.sent++;
      } else {
        await finish(sb, n.id, { ok: false, error: outcome.error, retry: outcome.retryable });
        if (outcome.retryable && n.attempts < 5) result.retrying++;
        else result.failed++;
      }
    }
    if (rows.length < batch) break;
  }
  return result;
}

/** Send queued mail right after the response (server actions, route handlers). */
export function dispatchSoon() {
  if (!emailConfigured()) return;
  after(async () => {
    try {
      await dispatchNotifications({ maxBatches: 1 });
    } catch (e) {
      console.error("[email] background dispatch failed", e);
    }
  });
}

async function finish(sb: Sb, id: string, o: { ok?: boolean; providerId?: string; error?: string; retry?: boolean; skip?: boolean }) {
  const { error } = await sb.rpc("finish_notification", {
    p_id: id, p_ok: !!o.ok, p_provider_id: o.providerId ?? null, p_error: o.error ?? null, p_retry: o.retry ?? true, p_skip: !!o.skip,
  });
  if (error) console.error("[email] finish failed", id, error);
}

async function cached<T>(map: Map<string, T>, key: string, load: () => Promise<T>) {
  if (!map.has(key)) map.set(key, await load());
  return map.get(key)!;
}

async function loadSite(sb: Sb): Promise<SiteInfo> {
  const { data } = await sb.from("settings").select("enquiries_email, phone, whatsapp, instagram_url").eq("id", 1).single();
  return {
    url: siteUrl().replace(/\/$/, ""),
    enquiriesEmail: data?.enquiries_email ?? "enquiries@artidostudio.com",
    phone: data?.phone ?? null,
    whatsapp: data?.whatsapp ?? null,
    instagram: data?.instagram_url ?? null,
  };
}

async function loadBooking(_sb: Sb, id: string, site: SiteInfo): Promise<BookingInfo | null> {
  const b = await loadCustomerBooking(id);
  if (!b) return null;
  const { data: bank } = await _sb.from("settings").select("bank_account_name, bank_name, bank_account_number").eq("id", 1).single();
  return {
    id: b.id,
    reference: b.reference,
    status: b.status,
    location: { name: b.location.name, address: b.location.address, map_url: b.location.map_url },
    experience: { name: b.experience.name },
    package: { name: b.package.name },
    event_title: b.event_title,
    session_date: b.session_date,
    session_label: b.session_label,
    guests: b.guests,
    has_under_18: b.has_under_18,
    total: b.total,
    addons: b.addons,
    organiser_name: b.organiser_name,
    hold_expires_at: b.hold_expires_at,
    late_proof_deadline: b.late_proof_deadline,
    group_code: b.group_code, // only present once staff have approved the payment
    registration_deadline: b.registration_deadline,
    registered: b.registrations.length,
    bank: bankInfo(bank),
    link: `${site.url}/my-booking/access?ref=${b.reference}&t=${emailLinkToken(b.id)}`,
  };
}

async function loadEnquiry(sb: Sb, id: string): Promise<EnquiryInfo | null> {
  const [{ data: e }, { data: bank }] = await Promise.all([
    sb.from("enquiries").select("*, preferred:locations!enquiries_preferred_location_id_fkey(name), confirmed:locations!enquiries_confirmed_location_id_fkey(name), session:session_templates(label)").eq("id", id).maybeSingle(),
    sb.from("settings").select("bank_account_name, bank_name, bank_account_number").eq("id", 1).single(),
  ]);
  if (!e) return null;
  const name = (x: unknown) => (x as { name?: string } | null)?.name ?? null;
  return {
    id: e.id, name: e.name, event_type: e.event_type, guests: e.guests, preferred_date: e.preferred_date,
    location_name: name(e.preferred), quote_total: e.quote_total, deposit_percent: e.deposit_percent,
    quote_expiry: e.quote_expiry, payment_terms: e.payment_terms, amount_received: e.amount_received,
    confirmed_date: e.confirmed_date, confirmed_location_name: name(e.confirmed),
    confirmed_session_label: (e.session as { label?: string } | null)?.label ?? null,
    bank: bankInfo(bank),
  };
}

function bankInfo(s: { bank_account_name: string | null; bank_name: string | null; bank_account_number: string | null } | null) {
  if (!s) return null;
  return { account_name: s.bank_account_name, bank_name: s.bank_name, account_number: s.bank_account_number, configured: !!(s.bank_account_name && s.bank_name && s.bank_account_number) };
}
