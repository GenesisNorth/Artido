/**
 * Contact helpers. Only numbers the business has supplied appear here;
 * anything still unknown stays null and is hidden, never invented.
 */

export type PublicSettings = {
  enquiries_email: string;
  phone: string | null;
  whatsapp: string | null;
  instagram_url: string | null;
  tiktok_url: string | null;
  facebook_url: string | null;
  x_url: string | null;
  hold_minutes: number;
  registration_deadline_hours: number;
  booking_window_days: number;
  bank_configured: boolean;
};

/** Studio line supplied by Art I Do (calls and WhatsApp). */
export const STUDIO_PHONE = "+234 911 715 9677";

/**
 * Defaults, used until the database is connected and for any contact field
 * left empty in Admin → Settings (a value saved there always wins).
 */
export const FALLBACK_SETTINGS: PublicSettings = {
  enquiries_email: "enquiries@artidostudio.com",
  phone: STUDIO_PHONE,
  whatsapp: STUDIO_PHONE,
  instagram_url: "https://www.instagram.com/forartido",
  tiktok_url: null,
  facebook_url: null,
  x_url: null,
  hold_minutes: 30,
  registration_deadline_hours: 24,
  booking_window_days: 60,
  bank_configured: false,
};

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/** wa.me link. `number` is international format; any non-digits are stripped. */
export function whatsappHref(number: string, text?: string) {
  const digits = number.replace(/\D/g, "");
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${digits}${query}`;
}

/** What a contact-form message is about. Keys match the database check. */
export const CONTACT_TOPICS = [
  { value: "general", label: "A general question" },
  { value: "booking", label: "An existing booking" },
  { value: "private_event", label: "A private event or big group" },
  { value: "partnership", label: "Partnerships and press" },
  { value: "other", label: "Something else" },
] as const;

export type ContactTopic = (typeof CONTACT_TOPICS)[number]["value"];

export function topicLabel(value: unknown): string {
  return CONTACT_TOPICS.find((t) => t.value === value)?.label ?? "A general question";
}
