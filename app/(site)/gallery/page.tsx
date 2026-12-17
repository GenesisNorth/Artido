import type { Metadata } from "next";
import { PageHero, Section } from "@/components/ui/section";
import { GalleryGrid } from "@/components/site/gallery-grid";
import { getExperiences, getGallery } from "@/lib/data/catalogue";

export const metadata: Metadata = { title: "Gallery", description: "Photos and videos from real Art I Do sessions." };

export default async function GalleryPage() {
  const [items, experiences] = await Promise.all([getGallery(), getExperiences()]);
  const splatterOpen = experiences.some((e) => e.slug === "the-splatter-room" && e.status === "active");
  return (
    <>
      <PageHero eyebrow="Gallery" title={items.length > 0 ? "Real sessions, real people" : "A taste of the experience"} />
      <Section tone="white">
        <GalleryGrid items={items} showSplatter={splatterOpen} />
      </Section>
    </>
  );
}
