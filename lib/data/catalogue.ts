import { cacheLife, cacheTag } from "next/cache";
import { publicClient } from "@/lib/supabase/public";

/**
 * Public catalogue reads. Cached and tagged; admin saves call updateTag().
 * RLS limits the anon client to active, published rows.
 */

export const CATALOGUE_TAGS = {
  locations: "locations",
  experiences: "experiences",
  packages: "packages",
  addons: "addons",
  sessions: "sessions",
  events: "events",
  gallery: "gallery",
  faq: "faq",
  policies: "policies",
  availability: "availability",
} as const;

export type Experience = {
  id: string;
  name: string;
  slug: string;
  short_desc: string | null;
  description: string | null;
  price_per_person: number | null;
  duration_min: number;
  inclusions: string[];
  photos: string[];
  status: "active" | "coming_soon" | "inactive";
};

export type Location = {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  address: string | null;
  area: string | null;
  map_url: string | null;
  phone: string | null;
  whatsapp: string | null;
  hours: Record<string, string>;
  food_info: string | null;
  parking_info: string | null;
  photos: string[];
  status: "active" | "coming_soon" | "inactive";
  default_capacity: number | null;
  /** No under-18s at any session here. */
  adults_only: boolean;
  experience_ids: string[];
  /** Sessions this venue never runs (closed every day of the week). */
  closed_session_ids: string[];
  /** What this venue offers: its own price (null = the experience's) and own room size (null = shared places). */
  offers: { experience_id: string; price_per_person: number | null; capacity: number | null }[];
};

/** The price per guest for an experience at a venue, before group discounts. */
export function venuePrice(exp: Pick<Experience, "id" | "price_per_person">, loc: Pick<Location, "offers"> | null | undefined): number | null {
  return loc?.offers.find((o) => o.experience_id === exp.id)?.price_per_person ?? exp.price_per_person;
}

/** Lowest and highest venue price for an experience, across the given venues. */
export function priceRange(exp: Pick<Experience, "id" | "price_per_person">, locations: Pick<Location, "offers" | "experience_ids">[]) {
  const prices = locations.filter((l) => l.experience_ids.includes(exp.id)).map((l) => venuePrice(exp, l)).filter((p): p is number => p != null);
  if (prices.length === 0) return exp.price_per_person != null ? { min: exp.price_per_person, max: exp.price_per_person } : null;
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

export type Package = {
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

/** Can this booking type be used for this experience? */
export function packageFits(pkg: Pick<Package, "experience_ids">, experienceId: string | null | undefined) {
  return pkg.experience_ids.length === 0 || (experienceId != null && pkg.experience_ids.includes(experienceId));
}

export type Addon = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  charged_per: "booking" | "guest";
};

export type SessionTemplate = {
  id: string;
  label: string;
  start_time: string;
  duration_min: number;
  open_to_under_18: boolean;
};

export type EventItem = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  photos: string[];
  location_id: string;
  experience_id: string;
  event_date: string;
  session_template_id: string;
  price_per_person: number | null;
  capacity: number | null;
};

export type GalleryItem = {
  id: string;
  kind: "image" | "video";
  url: string;
  poster_url: string | null;
  caption: string | null;
  category: string;
};

export type FaqItem = { id: string; category: string; question: string; answer_md: string };

async function read<T>(label: string, run: (sb: NonNullable<ReturnType<typeof publicClient>>) => PromiseLike<{ data: T | null; error: unknown }>, fallback: T): Promise<T> {
  const sb = publicClient();
  if (!sb) {
    // Not configured: don't keep the empty result for hours.
    cacheLife("minutes");
    return fallback;
  }
  const { data, error } = await run(sb);
  if (error) {
    console.error(`[catalogue] ${label} failed`, error);
    // Shortest lifetime wins, so a failed read is retried within a minute
    // instead of hiding the catalogue for hours.
    cacheLife("minutes");
    return fallback;
  }
  return (data ?? fallback) as T;
}

export async function getExperiences(): Promise<Experience[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.experiences);
  return read("experiences", (sb) =>
    sb.from("experiences")
      .select("id, name, slug, short_desc, description, price_per_person, duration_min, inclusions, photos, status")
      .order("sort_order"), [] as Experience[]);
}

export async function getLocations(): Promise<Location[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.locations);
  const rows = await read("locations", (sb) =>
    sb.from("locations")
      .select("id, name, slug, tagline, address, area, map_url, phone, whatsapp, hours, food_info, parking_info, photos, status, default_capacity, adults_only, location_experiences(experience_id, price_per_person, capacity), location_weekly_closures(weekday, session_template_id)")
      .order("sort_order"), [] as (Omit<Location, "experience_ids" | "offers" | "closed_session_ids"> & {
        location_experiences: Location["offers"];
        location_weekly_closures: { weekday: number; session_template_id: string }[] | null;
      })[]);
  return rows.map(({ location_experiences, location_weekly_closures, ...l }) => {
    const closedDays = new Map<string, Set<number>>();
    for (const w of location_weekly_closures ?? []) {
      closedDays.set(w.session_template_id, (closedDays.get(w.session_template_id) ?? new Set()).add(w.weekday));
    }
    return {
      ...l,
      adults_only: !!l.adults_only,
      experience_ids: location_experiences.map((x) => x.experience_id),
      offers: location_experiences,
      closed_session_ids: [...closedDays].filter(([, days]) => days.size >= 7).map(([id]) => id),
    };
  });
}

export async function getPackages(): Promise<Package[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.packages);
  return read("packages", (sb) =>
    sb.from("packages").select("id, code, name, tagline, min_guests, max_guests, adjustment_percent, inclusions, experience_ids").eq("active", true).order("sort_order"),
    [] as Package[]);
}

export async function getAddons(): Promise<Addon[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.addons);
  return read("addons", (sb) =>
    sb.from("addons").select("id, name, description, price, charged_per").eq("active", true).order("sort_order"),
    [] as Addon[]);
}

export async function getSessionTemplates(): Promise<SessionTemplate[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.sessions);
  return read("sessions", (sb) =>
    sb.from("session_templates").select("id, label, start_time, duration_min, open_to_under_18").eq("active", true).order("start_time"),
    [] as SessionTemplate[]);
}

/** Upcoming published events (today onwards, Lagos time). */
export async function getEvents(): Promise<EventItem[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.events);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
  return read("events", (sb) =>
    sb.from("events")
      .select("id, title, slug, description, photos, location_id, experience_id, event_date, session_template_id, price_per_person, capacity")
      .eq("published", true)
      .gte("event_date", today)
      .order("event_date"), [] as EventItem[]);
}

export async function getGallery(): Promise<GalleryItem[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.gallery);
  return read("gallery", (sb) =>
    sb.from("gallery_items").select("id, kind, url, poster_url, caption, category").order("sort_order"),
    [] as GalleryItem[]);
}

export async function getFaq(): Promise<FaqItem[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.faq);
  return read("faq", (sb) =>
    sb.from("faq_items").select("id, category, question, answer_md").order("category").order("sort_order"),
    [] as FaqItem[]);
}

export async function getPolicy(kind: "terms" | "cancellation" | "privacy"): Promise<string> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.policies);
  return read("policy", (sb) => sb.rpc("get_policy", { p_kind: kind }), "" as string);
}

/** Ids of studios that can take a booking now (active + bookable experience + an open slot). */
export async function getBookableLocationIds(): Promise<string[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOGUE_TAGS.availability);
  // A setof-uuid RPC returns plain strings from PostgREST.
  const rows: unknown[] = await read("bookable", (sb) => sb.rpc("bookable_location_ids"), [] as unknown[]);
  return rows.map((r) => (typeof r === "string" ? r : (r as { bookable_location_ids: string }).bookable_location_ids));
}

export async function getLocationMaxCapacity(locationId: string): Promise<number | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.locations, CATALOGUE_TAGS.sessions);
  return read("max capacity", (sb) => sb.rpc("location_max_capacity", { p_location: locationId }), null as number | null);
}

/** Largest group one experience can take at a venue (its own room, or the venue's largest session). */
export async function getExperienceMaxCapacity(locationId: string, experienceId: string): Promise<number | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOGUE_TAGS.locations, CATALOGUE_TAGS.sessions);
  return read("experience capacity", (sb) => sb.rpc("experience_max_capacity", { p_location: locationId, p_experience: experienceId }), null as number | null);
}

/** Experience card state, derived from data (never hardcoded). */
export function experienceState(exp: Experience, locations: Location[], bookableIds: string[]) {
  const offeredAt = locations.filter((l) => l.experience_ids.includes(exp.id));
  const bookableAt = offeredAt.filter((l) => bookableIds.includes(l.id));
  if (exp.status === "active" && bookableAt.some((l) => venuePrice(exp, l) != null)) {
    return { kind: "bookable" as const, locations: bookableAt };
  }
  const soonAt = offeredAt.filter((l) => l.status === "coming_soon" || l.status === "active");
  return { kind: "coming_soon" as const, locations: soonAt };
}
