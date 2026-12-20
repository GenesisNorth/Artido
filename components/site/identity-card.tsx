"use client";

import { useState } from "react";
import { RotateCw } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Icebreaker teaser: a mystery number card that flips to an example character.
 * Example character only; real cards are revealed at the studio.
 */
export function IdentityCard({ compact = false }: { compact?: boolean }) {
  const [flipped, setFlipped] = useState(false);

  return (
    <div className="flex flex-col items-center gap-5">
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        aria-pressed={flipped}
        aria-label={flipped ? "Show the mystery number" : "Flip the card to meet an example character"}
        className={cn("group relative [perspective:1200px]", compact ? "h-[21rem] w-60" : "h-[26rem] w-72 sm:w-80")}
      >
        <span
          className="absolute inset-0 transition-transform duration-700 [transform-style:preserve-3d] motion-reduce:transition-none"
          style={{ transform: flipped ? "rotateY(180deg)" : "none" }}
        >
          {/* Front: mystery number */}
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-[var(--radius-card)] border-4 border-white bg-red text-white shadow-[8px_8px_0_var(--color-turquoise-ink)] [backface-visibility:hidden]">
            <span className="font-display text-sm font-extrabold uppercase tracking-[0.3em]">Mystery number</span>
            <span className={cn("font-display font-extrabold leading-none", compact ? "text-[6.5rem]" : "text-[9rem]")}>07</span>
            <span className="text-sm font-semibold opacity-90">Who are you today?</span>
          </span>
          {/* Back: example character */}
          <span className={cn("absolute inset-0 flex flex-col rounded-[var(--radius-card)] border-4 border-turquoise bg-cream text-left text-ink shadow-[8px_8px_0_var(--color-red)] [backface-visibility:hidden] [transform:rotateY(180deg)]", compact ? "gap-2 p-4" : "gap-3 p-6")}>
            <span className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-red">No. 07 · Example</span>
            <span className={cn("font-display font-extrabold uppercase leading-none text-turquoise-ink", compact ? "text-2xl" : "text-3xl")}>Captain Splash Martins</span>
            <span className="text-sm font-semibold text-ink-soft">Professional puddle inspector</span>
            <span className="mt-2 rounded-2xl bg-white p-3 text-sm">
              <strong className="block text-xs uppercase tracking-wide text-turquoise-deep">Personality</strong>
              Fearless, slightly damp
            </span>
            <span className="rounded-2xl bg-white p-3 text-sm">
              <strong className="block text-xs uppercase tracking-wide text-turquoise-deep">Your mission</strong>
              Find the boldest colour in the room and name it like a racehorse
            </span>
          </span>
        </span>
      </button>
      <span className="inline-flex items-center gap-2 text-sm font-semibold text-white/90">
        <RotateCw aria-hidden className="size-4" /> Tap the card to flip it
      </span>
    </div>
  );
}
