"use client";

import { useState } from "react";
import { RotateCw } from "lucide-react";

/**
 * Icebreaker teaser: a mystery number card that flips to an example character.
 * Example character only; real cards are revealed at the studio.
 */
export function IdentityCard() {
  const [flipped, setFlipped] = useState(false);

  return (
    <div className="flex flex-col items-center gap-5">
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        aria-pressed={flipped}
        aria-label={flipped ? "Show the mystery number" : "Flip the card to meet an example character"}
        className="group relative h-[26rem] w-72 [perspective:1200px] sm:w-80"
      >
        <span
          className="absolute inset-0 transition-transform duration-700 [transform-style:preserve-3d] motion-reduce:transition-none"
          style={{ transform: flipped ? "rotateY(180deg)" : "none" }}
        >
          {/* Front: mystery number */}
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-[var(--radius-card)] border-4 border-white bg-red text-white shadow-[8px_8px_0_var(--color-turquoise-ink)] [backface-visibility:hidden]">
            <span className="font-display text-sm font-extrabold uppercase tracking-[0.3em]">Mystery number</span>
            <span className="font-display text-[9rem] font-extrabold leading-none">07</span>
            <span className="text-sm font-semibold opacity-90">Who are you today?</span>
          </span>
          {/* Back: example character */}
          <span className="absolute inset-0 flex flex-col gap-3 rounded-[var(--radius-card)] border-4 border-turquoise bg-cream p-6 text-left text-ink shadow-[8px_8px_0_var(--color-red)] [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <span className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-red">No. 07 · Example</span>
            <span className="font-display text-3xl font-extrabold uppercase leading-none text-turquoise-ink">Captain Splash Martins</span>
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
