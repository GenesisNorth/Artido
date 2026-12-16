import type { Metadata } from "next";
import { PageHero, Section } from "@/components/ui/section";
import { LocationCards } from "@/components/site/location-cards";
import { getBookableLocationIds, getExperiences, getLocations, getSessionTemplates } from "@/lib/data/catalogue";

export const metadata: Metadata = {
  title: "Locations",
  description: "Art I Do studios in Victoria Island and Ikoyi, Lagos, with the Art I Do Studio coming soon.",
};

export default async function LocationsPage() {
  const [locations, experiences, sessions, bookableIds] = await Promise.all([
    getLocations(), getExperiences(), getSessionTemplates(), getBookableLocationIds(),
  ]);
  return (
    <>
      <PageHero eyebrow="Locations" title="Find your studio">
        Choose where you&apos;d like to create. Every studio runs the same two-hour Art I Do experience.
      </PageHero>
      <Section tone="cream">
        <LocationCards locations={locations} experiences={experiences} sessions={sessions} bookableIds={bookableIds} />
      </Section>
    </>
  );
}
