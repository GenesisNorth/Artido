import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SHOW_WHATS_ON } from "@/lib/features";
import { Eyebrow, Heading, PageHero, Section } from "@/components/ui/section";
import { BeyondTheBrush } from "@/components/site/beyond-the-brush";
import { EventsList } from "@/components/site/events-list";
import { getEvents, getExperiences, getLocations, getSessionTemplates } from "@/lib/data/catalogue";

export const metadata: Metadata = { title: "What's On", description: "Special-date sessions, the Art I Do After Hours dinner series, Gratitude Stories and Creative Dining in Lagos." };

export default async function WhatsOnPage() {
  if (!SHOW_WHATS_ON) notFound();
  const [events, locations, experiences, sessions] = await Promise.all([getEvents(), getLocations(), getExperiences(), getSessionTemplates()]);
  return (
    <>
      <PageHero eyebrow="What's on" title="Special-date sessions">
        Figurine sessions on dates worth celebrating, from Christmas gift-making onwards. Same two and a half hours, same
        icebreaker, a little extra magic.
      </PageHero>
      <Section tone="cream">
        <EventsList events={events} locations={locations} experiences={experiences} sessions={sessions} />
      </Section>
      <Section tone="white" id="beyond-the-brush">
        <Eyebrow>Events, collaborations and experiences</Eyebrow>
        <Heading className="mt-3 mb-10">Beyond the brush</Heading>
        <BeyondTheBrush />
      </Section>
    </>
  );
}
