import type { Metadata } from "next";
import { PageHero, Section } from "@/components/ui/section";
import { EventsList } from "@/components/site/events-list";
import { getEvents, getExperiences, getLocations, getSessionTemplates } from "@/lib/data/catalogue";

export const metadata: Metadata = { title: "What's On", description: "Figurine sessions on special dates at Art I Do, Lagos." };

export default async function WhatsOnPage() {
  const [events, locations, experiences, sessions] = await Promise.all([getEvents(), getLocations(), getExperiences(), getSessionTemplates()]);
  return (
    <>
      <PageHero eyebrow="What's on" title="Special-date sessions">
        Figurine sessions on dates worth celebrating, from Christmas gift-making onwards. Same two hours, same
        icebreaker, a little extra magic.
      </PageHero>
      <Section tone="cream">
        <EventsList events={events} locations={locations} experiences={experiences} sessions={sessions} />
      </Section>
    </>
  );
}
