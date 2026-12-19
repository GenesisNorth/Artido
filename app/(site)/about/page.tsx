import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase, Cake, Heart, Lightbulb, PartyPopper, Smile, Users, UsersRound } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { MOOD } from "@/lib/images";
import { Eyebrow, Heading, PageHero, Section } from "@/components/ui/section";

export const metadata: Metadata = {
  title: "About Us",
  description: "Art I Do is a creative experience studio in Lagos where art, play, people and unforgettable moments come together.",
};

const BELIEFS = [
  "Everyone has a creative side.",
  "Art should be accessible, enjoyable and free from pressure.",
  "Experiences are better when shared.",
  "Play is not just for children.",
  "The best memories are made when we try something different.",
];

const AUDIENCES = [
  { icon: Smile, title: "Friends", body: "Swap the usual hangout for something memorable." },
  { icon: Heart, title: "Date nights", body: "A creative date, an anniversary or time together." },
  { icon: UsersRound, title: "Families", body: "Fun that brings generations together. Kids welcome." },
  { icon: Cake, title: "Birthdays", body: "A celebration your guests will actually remember." },
  { icon: Briefcase, title: "Corporates", body: "A refreshing break and a chance for your team to connect." },
  { icon: Lightbulb, title: "Creatives", body: "New ideas, new materials, fresh inspiration." },
  { icon: Users, title: "Communities", body: "People brought together through art and conversation." },
  { icon: PartyPopper, title: "Event planners", body: "An interactive creative add-on for your next event." },
];

const DIFFERENT = [
  { title: "Creativity without pressure", body: "You don't need to be good at art. Just willing to try." },
  { title: "Experiences for everyone", body: "From quiet creative moments to energetic group fun." },
  { title: "A space to connect", body: "Designed for interaction, conversation and shared moments." },
  { title: "Something to take home", body: "Your experience doesn't end when you leave." },
  { title: "Thoughtfully curated", body: "Every visit should feel intentional and memorable." },
];

export default function AboutPage() {
  return (
    <>
      <PageHero eyebrow="About us" title="More than an art studio">
        It&apos;s a whole experience. Paint, play, laugh with your people and leave with something you made yourself.
      </PageHero>

      <Section tone="cream">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <Eyebrow>Welcome to Art I Do</Eyebrow>
            <Heading className="mt-3">Creativity should be experienced, not just admired.</Heading>
            <div className="mt-6 space-y-5 text-lg text-ink-soft">
              <p>
                Art I Do is a creative experience studio in Lagos where art, play, people and unforgettable moments
                come together. Pick up a paintbrush, try something new, get a little messy, laugh with friends and
                leave with something you made yourself.
              </p>
              <p>
                You don&apos;t need to be an artist or know where to start. We bring the materials, the atmosphere
                and the guidance. You bring your imagination.
              </p>
              <p>
                Find us at Sally&apos;s in Ikoyi and at the Art I Do Studio in Lekki Phase 1, home of the Splatter Room.
              </p>
            </div>
          </div>
          <Photo
            src={MOOD.about.src}
            alt={MOOD.about.alt}
            sizes="(min-width: 1024px) 45vw, 100vw"
            className="aspect-[4/3] rounded-[var(--radius-card)] shadow-[8px_8px_0_var(--color-red)]"
          />
        </div>
      </Section>

      <Section tone="blue">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:items-start">
          <div>
            <Eyebrow onBlue>What we believe</Eyebrow>
            <Heading onBlue className="mt-3">Create. Connect. Celebrate.</Heading>
          </div>
          <ol className="space-y-4">
            {BELIEFS.map((b, i) => (
              <li key={b} className="flex items-center gap-5 rounded-2xl bg-white/10 p-5 text-lg font-semibold sm:text-xl">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white font-display text-xl font-extrabold text-turquoise-ink">{i + 1}</span>
                {b}
              </li>
            ))}
          </ol>
        </div>
      </Section>

      <Section tone="white">
        <Eyebrow>Who it&apos;s for</Eyebrow>
        <Heading className="mt-3 mb-10">Bring your person. Or bring your people.</Heading>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {AUDIENCES.map(({ icon: Icon, title, body }) => (
            <li key={title} className="rounded-[var(--radius-card)] bg-cream p-6">
              <Icon aria-hidden className="size-8 text-turquoise" />
              <h3 className="mt-4 font-display text-xl font-extrabold uppercase text-turquoise-ink">{title}</h3>
              <p className="mt-2 text-ink-soft">{body}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="cream">
        <Eyebrow>What makes us different</Eyebrow>
        <Heading className="mt-3">We don&apos;t just give you an activity.</Heading>
        <p className="mt-4 text-xl font-semibold text-ink-soft">We create an atmosphere.</p>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {DIFFERENT.map((d, i) => (
            <li key={d.title} className="rounded-[var(--radius-card)] bg-white p-6">
              <span className="font-display text-4xl font-extrabold leading-none text-turquoise display-shadow">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-4 font-display text-lg font-extrabold uppercase leading-tight text-turquoise-ink">{d.title}</h3>
              <p className="mt-2 text-ink-soft">{d.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-14 text-center">
          <p className="font-display text-3xl font-extrabold uppercase text-turquoise-ink sm:text-4xl">Come for the art. Stay for the experience.</p>
          <div className="mt-8 flex flex-col justify-center gap-4 sm:flex-row">
            <Link href="/book" className={buttonClass("solid", "lg")}>Let&apos;s do art</Link>
            <Link href="/private-events" className={buttonClass("ghost", "lg", "border-2 border-turquoise")}>Plan a private event</Link>
          </div>
        </div>
      </Section>
    </>
  );
}
