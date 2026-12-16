"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { Photo } from "@/components/ui/photo";
import type { GalleryItem } from "@/lib/data/catalogue";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "figurine", label: "Figurine Painting" },
  { value: "events", label: "Events" },
  { value: "private", label: "Private Bookings" },
  { value: "groups", label: "Groups" },
  { value: "celebrations", label: "Celebrations" },
  { value: "splatter", label: "Splatter Room" },
];

export function GalleryGrid({ items, showSplatter }: { items: GalleryItem[]; showSplatter: boolean }) {
  const [filter, setFilter] = useState("all");
  const filters = FILTERS.filter((f) => f.value !== "splatter" || showSplatter);
  const shown = filter === "all" ? items : items.filter((i) => i.category === filter);

  return (
    <div className="space-y-8">
      <div role="group" aria-label="Filter the gallery" className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={cn(
              "rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors",
              filter === f.value ? "border-turquoise bg-turquoise text-white" : "border-stone-300 bg-white text-ink hover:border-turquoise",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Photo key={i} alt="Gallery photo coming soon" className={cn("rounded-2xl", i % 5 === 0 ? "aspect-[3/4]" : "aspect-square")} label="Real sessions coming soon" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="text-ink-soft">Nothing here yet. Check back soon.</p>
      ) : (
        <ul className="columns-2 gap-3 md:columns-3 lg:columns-4 [&>li]:mb-3">
          {shown.map((item) => (
            <li key={item.id} className="break-inside-avoid overflow-hidden rounded-2xl bg-white">
              {item.kind === "video" ? (
                <video src={item.url} poster={item.poster_url ?? undefined} controls preload="none" playsInline className="w-full" />
              ) : (
                // Gallery images keep their own aspect ratio in a masonry layout.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.url} alt={item.caption ?? "Art I Do session"} loading="lazy" className="w-full" />
              )}
              {item.caption && <p className="px-3 py-2 text-sm text-ink-soft">{item.caption}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
