import { cn } from "@/lib/cn";

export type Tone = "blue" | "amber" | "green" | "grey" | "red" | "white";

const tones: Record<Tone, string> = {
  blue: "bg-turquoise-tint text-turquoise-ink",
  amber: "bg-amber-100 text-amber-900",
  green: "bg-emerald-100 text-emerald-900",
  grey: "bg-stone-200 text-stone-700",
  red: "bg-red text-white",
  white: "bg-white text-turquoise-ink",
};

export function Badge({ tone = "blue", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold", tones[tone], className)}>
      {children}
    </span>
  );
}

/** Red allergy flag used on booking rows and session sheets. */
export function AllergyBadge({ className }: { className?: string }) {
  return (
    <Badge tone="red" className={className}>
      <span aria-hidden>⚠</span> Allergy
    </Badge>
  );
}
