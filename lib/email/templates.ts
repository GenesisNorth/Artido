/**
 * Email templates. Pure functions (no I/O) so they can be tested and
 * previewed. Every value from the database is HTML-escaped.
 *
 * Rules from the brief: no invented contact details (only what Settings
 * holds), never mention a guest's character, and never say a booking is
 * confirmed unless staff approved the payment.
 */
import { dateLong, dateTime, naira } from "@/lib/format";
import { topicLabel } from "@/lib/contact";

export type SiteInfo = {
  url: string;
  enquiriesEmail: string;
  phone: string | null;
  whatsapp: string | null;
  instagram: string | null;
};

export type Bank = { account_name: string | null; bank_name: string | null; account_number: string | null; configured: boolean } | null;

export type BookingInfo = {
  id: string;
  reference: string;
  status: string;
  location: { name: string; address: string | null; map_url: string | null };
  experience: { name: string };
  package: { name: string };
  event_title: string | null;
  session_date: string;
  session_label: string;
  guests: number;
  has_under_18: boolean;
  total: number;
  addons: { name: string; quantity: number; line_total: number }[];
  organiser_name: string;
  hold_expires_at: string | null;
  late_proof_deadline: string | null;
  group_code: string | null;
  registration_deadline: string;
  registered: number;
  bank: Bank;
  /** Signed link that opens My Booking for the organiser. */
  link: string;
};

export type EnquiryInfo = {
  id: string;
  name: string;
  event_type: string;
  guests: number;
  preferred_date: string | null;
  location_name: string | null;
  quote_total: number | null;
  deposit_percent: number | null;
  quote_expiry: string | null;
  payment_terms: string | null;
  amount_received: number;
  confirmed_date: string | null;
  confirmed_location_name: string | null;
  confirmed_session_label: string | null;
  bank: Bank;
};

export type RenderInput = {
  template: string;
  payload: Record<string, unknown>;
  site: SiteInfo;
  booking?: BookingInfo;
  enquiry?: EnquiryInfo;
};

export type Rendered = { subject: string; html: string; text: string };

export class UnknownTemplateError extends Error {}
export class MissingContextError extends Error {}

/* ------------------------------------------------------------------ */
/* Building blocks: each returns { html, text } so both stay in step.  */
/* ------------------------------------------------------------------ */
type Block = { html: string; text: string };

export function esc(v: unknown) {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const C = { turquoise: "#0097b2", deep: "#007a90", ink: "#132a30", soft: "#46585d", cream: "#fff6e9", red: "#950808", tint: "#e3f4f7" };
const FONT = "font-family:Helvetica,Arial,sans-serif;";

const p = (text: string): Block => ({
  html: `<p style="${FONT}margin:0 0 16px;font-size:16px;line-height:24px;color:${C.ink}">${esc(text)}</p>`,
  text,
});
const h = (text: string): Block => ({
  html: `<h1 style="${FONT}margin:0 0 16px;font-size:26px;line-height:30px;font-weight:800;text-transform:uppercase;color:#003e4a">${esc(text)}</h1>`,
  text: text.toUpperCase(),
});
const button = (label: string, href: string): Block => ({
  html: `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:999px;background:${C.turquoise};box-shadow:3px 3px 0 ${C.red}">
<a href="${esc(href)}" style="${FONT}display:inline-block;padding:14px 28px;font-size:15px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#ffffff;text-decoration:none">${esc(label)}</a></td></tr></table>`,
  text: `${label}: ${href}`,
});
const rows = (items: [string, string | null | undefined][]): Block => {
  const list = items.filter(([, v]) => v != null && v !== "") as [string, string][];
  return {
    html: `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 20px;background:${C.cream};border-radius:12px">
${list.map(([k, v]) => `<tr><td style="${FONT}padding:8px 16px;font-size:13px;color:${C.soft};vertical-align:top;width:38%">${esc(k)}</td><td style="${FONT}padding:8px 16px;font-size:15px;color:${C.ink};font-weight:600">${esc(v)}</td></tr>`).join("\n")}
</table>`,
    text: list.map(([k, v]) => `${k}: ${v}`).join("\n"),
  };
};
const callout = (text: string, tone: "info" | "alert" = "info"): Block => ({
  html: `<div style="${FONT}margin:0 0 20px;padding:14px 16px;border-radius:12px;font-size:15px;line-height:22px;background:${tone === "alert" ? "#fdecec" : C.tint};color:${tone === "alert" ? C.red : "#003e4a"}">${esc(text)}</div>`,
  text: `** ${text} **`,
});
const code = (label: string, value: string): Block => ({
  html: `<div style="margin:0 0 20px;padding:18px;border-radius:12px;background:${C.turquoise};text-align:center">
<div style="${FONT}font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#ffffff">${esc(label)}</div>
<div style="font-family:'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:.08em;color:#ffffff;white-space:nowrap">${esc(value)}</div></div>`,
  text: `${label}: ${value}`,
});

function layout(site: SiteInfo, preheader: string, blocks: Block[]): { html: string; text: string } {
  const contact: string[] = [];
  const contactText: string[] = [];
  contact.push(`<a href="mailto:${esc(site.enquiriesEmail)}" style="color:#ffffff">${esc(site.enquiriesEmail)}</a>`);
  contactText.push(site.enquiriesEmail);
  if (site.phone) { contact.push(esc(site.phone)); contactText.push(site.phone); }
  if (site.whatsapp) { contact.push(`<a href="https://wa.me/${esc(site.whatsapp)}" style="color:#ffffff">WhatsApp</a>`); contactText.push(`WhatsApp: https://wa.me/${site.whatsapp}`); }
  if (site.instagram) { contact.push(`<a href="${esc(site.instagram)}" style="color:#ffffff">Instagram</a>`); }

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Art I Do</title></head>
<body style="margin:0;padding:0;background:${C.cream}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:20px 28px;background:${C.turquoise};border-radius:20px 20px 0 0">
<a href="${esc(site.url)}" style="${FONT}font-size:26px;font-weight:900;color:#ffffff;text-decoration:none;text-shadow:2px 2px 0 ${C.red}">ART I DO</a></td></tr>
<tr><td style="padding:28px;background:#ffffff">
${blocks.map((b) => b.html).join("\n")}
</td></tr>
<tr><td style="${FONT}padding:20px 28px;background:${C.deep};border-radius:0 0 20px 20px;font-size:13px;line-height:20px;color:#ffffff">
Art I Do · Lagos<br>${contact.join(" · ")}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${blocks.map((b) => b.text).join("\n\n")}\n\n--\nArt I Do, Lagos\n${contactText.join("\n")}\n`;
  return { html, text };
}

/* ------------------------------------------------------------------ */
/* Shared pieces                                                       */
/* ------------------------------------------------------------------ */
function sessionRows(b: BookingInfo, extra: [string, string | null][] = []): Block {
  return rows([
    ["Reference", b.reference],
    ["Experience", b.event_title ? `${b.event_title} (${b.experience.name})` : b.experience.name],
    ["Date", dateLong(b.session_date)],
    ["Time", b.session_label],
    ["Where", b.location.address ? `${b.location.name}, ${b.location.address}` : b.location.name],
    ["Group", `${b.package.name} · ${b.guests} ${b.guests === 1 ? "guest" : "guests"}`],
    ...extra,
  ]);
}

function bankBlock(bank: Bank, amount: number, reference: string): Block[] {
  if (!bank?.configured) {
    return [callout("Our bank details aren't available online yet. Reply to this email and we'll send them to you directly.")];
  }
  return [
    rows([
      ["Amount", naira(amount)],
      ["Account name", bank.account_name],
      ["Bank", bank.bank_name],
      ["Account number", bank.account_number],
      ["Transfer narration", reference],
    ]),
  ];
}

function need(b: BookingInfo | undefined, template: string): BookingInfo {
  if (!b) throw new MissingContextError(`${template} needs a booking`);
  return b;
}
function needE(e: EnquiryInfo | undefined, template: string): EnquiryInfo {
  if (!e) throw new MissingContextError(`${template} needs an enquiry`);
  return e;
}
const first = (name: string) => name.trim().split(/\s+/)[0] || name;
const reason = (payload: Record<string, unknown>) => (typeof payload.reason === "string" && payload.reason.trim() ? payload.reason.trim() : null);
const registerLink = (site: SiteInfo, codeValue: string) => `${site.url}/register/${codeValue}`;

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */
type Def = (i: RenderInput) => { subject: string; preheader: string; blocks: Block[] };

const T: Record<string, Def> = {
  booking_received: ({ booking, template }) => {
    const b = need(booking, template);
    return {
      subject: `Your spots are held: pay to secure ${b.reference}`,
      preheader: `Transfer ${naira(b.total)} and upload your receipt to keep your places.`,
      blocks: [
        h(`Almost there, ${first(b.organiser_name)}!`),
        p(`We're holding ${b.guests} ${b.guests === 1 ? "place" : "places"} for you${b.hold_expires_at ? ` until ${dateTime(b.hold_expires_at)}` : ""}. To keep them, transfer the total below and upload your receipt.`),
        sessionRows(b),
        ...bankBlock(b.bank, b.total, b.reference),
        p("Your booking is confirmed only after our team checks the payment. We'll email you your group code as soon as it's approved."),
        button("Upload my receipt", b.link),
      ],
    };
  },

  payment_under_review: ({ booking, template }) => {
    const b = need(booking, template);
    return {
      subject: `Receipt received for ${b.reference}`,
      preheader: "We're checking your transfer. Your spots are reserved meanwhile.",
      blocks: [
        h("Payment under review"),
        p(`Thanks, ${first(b.organiser_name)}. We've got your receipt and your spots are reserved while our team checks the transfer. This is usually quick during opening hours.`),
        sessionRows(b, [["Total", naira(b.total)]]),
        p("You'll get another email with your group code once the payment is approved. It isn't confirmed until then."),
        button("View my booking", b.link),
      ],
    };
  },

  payment_rejected: ({ booking, payload, template }) => {
    const b = need(booking, template);
    const r = reason(payload);
    return {
      subject: `We couldn't verify the payment for ${b.reference}`,
      preheader: "Please check the transfer and upload your receipt again.",
      blocks: [
        h("We couldn't verify your payment"),
        ...(r ? [callout(`From our team: ${r}`, "alert")] : []),
        p(`We've held your places again${b.hold_expires_at ? ` until ${dateTime(b.hold_expires_at)}` : ""}. Please check the transfer and upload the correct receipt.`),
        sessionRows(b),
        ...bankBlock(b.bank, b.total, b.reference),
        button("Upload a new receipt", b.link),
      ],
    };
  },

  booking_confirmed: ({ booking, site, template }) => {
    const b = need(booking, template);
    if (!b.group_code) throw new MissingContextError("booking_confirmed needs a group code");
    return {
      subject: `Confirmed! Your group code for ${dateLong(b.session_date)}`,
      preheader: `Share ${b.group_code} so each guest can register.`,
      blocks: [
        h("You're booked. Let's do art!"),
        p(`${first(b.organiser_name)}, your payment is approved and your session is confirmed.`),
        code("Your group code", b.group_code),
        p(`Send this link to everyone in your group. Each guest registers with their age range and any allergies, so the kitchen and host can plan. Please make sure everyone registers by ${dateTime(b.registration_deadline)}.`),
        button("Share the registration link", registerLink(site, b.group_code)),
        sessionRows(b, [["Total paid", naira(b.total)]]),
        p("Please arrive 10 minutes early. Every guest gets a number and a character at the studio for the Art I Do Universe icebreaker."),
        button("View my booking", b.link),
      ],
    };
  },

  booking_confirmed_resent: (i) => {
    const r = T.booking_confirmed(i);
    return { ...r, subject: `Your booking details: ${need(i.booking, i.template).reference}` };
  },

  booking_expired: ({ booking, site, template }) => {
    const b = need(booking, template);
    return {
      subject: `Your hold on ${b.reference} has ended`,
      preheader: "We didn't receive a receipt in time, so the places were released.",
      blocks: [
        h("Your hold has ended"),
        p(`We didn't receive a payment receipt in time, so the places for ${dateLong(b.session_date)} were released.`),
        p(`If you already paid, upload your receipt${b.late_proof_deadline ? ` before ${dateTime(b.late_proof_deadline)}` : ""} from your booking page. If the session still has room, we'll keep your booking.`),
        button("Upload my receipt", b.link),
        p("Or start a new booking whenever you're ready."),
        button("Book again", `${site.url}/book`),
      ],
    };
  },

  booking_cancelled: ({ booking, payload, template }) => {
    const b = need(booking, template);
    const r = reason(payload);
    return {
      subject: `Booking ${b.reference} has been cancelled`,
      preheader: `Your session on ${dateLong(b.session_date)} is cancelled.`,
      blocks: [
        h("Booking cancelled"),
        p(`${first(b.organiser_name)}, your booking for ${dateLong(b.session_date)} at ${b.location.name} has been cancelled.`),
        ...(r ? [rows([["Reason", r]])] : []),
        p("Questions about this or about a refund? Just reply to this email."),
      ],
    };
  },

  booking_rescheduled: ({ booking, template }) => {
    const b = need(booking, template);
    return {
      subject: `New date for ${b.reference}: ${dateLong(b.session_date)}`,
      preheader: `Your session moved to ${dateLong(b.session_date)}, ${b.session_label}.`,
      blocks: [
        h("Your session has moved"),
        p(`${first(b.organiser_name)}, here are your new session details. Your group code stays the same and guests who registered don't need to do it again.`),
        sessionRows(b, [["Group code", b.group_code]]),
        button("View my booking", b.link),
      ],
    };
  },

  reminder_24h: ({ booking, site, template }) => {
    const b = need(booking, template);
    const missing = b.guests - b.registered;
    return {
      subject: `See you tomorrow at ${b.location.name}!`,
      preheader: `${b.session_label} · arrive 10 minutes early.`,
      blocks: [
        h("See you tomorrow!"),
        p(`${first(b.organiser_name)}, your Art I Do session is almost here. Please arrive 10 minutes early. Sessions start and end on time.`),
        sessionRows(b, [["Registered", `${b.registered} of ${b.guests}`]]),
        ...(b.location.map_url ? [button("Directions", b.location.map_url)] : []),
        ...(missing > 0 && b.group_code
          ? [callout(`${missing} ${missing === 1 ? "guest hasn't" : "guests haven't"} registered yet. Registration lets the kitchen plan for allergies.`), button("Share the registration link", registerLink(site, b.group_code))]
          : []),
      ],
    };
  },

  registration_nudge: ({ booking, site, template }) => {
    const b = need(booking, template);
    const missing = b.guests - b.registered;
    if (!b.group_code) throw new MissingContextError("registration_nudge needs a group code");
    return {
      subject: `${missing} ${missing === 1 ? "guest" : "guests"} still to register for ${dateLong(b.session_date)}`,
      preheader: `Registration closes ${dateTime(b.registration_deadline)}.`,
      blocks: [
        h("A few guests still to register"),
        p(`${b.registered} of ${b.guests} guests have registered. Registration closes ${dateTime(b.registration_deadline)}. It takes a minute and tells us about allergies.`),
        code("Group code", b.group_code),
        button("Share the registration link", registerLink(site, b.group_code)),
      ],
    };
  },

  guest_registered: ({ booking, payload, template }) => {
    const b = need(booking, template);
    const name = typeof payload.full_name === "string" ? first(payload.full_name) : "there";
    return {
      subject: `You're on the list for ${dateLong(b.session_date)}`,
      preheader: `${b.experience.name} at ${b.location.name}, ${b.session_label}.`,
      blocks: [
        h(`You're on the list, ${name}!`),
        p(`You're registered for ${b.organiser_name}'s Art I Do session. Your number and your character will be revealed at the studio.`),
        rows([
          ["Experience", b.event_title ?? b.experience.name],
          ["Date", dateLong(b.session_date)],
          ["Time", b.session_label],
          ["Where", b.location.address ? `${b.location.name}, ${b.location.address}` : b.location.name],
        ]),
        ...(b.location.map_url ? [button("Directions", b.location.map_url)] : []),
        p("Please arrive 10 minutes early."),
      ],
    };
  },

  guest_reminder_24h: (i) => {
    const b = need(i.booking, i.template);
    const name = typeof i.payload.full_name === "string" ? first(i.payload.full_name) : "there";
    return {
      subject: `Tomorrow: Art I Do at ${b.location.name}`,
      preheader: `${b.session_label}. Arrive 10 minutes early.`,
      blocks: [
        h(`See you tomorrow, ${name}!`),
        p("Arrive 10 minutes early: the session opens with the Art I Do Universe icebreaker, and your character is waiting."),
        rows([
          ["Date", dateLong(b.session_date)],
          ["Time", b.session_label],
          ["Where", b.location.address ? `${b.location.name}, ${b.location.address}` : b.location.name],
        ]),
        ...(b.location.map_url ? [button("Directions", b.location.map_url)] : []),
      ],
    };
  },

  guest_booking_cancelled: ({ booking, template }) => {
    const b = need(booking, template);
    return {
      subject: `Cancelled: Art I Do on ${dateLong(b.session_date)}`,
      preheader: `${b.organiser_name}'s session has been cancelled.`,
      blocks: [
        h("Session cancelled"),
        p(`${b.organiser_name}'s Art I Do session on ${dateLong(b.session_date)} at ${b.location.name} has been cancelled. ${first(b.organiser_name)} has the details.`),
      ],
    };
  },

  guest_booking_rescheduled: ({ booking, template }) => {
    const b = need(booking, template);
    return {
      subject: `New date: Art I Do on ${dateLong(b.session_date)}`,
      preheader: `${b.session_label} at ${b.location.name}.`,
      blocks: [
        h("Your session has moved"),
        p(`${b.organiser_name}'s session has a new date. You're still registered; there's nothing else to do.`),
        rows([["Date", dateLong(b.session_date)], ["Time", b.session_label], ["Where", b.location.name]]),
      ],
    };
  },

  enquiry_received: ({ enquiry, template }) => {
    const e = needE(enquiry, template);
    return {
      subject: "We've received your private event enquiry",
      preheader: "We'll design the session and send a quotation.",
      blocks: [
        h(`Thank you, ${first(e.name)}!`),
        p("We've received your enquiry. We'll design the session and send you a quotation. Payment instructions follow once you accept it."),
        rows([
          ["Event", e.event_type],
          ["Guests", String(e.guests)],
          ["Preferred date", e.preferred_date ? dateLong(e.preferred_date) : "Flexible"],
          ["Location", e.location_name ?? "Any"],
        ]),
        p("Anything to add? Just reply to this email."),
      ],
    };
  },

  quote_issued: ({ enquiry, template }) => {
    const e = needE(enquiry, template);
    if (!e.quote_total) throw new MissingContextError("quote_issued needs a quote");
    const deposit = Math.ceil((e.quote_total * (e.deposit_percent ?? 0)) / 100);
    return {
      subject: `Your Art I Do quotation: ${naira(e.quote_total)}`,
      preheader: e.quote_expiry ? `Valid until ${dateLong(e.quote_expiry)}.` : "Your private event quotation.",
      blocks: [
        h("Your quotation"),
        p(`${first(e.name)}, here's our quotation for your ${e.event_type.toLowerCase()} for ${e.guests} guests.`),
        rows([
          ["Total", naira(e.quote_total)],
          ["Deposit to secure the date", deposit ? `${naira(deposit)} (${e.deposit_percent}%)` : null],
          ["Valid until", e.quote_expiry ? dateLong(e.quote_expiry) : null],
        ]),
        ...(e.payment_terms ? [p(e.payment_terms)] : []),
        p("To accept, reply to this email. Your date is secured once we receive the deposit."),
        ...(e.bank?.configured
          ? [rows([["Account name", e.bank.account_name], ["Bank", e.bank.bank_name], ["Account number", e.bank.account_number], ["Transfer narration", e.name]])]
          : [p("We'll send our bank details when you accept.")]),
      ],
    };
  },

  private_event_confirmed: ({ enquiry, template }) => {
    const e = needE(enquiry, template);
    return {
      subject: "Your private event is confirmed",
      preheader: e.confirmed_date ? dateLong(e.confirmed_date) : "See you soon.",
      blocks: [
        h("It's official. Let's do art!"),
        p(`${first(e.name)}, your private event is confirmed.`),
        rows([
          ["Date", e.confirmed_date ? dateLong(e.confirmed_date) : null],
          ["Time", e.confirmed_session_label ?? "As agreed"],
          ["Where", e.confirmed_location_name],
          ["Guests", String(e.guests)],
          ["Received so far", naira(e.amount_received)],
          ["Balance", e.quote_total ? naira(Math.max(e.quote_total - e.amount_received, 0)) : null],
        ]),
        p("We'll be in touch about the final details. Reply to this email any time."),
      ],
    };
  },

  /* ---------- To the team (enquiries inbox) ---------- */
  team_new_booking: ({ booking, site, template }) => {
    const b = need(booking, template);
    return {
      subject: `New booking ${b.reference}: ${b.guests} guests, ${dateLong(b.session_date)}`,
      preheader: `${b.organiser_name} · ${naira(b.total)} · waiting for payment`,
      blocks: [h("New booking (unpaid hold)"), sessionRows(b, [["Organiser", b.organiser_name], ["Total", naira(b.total)]]), button("Open in dashboard", `${site.url}/admin/bookings/${b.id}`)],
    };
  },
  team_payment_to_verify: ({ booking, site, template }) => {
    const b = need(booking, template);
    return {
      subject: `Verify payment: ${b.reference} (${naira(b.total)})`,
      preheader: `${b.organiser_name} uploaded a receipt.`,
      blocks: [h("Receipt uploaded"), p(`${b.organiser_name} uploaded a receipt. Check the bank account for ${naira(b.total)} before approving.`), sessionRows(b), button("Verify payment", `${site.url}/admin/payments`)],
    };
  },
  team_paid_late_conflict: ({ booking, site, template }) => {
    const b = need(booking, template);
    return {
      subject: `Action needed: late payment for ${b.reference}, session now full`,
      preheader: "The customer paid after the hold ended and the places were taken.",
      blocks: [
        h("Late payment, session full"),
        callout("The customer uploaded a receipt after their hold ended, and the session no longer has room. Contact them to move the booking or arrange a refund.", "alert"),
        sessionRows(b, [["Organiser", b.organiser_name], ["Total", naira(b.total)]]),
        button("Open in dashboard", `${site.url}/admin/bookings/${b.id}`),
      ],
    };
  },
  team_payment_overdue: ({ booking, site, template }) => {
    const b = need(booking, template);
    return {
      subject: `Still waiting: verify ${b.reference} (${naira(b.total)})`,
      preheader: `${b.organiser_name}'s receipt hasn't been checked yet.`,
      blocks: [
        h("A receipt is still waiting"),
        callout(`${b.organiser_name}'s payment hasn't been checked yet and their session is close or the receipt has waited over 12 hours. Check the bank account for ${naira(b.total)} and approve or reject it.`, "alert"),
        sessionRows(b),
        button("Verify payment", `${site.url}/admin/payments`),
      ],
    };
  },
  team_bank_details_changed: ({ payload, site }) => {
    const s = (k: string) => (typeof payload[k] === "string" && payload[k] ? String(payload[k]) : null);
    const account = (bank: string | null, name: string | null, last4: string | null) =>
      [bank, name, last4 ? `ending ${last4}` : null].filter(Boolean).join(" · ") || "Not set";
    const at = s("changed_at");
    return {
      subject: "Security alert: the bank details on the website were changed",
      preheader: `Changed by ${s("changed_by") ?? "someone"}. Customers will now be told to pay the new account.`,
      blocks: [
        h("Bank details changed"),
        callout("Customers are now told to pay into the new account below. If you didn't expect this change, sign in and change it back straight away, then change the owner password.", "alert"),
        rows([
          ["Changed by", s("changed_by")],
          ["When", at ? dateTime(at) : null],
          ["Before", account(s("old_bank"), s("old_account_name"), s("old_last4"))],
          ["Now", account(s("new_bank"), s("new_account_name"), s("new_last4"))],
        ]),
        button("Check the settings", `${site.url}/admin/settings`),
      ],
    };
  },
  contact_received: ({ payload, site }) => {
    const name = typeof payload.name === "string" ? payload.name : "there";
    return {
      subject: "We've got your message",
      preheader: "Thanks for getting in touch. We'll reply soon.",
      blocks: [
        h(`Thanks, ${first(name)}!`),
        p("We've received your message and will get back to you as soon as we can, usually within one working day."),
        rows([["About", topicLabel(payload.topic)]]),
        p("Anything to add? Just reply to this email."),
        ...(site.whatsapp ? [p("Need us sooner? Message us on WhatsApp.")] : []),
      ],
    };
  },
  team_contact_message: ({ payload, site }) => {
    const s = (k: string) => (typeof payload[k] === "string" && payload[k] ? String(payload[k]) : null);
    const name = s("name") ?? "Someone";
    const message = s("message") ?? "";
    return {
      subject: `New message from ${name}: ${topicLabel(payload.topic)}`,
      preheader: message.slice(0, 90),
      blocks: [
        h("New message from the website"),
        rows([
          ["From", name],
          ["Email", s("email")],
          ["Phone", s("phone")],
          ["About", topicLabel(payload.topic)],
          ["Booking", s("booking_reference")],
        ]),
        ...message.split(/\n{2,}/).map((para) => p(para.replace(/\n/g, " "))),
        button("Open the inbox", `${site.url}/admin/inbox`),
      ],
    };
  },
  team_new_enquiry: ({ enquiry, site, template }) => {
    const e = needE(enquiry, template);
    return {
      subject: `New private event enquiry: ${e.name} (${e.guests} guests)`,
      preheader: e.event_type,
      blocks: [
        h("New private event enquiry"),
        rows([["From", e.name], ["Event", e.event_type], ["Guests", String(e.guests)], ["Preferred date", e.preferred_date ? dateLong(e.preferred_date) : "Flexible"], ["Location", e.location_name ?? "Any"]]),
        button("Open in dashboard", `${site.url}/admin/enquiries/${e.id}`),
      ],
    };
  },
};

export const TEMPLATES = Object.keys(T);

export function render(input: RenderInput): Rendered {
  const def = T[input.template];
  if (!def) throw new UnknownTemplateError(`No email template "${input.template}"`);
  const { subject, preheader, blocks } = def(input);
  const { html, text } = layout(input.site, preheader, blocks);
  return { subject, html, text };
}
