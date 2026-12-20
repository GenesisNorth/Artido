export type FlowLocation = {
  id: string;
  slug: string;
  name: string;
  area: string | null;
  address: string | null;
  status: "active" | "coming_soon";
  bookable: boolean;
  /** No under-18s at any session here. */
  adultsOnly: boolean;
  maxCapacity: number | null;
  experienceIds: string[];
  /** Experiences bookable here, with this venue's price per guest and largest group. */
  offers: Record<string, { price: number; maxCapacity: number | null }>;
};

export type FlowExperience = {
  id: string;
  slug: string;
  name: string;
  short_desc: string | null;
  price_per_person: number | null;
  inclusions: string[];
};

export type FlowPackage = {
  id: string;
  code: string;
  name: string;
  tagline: string | null;
  min_guests: number;
  max_guests: number;
  adjustment_percent: number;
  inclusions: string[];
  /** Experiences this booking type is for. Empty = every experience. */
  experience_ids: string[];
};

export type FlowAddon = { id: string; name: string; description: string | null; price: number; charged_per: "booking" | "guest" };

export type FlowEvent = {
  id: string;
  slug: string;
  title: string;
  location_id: string;
  experience_id: string;
  event_date: string;
  session_template_id: string;
  price_per_person: number | null;
};

/** Can this booking type be used for this experience? (No list = every experience.) */
export function packageFits(pkg: Pick<FlowPackage, "experience_ids">, experienceId: string | null | undefined) {
  return pkg.experience_ids.length === 0 || (experienceId != null && pkg.experience_ids.includes(experienceId));
}

/** The experiences a guest can book at a venue, in catalogue order. */
export function bookableHere<E extends { id: string }>(experiences: E[], loc: Pick<FlowLocation, "offers"> | null | undefined): E[] {
  return loc ? experiences.filter((e) => loc.offers[e.id] != null) : [];
}

export type FlowCatalogue = {
  locations: FlowLocation[];
  experiences: FlowExperience[];
  packages: FlowPackage[];
  addons: FlowAddon[];
  events: FlowEvent[];
  holdMinutes: number;
  windowDays: number;
  today: string;
};

export type FlowState = {
  locationId: string | null;
  experienceId: string | null;
  packageId: string | null;
  guests: number;
  hasUnder18: boolean | null;
  under18Count: number;
  under18Ages: string;
  date: string | null;
  templateId: string | null;
  sessionLabel: string | null;
  eventId: string | null;
  name: string;
  email: string;
  whatsapp: string;
  allergies: string[];
  dietary: string[];
  allergyNotes: string;
  addonIds: string[];
  terms: boolean;
};

export const EMPTY_STATE: FlowState = {
  locationId: null,
  experienceId: null,
  packageId: null,
  guests: 6,
  hasUnder18: null,
  under18Count: 1,
  under18Ages: "",
  date: null,
  templateId: null,
  sessionLabel: null,
  eventId: null,
  name: "",
  email: "",
  whatsapp: "",
  allergies: [],
  dietary: [],
  allergyNotes: "",
  addonIds: [],
  terms: false,
};

export function pricePerGuest(unit: number, adjustmentPercent: number) {
  return Math.round((unit * (100 + adjustmentPercent)) / 100);
}
