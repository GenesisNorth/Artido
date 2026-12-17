"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { ILLUSTRATIVE_GALLERY } from "@/lib/images";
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
  // Until the first real photo is uploaded, show the bundled illustrative set.
  const illustrative = ILLUSTRATIVE_GALLERY.filter(
    (i) => (i.category !== "splatter" || showSplatter) && (filter === "all" || i.category === filter),
  );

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
        <div className="space-y-4">
          {illustrative.length === 0 ? (
            <p className="text-ink-soft">Nothing here yet. Check back soon.</p>
          ) : (
            <ul className="columns-2 gap-3 md:columns-3 lg:columns-4 [&>li]:mb-3">
              {illustrative.map((img) => (
                <li key={img.src.src} className="break-inside-avoid overflow-hidden rounded-2xl bg-cream-deep">
                  <Image
                    src={img.src}
                    alt={img.alt}
                    placeholder="blur"
                    sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
                    className="h-auto w-full"
                  />
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-ink-soft">Illustrative images. Photos from our own sessions are coming soon.</p>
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
