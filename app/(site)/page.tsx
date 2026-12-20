import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Eyebrow, Heading, Section } from "@/components/ui/section";
import { Photo } from "@/components/ui/photo";
import { MOOD } from "@/lib/images";
import { ExperienceCards } from "@/components/site/experience-cards";
import { IdentityCard } from "@/components/site/identity-card";
import { Journey } from "@/components/site/journey";
import { LocationCards } from "@/components/site/location-cards";
import { EventsList } from "@/components/site/events-list";
import { SHOW_WHATS_ON } from "@/lib/features";
import { GalleryGrid } from "@/components/site/gallery-grid";
import { FaqAccordion } from "@/components/site/faq-accordion";
import {
  getBookableLocationIds,
  getEvents,
  getExperiences,
  getFaq,
  getGallery,
  getLocations,
  getSessionTemplates,
} from "@/lib/data/catalogue";

export default async function HomePage() {
  const [experiences, locations, bookableIds, sessions, events, gallery, faq] = await Promise.all([
    getExperiences(),
    getLocations(),
    getBookableLocationIds(),
    getSessionTemplates(),
    getEvents(),
    getGallery(),
    getFaq(),
  ]);
  const splatterOpen = experiences.some((e) => e.slug === "the-splatter-room" && e.status === "active");

  return (
    <>
      {/* 1. Hero */}
      <section className="relative overflow-hidden bg-turquoise text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-16 pt-12 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:pb-24 lg:pt-20">
          <div>
            <h1 className="font-display text-[clamp(3rem,11vw,7.5rem)] font-extrabold uppercase leading-[0.88] display-shadow">
              Make.<br />Play.<br />Create.<br />Repeat.
            </h1>
            <p className="mt-8 max-w-xl text-lg sm:text-xl">
              More than an art studio. It&apos;s a whole experience. Come create, connect, paint, personalise,
              splatter, socialise and make memories at Art I Do.
            </p>
            <div className="mt-10 flex flex-col gap-4 sm:flex-row">
              <Link href="/book" className={buttonClass("light", "lg")}>Book your experience</Link>
              <Link href="#experiences" className={buttonClass("outline-light", "lg")}>Explore our experiences</Link>
            </div>
          </div>
          {/* TODO(client assets): swap for a photo or looping video of real guests once sessions are shot */}
          <Photo
            src={MOOD.hero.src}
            alt={MOOD.hero.alt}
            position={MOOD.hero.position}
            sizes="(min-width: 1024px) 45vw, 100vw"
            priority
            className="aspect-[4/5] w-full rounded-[var(--radius-card)] border-4 border-white shadow-[8px_8px_0_var(--color-red)] sm:aspect-[4/3] lg:aspect-[4/5]"
          />
        </div>
      </section>

      {/* 2. About */}
      <Section tone="cream" id="about" inner="max-w-5xl text-center">
        <Eyebrow>Create. Connect. Celebrate.</Eyebrow>
        <Heading className="mx-auto mt-4 max-w-4xl">Creativity should be experienced, not just admired.</Heading>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-ink-soft">
          Pick up a paintbrush, try something new, get a little messy, laugh with friends and leave with something
          you made yourself. You don&apos;t need to be an artist. We bring the materials, the atmosphere and the
          guidance. You bring your imagination.
        </p>
        <Link href="/about" className="mt-6 inline-block font-semibold text-turquoise-deep underline">More about Art I Do</Link>
      </Section>

      {/* 3. Who are you today? */}
      <Section tone="blue" id="who-are-you">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <Heading onBlue>Who are you today?</Heading>
            <p className="mt-6 max-w-xl text-lg">
              Before the paintbrushes come out, there&apos;s just one little thing. For the next 30 minutes, leave
              your everyday self behind. Pick a number, meet your new identity and get ready to enter the Art I Do
              Universe. You never know who you&apos;ll be today!
            </p>
            <p className="mt-6 inline-block rounded-full bg-white px-5 py-2 font-semibold text-turquoise-ink">
              Included in every standard booking, at no extra cost.
            </p>
          </div>
          <IdentityCard />
        </div>
      </Section>

      {/* 4. Experiences */}
      <Section tone="cream" id="experiences">
        <Eyebrow>Our experiences</Eyebrow>
        <Heading className="mt-3 mb-10">Pick your kind of fun</Heading>
        <ExperienceCards experiences={experiences} locations={locations} bookableIds={bookableIds} />
      </Section>

      {/* 5. Book your experience */}
      <Section tone="blue" id="how-it-works">
        <Eyebrow onBlue>Book your experience</Eyebrow>
        <Heading onBlue className="mt-3 mb-10">Six steps to your session</Heading>
        <Journey />
      </Section>

      {/* 6. Locations */}
      <Section tone="white" id="locations">
        <Eyebrow>Locations</Eyebrow>
        <Heading className="mt-3 mb-10">Find your studio</Heading>
        <LocationCards locations={locations} experiences={experiences} sessions={sessions} bookableIds={bookableIds} />
      </Section>

      {/* 7. What's on (hidden while SHOW_WHATS_ON is off) */}
      {SHOW_WHATS_ON && (
      <Section tone="cream" id="whats-on">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>What&apos;s on</Eyebrow>
            <Heading className="mt-3">Special-date sessions</Heading>
          </div>
          <Link href="/whats-on" className={buttonClass("ghost", "md")}>See all</Link>
        </div>
        <EventsList events={events} locations={locations} experiences={experiences} sessions={sessions} limit={3} />
      </Section>
      )}

      {/* 8. Private events teaser */}
      <section className="bg-turquoise-deep text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-20 lg:grid-cols-2 lg:gap-16">
          <Photo
            src={MOOD.teamEvent.src}
            alt={MOOD.teamEvent.alt}
            sizes="(min-width: 1024px) 45vw, 100vw"
            className="aspect-[3/2] rounded-[var(--radius-card)] border-4 border-white shadow-[8px_8px_0_var(--color-red)]"
          />
          <div className="space-y-6">
            <Heading onBlue className="text-5xl sm:text-6xl">Your people. Your space. Your experience.</Heading>
            <p className="text-lg">
              Team bonding, birthdays, bridal showers, brand activations and family celebrations. Tell us what
              you&apos;re planning and we&apos;ll put together a private Art I Do experience and a quotation.
            </p>
            <Link href="/private-events" className={buttonClass("light", "lg")}>Plan your private event</Link>
          </div>
        </div>
      </section>

      {/* 9. Gallery */}
      <Section tone="white" id="gallery">
        <Eyebrow>Gallery</Eyebrow>
        <Heading className="mt-3 mb-8">{gallery.length > 0 ? "Real sessions, real people" : "A taste of the experience"}</Heading>
        <GalleryGrid items={gallery.slice(0, 12)} showSplatter={splatterOpen} />
      </Section>

      {/* 10. FAQ */}
      <Section tone="cream" id="faq">
        <Eyebrow>FAQ</Eyebrow>
        <Heading className="mt-3 mb-10">Good questions</Heading>
        <FaqAccordion items={faq} />
      </Section>
    </>
  );
}
