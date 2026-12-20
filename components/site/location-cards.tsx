import Link from "next/link";
import { Clock, MapPin, Phone, Users, UtensilsCrossed } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { locationPhotos } from "@/lib/images";
import {
  getLocationMaxCapacity,
  type Experience,
  type Location,
  type SessionTemplate,
} from "@/lib/data/catalogue";
import { telHref } from "@/lib/contact";

/** One card per active / coming-soon location. Never a hardcoded count. */
export async function LocationCards({
  locations,
  experiences,
  sessions,
  bookableIds,
}: {
  locations: Location[];
  experiences: Experience[];
  sessions: SessionTemplate[];
  bookableIds: string[];
}) {
  const visible = locations.filter((l) => l.status !== "inactive");
  const capacities = await Promise.all(visible.map((l) => getLocationMaxCapacity(l.id)));

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      {visible.map((loc, i) => {
        const offers = experiences.filter((e) => loc.experience_ids.includes(e.id));
        const soon = loc.status === "coming_soon";
        const bookable = bookableIds.includes(loc.id);
        const cap = capacities[i];
        const [cover, second, third] = locationPhotos(loc);
        return (
          <article
            key={loc.id}
            className="flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-white text-ink shadow-[6px_6px_0_var(--color-red)]"
          >
            <div className="grid grid-cols-3 gap-1">
              <Photo {...cover} sizes="(min-width: 1024px) 33vw, 66vw" className="col-span-2 row-span-2 min-h-full" />
              <Photo {...second} sizes="(min-width: 1024px) 16vw, 33vw" className="aspect-square" />
              <Photo {...third} sizes="(min-width: 1024px) 16vw, 33vw" className="aspect-square" />
            </div>
            <div className="flex flex-1 flex-col gap-5 p-6">
              <div>
                {soon && (
                  <span className="mb-3 inline-block rounded-full bg-red px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
                    Coming soon
                  </span>
                )}
                <h3 className="font-display text-3xl font-extrabold uppercase leading-none text-turquoise-ink">
                  <Link href={`/locations/${loc.slug}`} className="hover:underline">{loc.name}</Link>
                </h3>
                {loc.tagline && <p className="mt-2 font-semibold text-red">{loc.tagline}</p>}
              </div>

              <ul className="space-y-3 text-sm">
                <li className="flex gap-3">
                  <MapPin aria-hidden className="size-5 shrink-0 text-turquoise" />
                  <span>{loc.address ?? "Address to be announced"}</span>
                </li>
                <li className="flex gap-3">
                  <span aria-hidden className="mt-0.5 size-5 shrink-0 text-center font-bold text-turquoise">✦</span>
                  <span>
                    <strong>Experiences:</strong>{" "}
                    {offers.length ? offers.map((o) => o.name).join(", ") : "To be announced"}
                  </span>
                </li>
                <li className="flex gap-3">
                  <Users aria-hidden className="size-5 shrink-0 text-turquoise" />
                  <span>
                    <strong>Guests per session:</strong> {cap ? `Up to ${cap}` : "To be confirmed"}
                  </span>
                </li>
                {!soon && (
                  <li className="flex gap-3">
                    <Clock aria-hidden className="size-5 shrink-0 text-turquoise" />
                    <span>
                      <strong>Sessions:</strong> {sessions.filter((s) => !loc.closed_session_ids.includes(s.id)).map((s) => s.label).join(" · ")}
                      {loc.adults_only && <span className="mt-1 block font-semibold">18+ at every session</span>}
                    </span>
                  </li>
                )}
                <li className="flex gap-3">
                  <UtensilsCrossed aria-hidden className="size-5 shrink-0 text-turquoise" />
                  <span>
                    <strong>Food and drinks:</strong> {loc.food_info ?? "Food platters and drinks are included. Menu details coming soon."}
                  </span>
                </li>
                {loc.phone && (
                  <li className="flex gap-3">
                    <Phone aria-hidden className="size-5 shrink-0 text-turquoise" />
                    <a href={telHref(loc.phone)} className="font-semibold underline">{loc.phone}</a>
                  </li>
                )}
              </ul>

              <div className="mt-auto flex flex-col gap-3 pt-2 sm:flex-row">
                {bookable ? (
                  <Link href={`/book?location=${loc.slug}`} className={buttonClass("solid", "md", "flex-1")}>
                    Book at this location
                  </Link>
                ) : (
                  <p className="flex-1 rounded-2xl bg-cream px-4 py-3 text-center font-semibold text-turquoise-ink">
                    {soon ? "Opening soon" : "Bookings opening soon"}
                  </p>
                )}
                <Link href={`/locations/${loc.slug}`} className={buttonClass("ghost", "md")}>
                  Details
                </Link>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
