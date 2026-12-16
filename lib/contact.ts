/** Contact helpers. Never invent numbers: missing values stay null. */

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

/** Used until the database is connected. Only the enquiries email is known. */
export const FALLBACK_SETTINGS: PublicSettings = {
  enquiries_email: "enquiries@artidostudio.com",
  phone: null,
  whatsapp: null,
  instagram_url: null,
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
