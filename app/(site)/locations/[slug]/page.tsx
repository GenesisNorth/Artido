import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, MapPin, ParkingCircle, Users, UtensilsCrossed } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { locationPhotos } from "@/lib/images";
import { Eyebrow, Heading, Section } from "@/components/ui/section";
import {
  getBookableLocationIds,
  getExperiences,
  getExperienceMaxCapacity,
  venuePrice,
  getLocations,
  getSessionTemplates,
} from "@/lib/data/catalogue";
import { telHref, whatsappHref } from "@/lib/contact";
import { naira } from "@/lib/format";

export async function generateStaticParams() {
  const locations = await getLocations();
  const slugs = locations.filter((l) => l.status !== "inactive").map((l) => ({ slug: l.slug }));
  return slugs.length ? slugs : [{ slug: "romeos-house" }];
}

export async function generateMetadata({ params }: PageProps<"/locations/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const loc = (await getLocations()).find((l) => l.slug === slug);
  return { title: loc?.name ?? "Location", description: loc?.address ?? undefined };
}

export default async function LocationPage({ params }: PageProps<"/locations/[slug]">) {
  const { slug } = await params;
  const [locations, experiences, sessions, bookableIds] = await Promise.all([
    getLocations(), getExperiences(), getSessionTemplates(), getBookableLocationIds(),
  ]);
  const loc = locations.find((l) => l.slug === slug && l.status !== "inactive");
  if (!loc) notFound();
  const offers = experiences.filter((e) => loc.experience_ids.includes(e.id) && e.status !== "inactive");
  const caps = (await Promise.all(offers.map(async (e) => ({ name: e.name, cap: await getExperienceMaxCapacity(loc.id, e.id) }))))
    .filter((c) => c.cap != null);
  const bookable = bookableIds.includes(loc.id);
  const soon = loc.status === "coming_soon";
  const hours = Object.entries(loc.hours ?? {});

  return (
    <>
      <section className="bg-turquoise text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-16 pt-12 lg:grid-cols-2 lg:items-center">
          <div>
            <Eyebrow onBlue>{soon ? "Coming soon" : loc.area ?? "Studio"}</Eyebrow>
            <Heading as="h1" onBlue className="mt-3">{loc.name}</Heading>
            {loc.tagline && <p className="mt-4 text-xl font-semibold">{loc.tagline}</p>}
            <p className="mt-6 flex gap-2 text-lg"><MapPin aria-hidden className="mt-1 size-5 shrink-0" /> {loc.address ?? "Address to be announced"}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {bookable ? (
                <Link href={`/book?location=${loc.slug}`} className={buttonClass("light", "lg")}>Book at this location</Link>
              ) : (
                <span className="rounded-full bg-white/15 px-6 py-3 font-semibold">{soon ? "Opening soon" : "Bookings opening soon"}</span>
              )}
              {loc.map_url && (
                <a href={loc.map_url} target="_blank" rel="noopener" className={buttonClass("outline-light", "lg")}>Open in Maps</a>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {locationPhotos(loc).map((photo, i) => (
              <Photo
                key={i}
                {...photo}
                priority={i === 0}
                sizes={i === 0 ? "(min-width: 1024px) 45vw, 100vw" : "(min-width: 1024px) 22vw, 50vw"}
                className={i === 0 ? "col-span-2 aspect-[16/10] rounded-[var(--radius-card)]" : "aspect-square rounded-2xl"}
              />
            ))}
          </div>
        </div>
      </section>

      <Section tone="cream">
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <h2 className="font-display text-3xl font-extrabold uppercase text-turquoise-ink">What you can do here</h2>
            {offers.length === 0 && <p className="text-ink-soft">Experiences will be announced soon.</p>}
            {offers.map((e) => (
              <div key={e.id} className="rounded-[var(--radius-card)] bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">{e.name}</h3>
                  {e.status === "active" && venuePrice(e, loc) ? (
                    <span className="font-display text-xl font-extrabold">{naira(venuePrice(e, loc))} <span className="text-sm font-normal text-ink-soft">per person</span></span>
                  ) : (
                    <span className="rounded-full bg-red px-3 py-1 text-xs font-bold uppercase text-white">Coming soon</span>
                  )}
                </div>
                <p className="mt-3 text-ink-soft">{e.description}</p>
              </div>
            ))}

            <div className="rounded-[var(--radius-card)] bg-white p-6">
              <h2 className="flex items-center gap-2 font-display text-2xl font-extrabold uppercase text-turquoise-ink">
                <UtensilsCrossed aria-hidden className="size-6 text-turquoise" /> Food and drinks
              </h2>
              <p className="mt-3 whitespace-pre-line text-ink-soft">
                {loc.food_info ?? "Food platters and drinks are included in every standard booking. The menu and dietary details for this venue will be published here before you book."}
              </p>
            </div>
          </div>

          <aside className="space-y-4">
            <div className="rounded-[var(--radius-card)] bg-white p-6">
              <h2 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">Good to know</h2>
              <ul className="mt-4 space-y-4 text-sm">
                <li className="flex gap-3"><Users aria-hidden className="size-5 shrink-0 text-turquoise" /><span><strong>Guests per session:</strong> {caps.length === 0 ? "to be confirmed" : caps.length === 1 ? `up to ${caps[0].cap}` : caps.map((c) => `${c.name} up to ${c.cap}`).join(" · ")}</span></li>
                {!soon && <li className="flex gap-3"><Clock aria-hidden className="size-5 shrink-0 text-turquoise" /><span><strong>Sessions:</strong><br />{sessions.filter((s) => !loc.closed_session_ids.includes(s.id)).map((s) => <span key={s.id} className="block">{s.label}{s.open_to_under_18 && !loc.adults_only ? "" : " (18+)"}</span>)}</span></li>}
                {hours.length > 0 && <li className="flex gap-3"><Clock aria-hidden className="size-5 shrink-0 text-turquoise" /><span><strong>Opening hours:</strong>{hours.map(([d, h]) => <span key={d} className="block">{d}: {h}</span>)}</span></li>}
                <li className="flex gap-3"><ParkingCircle aria-hidden className="size-5 shrink-0 text-turquoise" /><span><strong>Parking:</strong> {loc.parking_info ?? "Varies by venue. Message us on WhatsApp and we'll tell you what to expect."}</span></li>
              </ul>
            </div>
            {(loc.phone || loc.whatsapp) && (
              <div className="rounded-[var(--radius-card)] bg-white p-6 text-sm">
                <h2 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">Contact</h2>
                {loc.phone && <a className="mt-3 block font-semibold underline" href={telHref(loc.phone)}>{loc.phone}</a>}
                {loc.whatsapp && <a className="mt-2 block font-semibold underline" href={whatsappHref(loc.whatsapp)} target="_blank" rel="noopener">WhatsApp</a>}
              </div>
            )}
          </aside>
        </div>
      </Section>
    </>
  );
}
