import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

const STEPS = [
  { title: "Choose your studio", body: "Pick the Art I Do studio you'd like to visit." },
  { title: "Who's coming?", body: "The Duo for two, The Squad for four in the Splatter Room, or The Crew for 6 to 12. Tell us if anyone is under 18." },
  { title: "Pick a date and session", body: "See live availability and choose your two-and-a-half-hour session." },
  { title: "Book and pay by transfer", body: "Your name, email and allergies, then one bank transfer for the whole group." },
  { title: "Share your group code", body: "Each guest registers with their age range and allergies. No chasing." },
  { title: "Arrive: who are you today?", body: "Come 10 minutes early, pick a mystery number, then paint, eat and drink." },
];

export function Journey() {
  return (
    <div className="space-y-10">
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="relative rounded-[var(--radius-card)] bg-white p-6 text-ink">
            <span className="font-display text-6xl font-extrabold leading-none text-turquoise display-shadow">{i + 1}</span>
            <h3 className="mt-4 font-display text-xl font-extrabold uppercase text-turquoise-ink">{s.title}</h3>
            <p className="mt-2 text-ink-soft">{s.body}</p>
          </li>
        ))}
      </ol>
      <div className="flex justify-center">
        <Link href="/book" className={buttonClass("light", "lg")}>Let&apos;s do art</Link>
      </div>
    </div>
  );
}
