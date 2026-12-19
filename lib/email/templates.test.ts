import { describe, expect, it } from "vitest";
import { MissingContextError, render, TEMPLATES, UnknownTemplateError } from "./templates";
import { SAMPLE_BOOKING, SAMPLE_ENQUIRY, SAMPLE_PAYLOAD, SAMPLE_SITE } from "./samples";

const base = { site: SAMPLE_SITE, booking: SAMPLE_BOOKING, enquiry: SAMPLE_ENQUIRY };

describe("email templates", () => {
  it("covers every template the database queues", () => {
    const queued = [
      "booking_received", "payment_under_review", "payment_rejected", "booking_confirmed", "booking_confirmed_resent",
      "booking_expired", "booking_cancelled", "booking_rescheduled", "guest_registered", "guest_booking_cancelled",
      "guest_booking_rescheduled", "enquiry_received", "quote_issued", "private_event_confirmed", "team_new_booking",
      "team_payment_to_verify", "team_payment_overdue", "team_bank_details_changed", "team_paid_late_conflict", "team_new_enquiry", "contact_received", "team_contact_message", "reminder_24h", "guest_reminder_24h", "registration_nudge",
    ];
    expect([...TEMPLATES].sort()).toEqual([...queued].sort());
  });

  it.each(TEMPLATES)("%s renders subject, HTML and plain text", (template) => {
    const r = render({ ...base, template, payload: SAMPLE_PAYLOAD[template] ?? {} });
    expect(r.subject.length).toBeGreaterThan(5);
    expect(r.html).toMatch(/^<!doctype html>/);
    expect(r.text.length).toBeGreaterThan(20);
    expect(r.html).not.toMatch(/undefined|null|NaN|\[object/);
    expect(r.text).not.toMatch(/undefined|NaN|\[object/);
  });

  it("escapes values from the database", () => {
    const r = render({ ...base, template: "guest_registered", payload: { full_name: "<script>alert(1)</script>" },
      booking: { ...SAMPLE_BOOKING, organiser_name: `Ada "<b>"` } });
    expect(r.html).not.toContain("<script>");
    expect(r.html).toContain("&lt;script&gt;");
    expect(r.html).not.toContain("<b>");
  });

  it("shows the group code only in the confirmation and refuses to confirm without one", () => {
    expect(render({ ...base, template: "booking_confirmed", payload: {} }).text).toContain("ART-SAMPLE");
    expect(() => render({ ...base, template: "booking_confirmed", payload: {}, booking: { ...SAMPLE_BOOKING, group_code: null } }))
      .toThrow(MissingContextError);
    expect(render({ ...base, template: "booking_received", payload: {} }).text).not.toContain("ART-SAMPLE");
  });

  it("never invents bank details or contact numbers", () => {
    const noBank = { ...SAMPLE_BOOKING, bank: { account_name: null, bank_name: null, account_number: null, configured: false } };
    const r = render({ ...base, template: "booking_received", payload: {}, booking: noBank });
    expect(r.text).toContain("bank details aren't available online yet");
    expect(r.text).not.toMatch(/Account number/);
    expect(r.text).not.toMatch(/WhatsApp|Phone/); // none set in settings
    const withContact = render({ ...base, template: "booking_received", payload: {}, site: { ...SAMPLE_SITE, whatsapp: "2348000000000" } });
    expect(withContact.text).toContain("https://wa.me/2348000000000");
  });

  it("never reveals a guest's character", () => {
    for (const template of ["guest_registered", "guest_reminder_24h", "booking_confirmed"]) {
      const r = render({ ...base, template, payload: SAMPLE_PAYLOAD[template] ?? {} });
      expect(r.text).not.toMatch(/Mr\.|Madam|Captain/);
    }
  });

  it("includes the rejection reason and the late-proof deadline", () => {
    expect(render({ ...base, template: "payment_rejected", payload: { reason: "Amount short by ₦5,000" } }).text).toContain("Amount short by ₦5,000");
    expect(render({ ...base, template: "booking_expired", payload: {} }).text).toMatch(/upload your receipt before/);
  });

  it("rejects unknown templates and missing context", () => {
    expect(() => render({ ...base, template: "nope", payload: {} })).toThrow(UnknownTemplateError);
    expect(() => render({ site: SAMPLE_SITE, template: "booking_received", payload: {} })).toThrow(MissingContextError);
  });
});
