import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingFlow } from "@/components/booking/booking-flow";
import type { FlowCatalogue } from "@/components/booking/types";
import {
  getAddons,
  getBookableLocationIds,
  getEvents,
  getExperiences,
  getLocationMaxCapacity,
  getLocations,
  getPackages,
} from "@/lib/data/catalogue";
import { getPublicSettings } from "@/lib/data/site";
import { cacheLife } from "next/cache";

export const metadata: Metadata = {
  title: "Book",
  description: "Book Art I Do: choose your studio, your group, a date and session, then pay by bank transfer.",
};

async function loadCatalogue(): Promise<FlowCatalogue> {
  "use cache";
  cacheLife("minutes");
  const [locations, experiences, packages, addons, events, bookableIds, { settings }] = await Promise.all([
    getLocations(), getExperiences(), getPackages(), getAddons(), getEvents(), getBookableLocationIds(), getPublicSettings(),
  ]);
  const visible = locations.filter((l) => l.status === "active" || l.status === "coming_soon");
  const caps = await Promise.all(visible.map((l) => getLocationMaxCapacity(l.id)));
  return {
    locations: visible.map((l, i) => ({
      id: l.id, slug: l.slug, name: l.name, area: l.area, address: l.address,
      status: l.status as "active" | "coming_soon",
      bookable: bookableIds.includes(l.id),
      maxCapacity: caps[i],
      experienceIds: l.experience_ids,
    })),
    experiences: experiences
      .filter((e) => e.status === "active" || e.status === "coming_soon")
      .map((e) => ({ id: e.id, slug: e.slug, name: e.name, short_desc: e.short_desc, price_per_person: e.status === "active" ? e.price_per_person : null, inclusions: e.inclusions })),
    packages,
    addons,
    events: events.map((e) => ({
      id: e.id, slug: e.slug, title: e.title, location_id: e.location_id, experience_id: e.experience_id,
      event_date: e.event_date, session_template_id: e.session_template_id, price_per_person: e.price_per_person,
    })),
    holdMinutes: settings.hold_minutes,
    windowDays: settings.booking_window_days,
    today: new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date()),
  };
}

export default async function BookPage() {
  const catalogue = await loadCatalogue();
  return (
    <div className="bg-cream">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:py-14">
        <p className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-red">Book your experience</p>
        <h1 className="mt-2 font-display text-5xl font-extrabold uppercase text-turquoise-ink sm:text-6xl">Let&apos;s do art</h1>
        <div className="mt-10">
          <Suspense fallback={<div className="min-h-[60vh] animate-pulse rounded-[var(--radius-card)] bg-white" />}>
            <BookingFlow catalogue={catalogue} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
