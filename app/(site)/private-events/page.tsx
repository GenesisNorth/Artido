import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Briefcase, Cake, Gem, Megaphone, PartyPopper, Sparkles, Users, GraduationCap, Heart, Camera } from "lucide-react";
import { Eyebrow, Heading, Section } from "@/components/ui/section";
import { Photo } from "@/components/ui/photo";
import { MOOD } from "@/lib/images";
import { getLocations } from "@/lib/data/catalogue";
import { getPublicSettings } from "@/lib/data/site";
import { EnquiryForm } from "./enquiry-form";

export const metadata: Metadata = {
  title: "Private Events",
  description: "Corporate team bonding, birthdays, bridal showers and celebrations at Art I Do, Lagos. Enquire for a quotation.",
};

const OCCASIONS = [
  { icon: Briefcase, label: "Corporate team bonding" },
  { icon: Cake, label: "Birthdays" },
  { icon: Gem, label: "Bridal showers and hen parties" },
  { icon: PartyPopper, label: "Private parties" },
  { icon: Users, label: "Networking events" },
  { icon: Megaphone, label: "Brand activations" },
  { icon: Camera, label: "Influencer events" },
  { icon: Heart, label: "Family celebrations" },
  { icon: GraduationCap, label: "University and student events" },
  { icon: Sparkles, label: "Custom creative events" },
];

const CORPORATE = ["Team bonding", "Staff appreciation", "Departmental outings", "Leadership retreats", "Company celebrations", "Networking gatherings"];

const PARTNERS = [
  "Restaurants and hospitality", "Corporate organisations", "Event planners",
  "Lifestyle and entertainment brands", "Creatives and community groups", "Brand and experience partners",
];

const IDEAS = [
  { image: MOOD.whosWho, title: "Who you are today", body: "The 30-minute icebreaker where coworkers drop their job titles and play mystery characters." },
  { image: MOOD.passTheFigurine, title: "Pass the figurine", body: "Paint for 15 minutes, then pass your piece to the left when the beat drops." },
  { image: MOOD.splatter, title: "Splatter Room stress relief", body: "Teams suit up and throw paint to a custom playlist.", soon: "At the Art I Do Studio, Lekki Phase 1" },
];

export default async function PrivateEventsPage() {
  const [locations, { settings }] = await Promise.all([getLocations(), getPublicSettings()]);
  const options = locations.filter((l) => l.status !== "inactive").map(({ id, slug, name }) => ({ id, slug, name }));

  return (
    <>
      <section className="bg-turquoise text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-12 sm:pb-20 sm:pt-16 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
          <div>
          <Eyebrow onBlue>Private events</Eyebrow>
          <Heading as="h1" onBlue className="mt-3">Your people. Your space. Your experience.</Heading>
          <p className="mt-6 max-w-2xl text-lg">
            Tell us what you&apos;re planning. We&apos;ll design the session, prepare a quotation and send payment
            instructions once you accept it. Private events are never sold at an automatic price.
          </p>
          <a href="#enquire" className="mt-8 inline-flex h-14 items-center rounded-full bg-white px-8 font-display text-lg font-extrabold uppercase tracking-wide text-turquoise-ink shadow-[var(--shadow-pop-sm)]">
            Plan your private event
          </a>
          </div>
          <Photo
            src={MOOD.privateHero.src}
            alt={MOOD.privateHero.alt}
            position={MOOD.privateHero.position}
            sizes="(min-width: 1024px) 45vw, 100vw"
            priority
            className="aspect-[4/3] rounded-[var(--radius-card)] border-4 border-white shadow-[8px_8px_0_var(--color-red)]"
          />
        </div>
      </section>

      <Section tone="cream">
        <Heading className="mb-8">Made for</Heading>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {OCCASIONS.map(({ icon: Icon, label }) => (
            <li key={label} className="flex flex-col gap-3 rounded-2xl bg-white p-5 font-semibold">
              <Icon aria-hidden className="size-7 text-turquoise" /> {label}
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="blue">
        <Eyebrow onBlue>Team bonding ideas</Eyebrow>
        <Heading onBlue className="mt-3 mb-10">Three ways to break the ice</Heading>
        <div className="grid gap-6 md:grid-cols-3">
          {IDEAS.map((idea) => (
            <article key={idea.title} className="overflow-hidden rounded-[var(--radius-card)] bg-white text-ink">
              <Photo
                src={idea.image.src}
                alt={idea.image.alt}
                position={idea.image.position}
                sizes="(min-width: 768px) 33vw, 100vw"
                className="aspect-[3/2]"
              />
              <div className="p-6">
              <h3 className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">{idea.title}</h3>
              <p className="mt-3 text-ink-soft">{idea.body}</p>
              {idea.soon && <p className="mt-4 inline-block rounded-full bg-turquoise px-3 py-1 text-xs font-bold uppercase text-white">{idea.soon}</p>}
              </div>
            </article>
          ))}
        </div>
      </Section>

      <Section tone="cream" id="corporate">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <Eyebrow>Corporate and team experiences</Eyebrow>
            <Heading className="mt-3">Bring your team together, differently.</Heading>
            <p className="mt-5 text-lg text-ink-soft">
              Forget the usual team-building routine. Creative sessions that build collaboration, communication and
              connection outside the boardroom.
            </p>
          </div>
          <ul className="flex flex-wrap gap-3">
            {CORPORATE.map((c) => (
              <li key={c} className="rounded-full bg-white px-5 py-3 font-semibold text-turquoise-ink ring-1 ring-turquoise/30">{c}</li>
            ))}
          </ul>
        </div>
      </Section>

      <Section tone="white" id="partner">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <Eyebrow>Partnerships and collaborations</Eyebrow>
            <Heading className="mt-3">Let&apos;s create something together.</Heading>
            <p className="mt-5 text-lg text-ink-soft">
              We love working with people, businesses and organisations who share our passion for creativity and
              memorable experiences.
            </p>
            <Link href="/contact?topic=partnership" className={buttonClass("solid", "lg", "mt-8")}>Talk partnerships</Link>
          </div>
          <ul className="flex flex-wrap gap-3">
            {PARTNERS.map((p) => (
              <li key={p} className="rounded-full bg-turquoise-tint px-5 py-3 font-semibold text-turquoise-ink">{p}</li>
            ))}
          </ul>
        </div>
      </Section>

      <Section tone="cream" id="enquire" inner="max-w-4xl">
        <Heading className="mb-3">Tell us about your event</Heading>
        <p className="mb-8 text-ink-soft">We reply to every enquiry with a quotation: total, deposit, expiry date and payment terms.</p>
        <Suspense fallback={<div className="h-[60rem] animate-pulse rounded-[var(--radius-card)] bg-white" />}>
          <EnquiryForm locations={options} whatsapp={settings.whatsapp} />
        </Suspense>
      </Section>
    </>
  );
}
