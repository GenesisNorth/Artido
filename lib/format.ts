/** Display helpers. Money is whole Naira; everything shows in Lagos time. */

const TZ = "Africa/Lagos";

export function naira(amount: number | null | undefined) {
  if (amount == null) return "Price coming soon";
  return "₦" + Math.round(amount).toLocaleString("en-NG");
}

/** "Saturday 21 December 2026" from a YYYY-MM-DD date (no timezone shift). */
export function dateLong(isoDate: string) {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

/** "Sat 21 Dec" from a YYYY-MM-DD date. */
export function dateShort(isoDate: string) {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  });
}

/** "21 Dec 2026, 3:00 PM" for an instant, in Lagos time. */
export function dateTime(instant: string | Date) {
  return new Date(instant).toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ,
  });
}

export function timeOnly(instant: string | Date) {
  return new Date(instant).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ });
}

/** Today's date in Lagos as YYYY-MM-DD. */
export function lagosToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

export function addDays(isoDate: string, days: number) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export const ALLERGIES = [
  { value: "nuts", label: "Nuts" },
  { value: "dairy", label: "Dairy" },
  { value: "gluten", label: "Gluten" },
  { value: "eggs", label: "Eggs" },
  { value: "seafood", label: "Seafood" },
  { value: "sesame", label: "Sesame" },
  { value: "other", label: "Other" },
] as const;

export const DIETARY = [
  { value: "vegetarian", label: "Vegetarian" },
  { value: "vegan", label: "Vegan" },
  { value: "halal", label: "Halal" },
  { value: "other", label: "Other" },
] as const;

export const AGE_RANGES = [
  { value: "18_plus", label: "18+" },
  { value: "13_17", label: "13–17" },
  { value: "6_12", label: "6–12" },
  { value: "under_6", label: "Under 6" },
] as const;

export function labelFor(list: readonly { value: string; label: string }[], value: string) {
  return list.find((i) => i.value === value)?.label ?? value;
}

export const BOOKING_STATUS: Record<string, { label: string; tone: "blue" | "amber" | "green" | "grey" | "red" }> = {
  pending_payment: { label: "Pending payment", tone: "amber" },
  awaiting_verification: { label: "Awaiting verification", tone: "blue" },
  confirmed: { label: "Confirmed", tone: "green" },
  rescheduled: { label: "Rescheduled", tone: "green" },
  cancelled: { label: "Cancelled", tone: "grey" },
  expired: { label: "Expired", tone: "grey" },
};

export const ENQUIRY_STATUS: Record<string, { label: string; tone: "blue" | "amber" | "green" | "grey" | "red" }> = {
  new: { label: "New", tone: "red" },
  contacted: { label: "Contacted", tone: "blue" },
  quoted: { label: "Quoted", tone: "blue" },
  accepted: { label: "Accepted", tone: "amber" },
  deposit_paid: { label: "Deposit paid", tone: "amber" },
  paid_in_full: { label: "Paid in full", tone: "green" },
  confirmed: { label: "Confirmed", tone: "green" },
  lost: { label: "Lost", tone: "grey" },
};
