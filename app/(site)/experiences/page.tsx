import type { Metadata } from "next";
import { PageHero, Section } from "@/components/ui/section";
import { ExperienceCards } from "@/components/site/experience-cards";
import { getBookableLocationIds, getExperiences, getLocations } from "@/lib/data/catalogue";

export const metadata: Metadata = {
  title: "Experiences",
  description: "Figurine Painting now, The Splatter Room coming soon. Two-hour sessions with food, drinks and the Art I Do Universe icebreaker.",
};

export default async function ExperiencesPage() {
  const [experiences, locations, bookableIds] = await Promise.all([getExperiences(), getLocations(), getBookableLocationIds()]);
  return (
    <>
      <PageHero eyebrow="Our experiences" title="Create, connect, take it home">
        Every standard session lasts two hours, opens with the 30-minute Art I Do Universe icebreaker and includes
        food platters and drinks.
      </PageHero>
      <Section tone="cream">
        <ExperienceCards experiences={experiences} locations={locations} bookableIds={bookableIds} />
      </Section>
    </>
  );
}
