/** Realistic sample data for previews and tests. Clearly fake values only. */
import type { BookingInfo, EnquiryInfo, SiteInfo } from "./templates";

export const SAMPLE_SITE: SiteInfo = {
  url: "https://artidostudio.com",
  enquiriesEmail: "enquiries@artidostudio.com",
  phone: null,
  whatsapp: null,
  instagram: null,
};

export const SAMPLE_BOOKING: BookingInfo = {
  id: "00000000-0000-0000-0000-000000000001",
  reference: "AIDO-SAMPL",
  status: "confirmed",
  location: { name: "Art I Do Studio", address: "2 Dele Adedeji Street, Lekki Phase I, Lekki 106104, Lagos", map_url: "https://maps.google.com/?q=2+Dele+Adedeji+Street+Lekki+Phase+1+Lagos" },
  experience: { name: "Figurine Painting" },
  package: { name: "The Crew" },
  event_title: null,
  session_date: "2026-12-19",
  session_label: "7:00 PM – 9:00 PM",
  guests: 6,
  has_under_18: false,
  total: 150000,
  addons: [{ name: "Celebration table decor", quantity: 1, line_total: 15000 }],
  organiser_name: "Sample Organiser",
  hold_expires_at: "2026-12-16T22:32:00Z",
  late_proof_deadline: "2026-12-17T22:32:00Z",
  group_code: "ART-SAMPLE",
  registration_deadline: "2026-12-18T18:00:00Z",
  registered: 2,
  bank: { account_name: "SAMPLE ACCOUNT NAME", bank_name: "Sample Bank", account_number: "0000000000", configured: true },
  link: "https://artidostudio.com/my-booking/access?ref=AIDO-SAMPL&t=sample",
};

export const SAMPLE_ENQUIRY: EnquiryInfo = {
  id: "00000000-0000-0000-0000-000000000002",
  name: "Sample Client",
  event_type: "Corporate team building",
  guests: 20,
  preferred_date: "2027-01-15",
  location_name: "Sally's Fine Wines and Spirits",
  quote_total: 600000,
  deposit_percent: 50,
  quote_expiry: "2026-12-23",
  payment_terms: "50% deposit secures the date; balance due 3 days before.",
  amount_received: 300000,
  confirmed_date: "2027-01-15",
  confirmed_location_name: "Sally's Fine Wines and Spirits",
  confirmed_session_label: null,
  bank: SAMPLE_BOOKING.bank,
};

export const SAMPLE_PAYLOAD: Record<string, Record<string, unknown>> = {
  payment_rejected: { reason: "We can't find a transfer for this amount yet." },
  booking_cancelled: { reason: "Customer request" },
  guest_registered: { full_name: "Sample Guest" },
  guest_reminder_24h: { full_name: "Sample Guest" },
  contact_received: { name: "Sample Sender", topic: "booking" },
  team_contact_message: {
    name: "Sample Sender", email: "sender@example.com", phone: "+234 800 000 0000", topic: "booking",
    booking_reference: "AIDO-ABCDE", message: "Hi! Can we move our session to the evening?\n\nThanks.",
  },
  team_bank_details_changed: {
    changed_by: "Sample Owner", changed_at: "2026-12-17T09:30:00Z",
    old_bank: "Sample Bank", old_account_name: "Art I Do Ltd", old_last4: "1234",
    new_bank: "Other Bank", new_account_name: "Art I Do Ltd", new_last4: "9876",
  },
};
