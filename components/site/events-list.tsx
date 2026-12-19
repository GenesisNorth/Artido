import Link from "next/link";
import { CalendarDays, MapPin, Users } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { eventPhoto } from "@/lib/images";
import { dateLong, naira } from "@/lib/format";
import { venuePrice, type EventItem, type Experience, type Location, type SessionTemplate } from "@/lib/data/catalogue";

export function EventsList({
  events,
  locations,
  experiences,
  sessions,
  limit,
}: {
  events: EventItem[];
  locations: Location[];
  experiences: Experience[];
  sessions: SessionTemplate[];
  limit?: number;
}) {
  const upcoming = events.slice(0, limit);

  if (upcoming.length === 0) {
    return (
      <p className="rounded-[var(--radius-card)] bg-white p-8 text-center text-lg text-ink-soft">
        New special-date sessions are on the way. Follow us to hear first.
      </p>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {upcoming.map((ev) => {
        const loc = locations.find((l) => l.id === ev.location_id);
        const exp = experiences.find((e) => e.id === ev.experience_id);
        const session = sessions.find((s) => s.id === ev.session_template_id);
        const price = ev.price_per_person ?? (exp ? venuePrice(exp, loc) : null);
        return (
          <article key={ev.id} className="flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-white text-ink">
            <Photo {...eventPhoto(ev)} sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[16/10]" />
            <div className="flex flex-1 flex-col gap-3 p-6">
              <h3 className="font-display text-2xl font-extrabold uppercase leading-tight text-turquoise-ink">{ev.title}</h3>
              <ul className="space-y-1.5 text-sm text-ink-soft">
                <li className="flex gap-2"><CalendarDays aria-hidden className="size-4 text-turquoise" /> {dateLong(ev.event_date)}{session ? ` · ${session.label}` : ""}</li>
                {loc && <li className="flex gap-2"><MapPin aria-hidden className="size-4 text-turquoise" /> {loc.name}</li>}
                {ev.capacity && <li className="flex gap-2"><Users aria-hidden className="size-4 text-turquoise" /> Up to {ev.capacity} guests</li>}
              </ul>
              {ev.description && <p className="text-ink-soft">{ev.description}</p>}
              <div className="mt-auto flex items-center justify-between gap-4 pt-3">
                <p><span className="font-display text-xl font-extrabold">{naira(price)}</span> <span className="text-sm text-ink-soft">per person</span></p>
                {loc && (
                  <Link
                    href={`/book?location=${loc.slug}&event=${ev.slug}`}
                    className={buttonClass("solid", "sm")}
                  >
                    Book
                  </Link>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
