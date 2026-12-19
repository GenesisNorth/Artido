import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Clock, Mail, MapPin, MessageCircle, Navigation, Phone } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { Eyebrow, Heading, PageHero, Section } from "@/components/ui/section";
import { getLocations } from "@/lib/data/catalogue";
import { getPublicSettings } from "@/lib/data/site";
import { telHref, whatsappHref } from "@/lib/contact";
import { locationPhotos } from "@/lib/images";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = {
  title: "Contact",
  description: "Call, WhatsApp, email or send Art I Do a message. Find our studios in Victoria Island and Ikoyi, Lagos.",
};

const QUICK_LINKS = [
  { href: "/my-booking", title: "Manage a booking", body: "See your booking, upload a receipt or share your group code." },
  { href: "/register", title: "Register with a group code", body: "Got a code from your organiser? Add your details here." },
  { href: "/private-events", title: "Plan a private event", body: "Groups over 12, team days and celebrations." },
  { href: "/faq", title: "Read the FAQ", body: "Children, allergies, payment, parking and more." },
];

function directions(l: { address: string | null; map_url: string | null; name: string }) {
  if (l.map_url) return l.map_url;
  if (!l.address) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${l.name}, ${l.address}`)}`;
}

export default async function ContactPage() {
  const [{ settings }, locations] = await Promise.all([getPublicSettings(), getLocations()]);
  const studios = locations.filter((l) => l.status !== "inactive");

  const channels = [
    settings.phone && {
      icon: Phone,
      label: "Call us",
      value: settings.phone,
      href: telHref(settings.phone),
      external: false,
    },
    settings.whatsapp && {
      icon: MessageCircle,
      label: "WhatsApp",
      value: "Chat with the team",
      href: whatsappHref(settings.whatsapp, "Hi Art I Do! I'd like to know more."),
      external: true,
    },
    {
      icon: Mail,
      label: "Email",
      value: settings.enquiries_email,
      href: `mailto:${settings.enquiries_email}`,
      external: false,
    },
  ].filter((c): c is Exclude<typeof c, null | "" | false> => Boolean(c));

  return (
    <>
      <PageHero eyebrow="Contact" title="Let's talk">
        A question about a booking, allergies or a big celebration? Call, message or write to us. A real person
        from the studio will get back to you.
      </PageHero>

      <Section tone="cream">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          <div className="space-y-10">
            <div>
              <Eyebrow>Fastest ways to reach us</Eyebrow>
              <ul className="mt-5 space-y-4">
                {channels.map((c) => (
                  <li key={c.label}>
                    <a
                      href={c.href}
                      {...(c.external ? { target: "_blank", rel: "noopener" } : {})}
                      className="group flex items-center gap-4 rounded-[var(--radius-card)] bg-white p-5 text-ink shadow-[4px_4px_0_var(--color-red)] transition-transform hover:-translate-y-0.5 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                    >
                      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-turquoise text-white">
                        <c.icon aria-hidden className="size-6" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-display text-lg font-extrabold uppercase text-turquoise-ink">{c.label}</span>
                        <span className="block break-words text-ink-soft">{c.value}</span>
                      </span>
                      <ArrowRight aria-hidden className="size-5 shrink-0 text-turquoise transition-transform group-hover:translate-x-1" />
                    </a>
                  </li>
                ))}
              </ul>
              <p className="mt-5 flex items-start gap-2 text-sm text-ink-soft">
                <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-turquoise" />
                We reply to messages and emails within one working day, usually much sooner.
              </p>
            </div>

            <div>
              <Eyebrow>Quick answers</Eyebrow>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {QUICK_LINKS.map((q) => (
                  <li key={q.href}>
                    <Link
                      href={q.href}
                      className="block h-full rounded-2xl border-2 border-turquoise/20 bg-white/60 p-4 transition-colors hover:border-turquoise hover:bg-white"
                    >
                      <span className="flex items-center justify-between gap-2 font-semibold text-turquoise-ink">
                        {q.title} <ArrowRight aria-hidden className="size-4 shrink-0 text-turquoise" />
                      </span>
                      <span className="mt-1 block text-sm text-ink-soft">{q.body}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <Suspense fallback={<div className="min-h-[34rem] rounded-[var(--radius-card)] bg-white" />}>
            <ContactForm whatsapp={settings.whatsapp} />
          </Suspense>
        </div>
      </Section>

      {studios.length > 0 && (
        <Section tone="white">
          <Eyebrow>Visit us</Eyebrow>
          <Heading className="mt-3 mb-10">Our studios</Heading>
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {studios.map((l) => {
              const [cover] = locationPhotos(l);
              const map = directions(l);
              const soon = l.status === "coming_soon";
              return (
                <li key={l.id} className="flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-cream">
                  <div className="relative">
                    <Photo src={cover.src} alt={cover.alt} position={"position" in cover ? cover.position : undefined}
                      sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[16/10]" />
                    {soon && (
                      <span className="absolute left-4 top-4 rounded-full bg-red px-3 py-1 font-display text-xs font-extrabold uppercase tracking-wide text-white">
                        Coming soon
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-6">
                    <Link href={`/locations/${l.slug}`} className="font-display text-2xl font-extrabold uppercase leading-tight text-turquoise-ink hover:underline">
                      {l.name}
                    </Link>
                    <p className="flex gap-2 text-ink-soft">
                      <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-turquoise" />
                      {l.address ?? "Address to be announced"}
                    </p>
                    <div className="mt-auto flex flex-wrap gap-3 pt-2">
                      {map && (
                        <a href={map} target="_blank" rel="noopener" className={buttonClass("solid", "sm")}>
                          <Navigation aria-hidden className="size-4" /> Directions
                        </a>
                      )}
                      <Link href={`/locations/${l.slug}`} className={buttonClass("ghost", "sm", "border-2 border-turquoise")}>
                        Details
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <section className="bg-turquoise text-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-14 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Heading onBlue>Ready to paint?</Heading>
            <p className="mt-3 max-w-xl text-lg text-white/90">Pick a studio, a date and your people. We&apos;ll handle the rest.</p>
          </div>
          <Link href="/book" className={buttonClass("light", "lg")}>Let&apos;s do art</Link>
        </div>
      </section>
    </>
  );
}
