import type { Metadata } from "next";
import { PageHero, Section } from "@/components/ui/section";
import { CodeForm } from "@/components/booking/code-form";

export const metadata: Metadata = { title: "Register with a group code", robots: { index: false } };

export default function RegisterPage() {
  return (
    <>
      <PageHero eyebrow="Got a group code?" title="Register for your session">
        Your organiser has paid for the group. Add yourself, your age range and any allergies, so we can get
        everything ready.
      </PageHero>
      <Section tone="cream" inner="max-w-xl">
        <CodeForm />
      </Section>
    </>
  );
}
