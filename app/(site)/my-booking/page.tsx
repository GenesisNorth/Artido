import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHero, Section } from "@/components/ui/section";
import { LookupForm } from "@/components/booking/lookup-form";

export const metadata: Metadata = { title: "My booking", robots: { index: false } };

export default function MyBookingPage() {
  return (
    <>
      <PageHero eyebrow="My booking" title="Check your booking">
        Payment status, your group code and who&apos;s registered, any time.
      </PageHero>
      <Section tone="cream" inner="max-w-xl">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-[var(--radius-card)] bg-white" />}>
          <LookupForm />
        </Suspense>
        <p className="mt-6 text-center text-ink-soft">
          Got a group code from your organiser? <Link href="/register" className="font-semibold text-turquoise-deep underline">Register here</Link>.
        </p>
      </Section>
    </>
  );
}
