import type { Metadata } from "next";
import { Eyebrow, Heading, PageHero, Section } from "@/components/ui/section";
import { YourVisit } from "@/components/site/your-visit";
import { ExperienceCards } from "@/components/site/experience-cards";
import { getBookableLocationIds, getExperiences, getLocations } from "@/lib/data/catalogue";

export const metadata: Metadata = {
  title: "Experiences",
  description: "Figurine Painting and the Splatter Room. Two-and-a-half-hour sessions with food, drinks and the Art I Do Universe icebreaker.",
};

export default async function ExperiencesPage() {
  const [experiences, locations, bookableIds] = await Promise.all([getExperiences(), getLocations(), getBookableLocationIds()]);
  return (
    <>
      <PageHero eyebrow="The Art I Do experience" title="Something for every mood and every occasion">
        Every standard session lasts two and a half hours, opens with the 30-minute Art I Do Universe icebreaker and includes
        food platters and drinks.
      </PageHero>
      <Section tone="cream">
        <ExperienceCards experiences={experiences} locations={locations} bookableIds={bookableIds} />
      </Section>
      <Section tone="white" id="your-visit">
        <Eyebrow>Your visit</Eyebrow>
        <Heading className="mt-3 mb-10">What to expect when you arrive</Heading>
        <YourVisit />
      </Section>
    </>
  );
}
