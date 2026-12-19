import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

/** Signature series and collaborations from the brochure. Enquiry-led, not booked online. */
export function BeyondTheBrush() {
  return (
    <div className="space-y-6">
      <article className="rounded-[var(--radius-card)] bg-turquoise p-8 text-white sm:p-10">
        <p className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-white/85">Signature dinner series</p>
        <h3 className="mt-3 font-display text-4xl font-extrabold uppercase leading-none display-shadow sm:text-5xl">Art I Do After Hours</h3>
        <p className="mt-4 text-xl font-semibold">Good food. Great conversations. Creative connections.</p>
        <p className="mt-3 max-w-2xl text-white/90">
          A premium, intimate dinner and painting experience that brings interesting people together around one
          table: entrepreneurs, creatives, professionals and anyone who enjoys meaningful conversation.
        </p>
        <p className="mt-6 inline-flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-2xl bg-white px-5 py-3 text-ink">
          <span className="font-display text-lg font-extrabold uppercase text-turquoise-ink">Off the Record</span>
          <span>The conversations behind the public persona.</span>
        </p>
        <div className="mt-8">
          <Link href="/contact?topic=general" className={buttonClass("light", "md")}>Ask about the next dinner</Link>
        </div>
      </article>

      <div className="grid gap-6 md:grid-cols-2">
        <article className="rounded-[var(--radius-card)] bg-white p-8">
          <h3 className="font-display text-3xl font-extrabold uppercase text-turquoise-ink">Gratitude Stories</h3>
          <p className="mt-2 font-semibold text-red">Give what you can. Take what you need.</p>
          <p className="mt-3 text-ink-soft">
            Pause, reflect and share through meaningful conversations and gratitude cards. Celebrate the good and
            remind someone that they are seen.
          </p>
        </article>
        <article className="rounded-[var(--radius-card)] bg-white p-8">
          <h3 className="font-display text-3xl font-extrabold uppercase text-turquoise-ink">Creative Dining</h3>
          <p className="mt-2 font-semibold text-red">Dinner plans, reimagined.</p>
          <p className="mt-3 text-ink-soft">
            Through selected restaurant collaborations: the restaurant brings the food and hospitality, we bring the
            creativity and experience.
          </p>
          <Link href="/contact?topic=partnership" className="mt-4 inline-block font-semibold text-turquoise-deep underline">
            Restaurants: work with us
          </Link>
        </article>
      </div>
    </div>
  );
}
