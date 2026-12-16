import { Plus } from "lucide-react";
import { Markdown } from "@/components/ui/markdown";
import type { FaqItem } from "@/lib/data/catalogue";

const GROUPS = [
  { value: "experience", label: "About the experience" },
  { value: "bookings", label: "Bookings" },
  { value: "food", label: "Food and drinks" },
  { value: "practical", label: "Practical information" },
];

/** Native <details> accordion: works without JavaScript and with a keyboard. */
export function FaqAccordion({ items }: { items: FaqItem[] }) {
  return (
    <div className="grid gap-10 lg:grid-cols-2">
      {GROUPS.map((g) => {
        const qs = items.filter((i) => i.category === g.value);
        if (qs.length === 0) return null;
        return (
          <div key={g.value}>
            <h3 className="mb-4 font-display text-xl font-extrabold uppercase text-red">{g.label}</h3>
            <div className="divide-y-2 divide-cream-deep overflow-hidden rounded-[var(--radius-card)] bg-white">
              {qs.map((q) => (
                <details key={q.id} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold text-ink marker:hidden hover:bg-turquoise-tint [&::-webkit-details-marker]:hidden">
                    {q.question}
                    <Plus aria-hidden className="size-5 shrink-0 text-turquoise transition-transform group-open:rotate-45" />
                  </summary>
                  <div className="px-5 pb-5 text-ink-soft">
                    <Markdown>{q.answer_md}</Markdown>
                  </div>
                </details>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
