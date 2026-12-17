import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { MOOD } from "@/lib/images";
import { Eyebrow, Heading, PageHero, Section } from "@/components/ui/section";

export const metadata: Metadata = { title: "About Us", description: "Art I Do is a creative studio and social experience in Lagos." };

const VALUES = [
  { image: MOOD.comeAsYouAre, title: "Come as you are", body: "No experience, no pressure, no grades. Just you, your people and a brush." },
  { image: MOOD.makeItSocial, title: "Make it social", body: "Every session starts with the Art I Do Universe, so strangers become characters and characters become friends." },
  { image: MOOD.takeItHome, title: "Take it home", body: "You leave with something you made, and a story about who you were for two hours." },
];

export default function AboutPage() {
  return (
    <>
      <PageHero eyebrow="About us" title="More than an art studio">
        Art I Do is a destination for creativity, connection, entertainment and memorable moments in Lagos.
      </PageHero>
      <Section tone="cream">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="space-y-6 text-lg text-ink-soft">
            <p>
              Art I Do makes creativity accessible, exciting and social. It&apos;s a space to step outside everyday
              routines, connect with others and take a creation home.
            </p>
            <p>
              Guests paint figurines today at our partner venues in Victoria Island and Ikoyi, with food platters and
              drinks on the table. The Splatter Room arrives with the Art I Do Studio.
            </p>
            <p className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">
              Come as you are. Leave with a creation and a memory.
            </p>
          </div>
          <Photo
            src={MOOD.about.src}
            alt={MOOD.about.alt}
            sizes="(min-width: 1024px) 45vw, 100vw"
            className="aspect-[4/3] rounded-[var(--radius-card)] shadow-[8px_8px_0_var(--color-red)]"
          />
        </div>
      </Section>
      <Section tone="white">
        <Eyebrow>What we&apos;re about</Eyebrow>
        <Heading className="mt-3 mb-10">The Art I Do way</Heading>
        <div className="grid gap-6 md:grid-cols-3">
          {VALUES.map((v) => (
            <div key={v.title} className="overflow-hidden rounded-[var(--radius-card)] bg-cream">
              <Photo
                src={v.image.src}
                alt={v.image.alt}
                position={v.image.position}
                sizes="(min-width: 768px) 33vw, 100vw"
                className="aspect-[4/3]"
              />
              <div className="p-6">
              <h3 className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">{v.title}</h3>
              <p className="mt-3 text-ink-soft">{v.body}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-12 flex justify-center">
          <Link href="/book" className={buttonClass("solid", "lg")}>Let&apos;s do art</Link>
        </div>
      </Section>
    </>
  );
}
