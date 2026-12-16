import type { Metadata } from "next";
import Link from "next/link";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { PageHero, Section } from "@/components/ui/section";
import { getLocations } from "@/lib/data/catalogue";
import { getPublicSettings } from "@/lib/data/site";
import { telHref, whatsappHref } from "@/lib/contact";

export const metadata: Metadata = { title: "Contact", description: "Call, WhatsApp or email Art I Do." };

export default async function ContactPage() {
  const [{ settings }, locations] = await Promise.all([getPublicSettings(), getLocations()]);
  const card = "flex flex-col gap-3 rounded-[var(--radius-card)] bg-white p-6";
  return (
    <>
      <PageHero eyebrow="Contact" title="Talk to us">
        Questions about a booking, allergies or a private event? We&apos;re happy to help.
      </PageHero>
      <Section tone="cream">
        <div className="grid gap-6 md:grid-cols-3">
          <div className={card}>
            <Phone aria-hidden className="size-8 text-turquoise" />
            <h2 className="font-display text-xl font-extrabold uppercase">Call</h2>
            {settings.phone ? <a href={telHref(settings.phone)} className="text-lg font-semibold underline">{settings.phone}</a>
              : <p className="text-ink-soft">Phone number coming soon</p>}
          </div>
          <div className={card}>
            <MessageCircle aria-hidden className="size-8 text-turquoise" />
            <h2 className="font-display text-xl font-extrabold uppercase">WhatsApp</h2>
            {settings.whatsapp ? <a href={whatsappHref(settings.whatsapp, "Hi Art I Do!")} target="_blank" rel="noopener" className={buttonClass("solid", "md", "self-start")}>Chat with us</a>
              : <p className="text-ink-soft">WhatsApp number coming soon</p>}
          </div>
          <div className={card}>
            <Mail aria-hidden className="size-8 text-turquoise" />
            <h2 className="font-display text-xl font-extrabold uppercase">Email</h2>
            <a href={`mailto:${settings.enquiries_email}`} className="break-all text-lg font-semibold underline">{settings.enquiries_email}</a>
          </div>
        </div>

        <h2 className="mt-16 mb-6 font-display text-3xl font-extrabold uppercase text-turquoise-ink">Our studios</h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {locations.filter((l) => l.status !== "inactive").map((l) => (
            <li key={l.id} className="rounded-[var(--radius-card)] bg-white p-6">
              <Link href={`/locations/${l.slug}`} className="font-display text-xl font-extrabold uppercase text-turquoise-ink hover:underline">{l.name}</Link>
              <p className="mt-2 flex gap-2 text-ink-soft"><MapPin aria-hidden className="mt-0.5 size-4 shrink-0" /> {l.address ?? "Coming soon · address to be announced"}</p>
            </li>
          ))}
        </ul>
        <p className="mt-10 text-ink-soft">
          Planning something bigger? <Link href="/private-events" className="font-semibold text-turquoise-deep underline">Send a private event enquiry</Link>.
        </p>
      </Section>
    </>
  );
}
