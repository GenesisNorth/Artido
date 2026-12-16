"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Slot, SlotState } from "@/app/(site)/book/actions";

const RANK: Record<SlotState, number> = { available: 5, limited: 4, too_small: 2, adults_only: 2, sold_out: 1, closed: 0 };
type DayState = "available" | "limited" | "sold_out" | "closed";

export function dayStates(slots: Slot[]) {
  const best = new Map<string, SlotState>();
  for (const s of slots) {
    const cur = best.get(s.session_date);
    if (!cur || RANK[s.state] > RANK[cur]) best.set(s.session_date, s.state);
  }
  const out = new Map<string, DayState>();
  for (const [d, st] of best) {
    out.set(d, st === "available" ? "available" : st === "limited" ? "limited" : st === "closed" ? "closed" : "sold_out");
  }
  return out;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function Calendar({
  month,
  onMonth,
  canPrev,
  canNext,
  states,
  selected,
  onSelect,
  loading,
}: {
  month: string; // YYYY-MM
  onMonth: (delta: number) => void;
  canPrev: boolean;
  canNext: boolean;
  states: Map<string, DayState>;
  selected: string | null;
  onSelect: (date: string) => void;
  loading: boolean;
}) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday-first
  const title = first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];

  return (
    <div className="rounded-[var(--radius-card)] bg-white p-4 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <button type="button" onClick={() => onMonth(-1)} disabled={!canPrev} className="grid size-11 place-items-center rounded-full hover:bg-turquoise-tint disabled:opacity-30" aria-label="Previous month">
          <ChevronLeft aria-hidden />
        </button>
        <h3 className="font-display text-xl font-extrabold uppercase text-turquoise-ink" aria-live="polite">{title}</h3>
        <button type="button" onClick={() => onMonth(1)} disabled={!canNext} className="grid size-11 place-items-center rounded-full hover:bg-turquoise-tint disabled:opacity-30" aria-label="Next month">
          <ChevronRight aria-hidden />
        </button>
      </div>

      <div className={cn("grid grid-cols-7 gap-1 text-center", loading && "animate-pulse")} role="grid" aria-label={`Dates in ${title}`}>
        {WEEKDAYS.map((d) => <div key={d} className="pb-2 text-xs font-bold uppercase text-ink-soft">{d}</div>)}
        {cells.map((date, i) => {
          if (!date) return <div key={`b${i}`} />;
          const st = states.get(date) ?? "closed";
          const open = st === "available" || st === "limited";
          const isSel = date === selected;
          return (
            <button
              key={date}
              type="button"
              disabled={!open}
              onClick={() => onSelect(date)}
              aria-pressed={isSel}
              aria-label={`${new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}: ${st.replace("_", " ")}`}
              className={cn(
                "relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm font-bold transition-colors sm:text-base",
                st === "available" && "bg-turquoise-tint text-turquoise-ink hover:bg-turquoise hover:text-white",
                st === "limited" && "bg-amber-100 text-amber-900 hover:bg-amber-200",
                st === "sold_out" && "text-stone-400 line-through",
                st === "closed" && "text-stone-300",
                isSel && "!bg-turquoise !text-white ring-4 ring-red/70",
              )}
            >
              {Number(date.slice(-2))}
              {st === "limited" && <span aria-hidden className="absolute bottom-1 size-1.5 rounded-full bg-amber-600" />}
            </button>
          );
        })}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
        <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-turquoise-tint" /> Available</li>
        <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-amber-100" /> Limited</li>
        <li className="flex items-center gap-1.5"><span className="text-stone-400 line-through">12</span> Sold out</li>
        <li className="flex items-center gap-1.5"><span className="text-stone-300">12</span> Closed</li>
      </ul>
    </div>
  );
}
