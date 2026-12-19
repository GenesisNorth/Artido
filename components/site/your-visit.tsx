import { Check } from "lucide-react";

const STEPS = [
  { title: "Arrive", body: "Check in, settle in and get comfortable." },
  { title: "Choose", body: "Pick your figurine or creative project." },
  { title: "Get set up", body: "Receive your materials and a little guidance." },
  { title: "Create", body: "Paint, experiment and enjoy the process." },
  { title: "Connect", body: "Enjoy the company and the atmosphere." },
  { title: "Take it home", body: "Leave with your creation and a memory worth keeping." },
];

const REMEMBER = [
  "No previous art experience needed.",
  "Arrive on time for your booked session, ideally 10 minutes early.",
  "Follow the team's safety and activity instructions.",
  "Treat materials and equipment with care.",
  "Respect other guests and their creative space.",
  "Our team is on hand if you need help.",
];

/** "What to expect when you arrive", from the brochure. */
export function YourVisit() {
  return (
    <div className="space-y-12">
      <ol className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="border-t-4 border-turquoise pt-4">
            <span className="font-display text-sm font-extrabold text-red">{String(i + 1).padStart(2, "0")}</span>
            <h3 className="mt-1 font-display text-2xl font-extrabold uppercase text-turquoise-ink">{s.title}</h3>
            <p className="mt-1 text-ink-soft">{s.body}</p>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-[var(--radius-card)] bg-turquoise p-8 text-white">
          <p className="font-display text-6xl font-extrabold leading-none display-shadow">30 min</p>
          <h3 className="mt-4 font-display text-xl font-extrabold uppercase">Character icebreaker in every session</h3>
          <p className="mt-2 text-white/90">
            The Art I Do Universe gets everyone warmed up and talking, even if you arrived as strangers.
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] bg-turquoise-tint p-8">
          <p className="font-display text-6xl font-extrabold leading-none text-turquoise-ink">Kids</p>
          <h3 className="mt-4 font-display text-xl font-extrabold uppercase text-turquoise-ink">are welcome too</h3>
          <p className="mt-2 text-ink-soft">
            We&apos;ll ask for ages when you book, so we can get the session right for everyone. Under-18s join
            daytime sessions; evenings are 18+.
          </p>
        </div>
      </div>

      <div>
        <h3 className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">A few things to remember</h3>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {REMEMBER.map((r) => (
            <li key={r} className="flex gap-3 text-ink-soft">
              <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-turquoise" /> {r}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
