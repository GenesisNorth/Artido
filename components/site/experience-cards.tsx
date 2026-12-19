import Link from "next/link";
import { Check, Clock, Sparkles } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { experiencePhoto } from "@/lib/images";
import { naira } from "@/lib/format";
import { experienceState, priceRange, type Experience, type Location } from "@/lib/data/catalogue";

/** Experience cards, driven by which experiences each location offers. */
export function ExperienceCards({
  experiences,
  locations,
  bookableIds,
}: {
  experiences: Experience[];
  locations: Location[];
  bookableIds: string[];
}) {
  const visible = experiences.filter((e) => e.status !== "inactive");

  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
      {visible.map((exp) => {
        const state = experienceState(exp, locations, bookableIds);
        const where = state.locations.map((l) => l.name);
        const range = priceRange(exp, state.locations);
        return (
          <article key={exp.id} className="flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[6px_6px_0_var(--color-turquoise)]">
            <Photo {...experiencePhoto(exp)} sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[4/3]" />
            <div className="flex flex-1 flex-col gap-4 p-6">
              <div className="flex flex-wrap items-center gap-2">
                {state.kind === "coming_soon" && (
                  <span className="rounded-full bg-red px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">Coming soon</span>
                )}
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-ink-soft">
                  <Clock aria-hidden className="size-4" /> {exp.duration_min / 60} hours
                </span>
              </div>
              <h3 className="font-display text-3xl font-extrabold uppercase leading-none text-turquoise-ink">{exp.name}</h3>
              <p className="text-ink-soft">{exp.description ?? exp.short_desc}</p>

              {exp.inclusions.length > 0 && (
                <ul className="space-y-1.5 text-sm">
                  {exp.inclusions.map((inc) => (
                    <li key={inc} className="flex gap-2">
                      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-turquoise" /> {inc}
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-auto space-y-4 pt-2">
                {state.kind === "bookable" ? (
                  <>
                    <p className="text-sm text-ink-soft">
                      <span className="block font-display text-2xl font-extrabold text-ink">{range && range.min !== range.max && "From "}{naira(range?.min ?? exp.price_per_person)}</span>
                      per person · at {where.join(" and ")}
                    </p>
                    <Link href={`/book?experience=${exp.slug}`} className={buttonClass("solid", "md", "w-full")}>
                      Book this experience
                    </Link>
                  </>
                ) : (
                  <p className="rounded-2xl bg-cream px-4 py-3 font-semibold text-turquoise-ink">
                    {where.length > 0 ? `Coming soon to the ${where.join(" and ")}` : "Coming soon"}
                  </p>
                )}
              </div>
            </div>
          </article>
        );
      })}

      <article className="flex flex-col justify-between gap-6 rounded-[var(--radius-card)] bg-turquoise p-6 text-white shadow-[6px_6px_0_var(--color-red)]">
        <div className="space-y-4">
          <Sparkles aria-hidden className="size-8" />
          <h3 className="font-display text-3xl font-extrabold uppercase leading-none display-shadow">Special events</h3>
          <p>
            More than 12 of you? Planning for your company, a birthday, a bridal shower or a celebration? We&apos;ll
            build a private Art I Do experience around your people.
          </p>
        </div>
        <Link href="/private-events" className={buttonClass("light", "md", "w-full")}>
          Plan your private event
        </Link>
      </article>
    </div>
  );
}
