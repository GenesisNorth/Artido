import type { Metadata } from "next";
import { PageHero, Section } from "@/components/ui/section";
import { FaqAccordion } from "@/components/site/faq-accordion";
import { getFaq } from "@/lib/data/catalogue";

export const metadata: Metadata = { title: "FAQ", description: "Everything you need to know before your Art I Do session." };

export default async function FaqPage() {
  const items = await getFaq();
  return (
    <>
      <PageHero eyebrow="FAQ" title="Good questions">Can&apos;t find your answer? Message us on WhatsApp or email us.</PageHero>
      <Section tone="cream">
        <FaqAccordion items={items} />
      </Section>
    </>
  );
}
