import { cn } from "@/lib/cn";

type Tone = "blue" | "cream" | "white" | "deep";

const tones: Record<Tone, string> = {
  blue: "bg-turquoise text-white",
  deep: "bg-turquoise-deep text-white",
  cream: "bg-cream text-ink",
  white: "bg-white text-ink",
};

export function Section({
  tone = "cream",
  id,
  className,
  inner,
  children,
}: {
  tone?: Tone;
  id?: string;
  className?: string;
  inner?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cn(tones[tone], "scroll-mt-24", className)}>
      <div className={cn("mx-auto max-w-7xl px-4 py-16 sm:py-20 lg:py-24", inner)}>{children}</div>
    </section>
  );
}

export function Eyebrow({ children, onBlue = false }: { children: React.ReactNode; onBlue?: boolean }) {
  return (
    <p className={cn("font-display text-sm font-extrabold uppercase tracking-[0.2em]", onBlue ? "text-white/90" : "text-red")}>
      {children}
    </p>
  );
}

export function Heading({
  children,
  onBlue = false,
  as: Tag = "h2",
  className,
}: {
  children: React.ReactNode;
  onBlue?: boolean;
  as?: "h1" | "h2" | "h3";
  className?: string;
}) {
  return (
    <Tag
      className={cn(
        "font-display font-extrabold uppercase leading-[0.95]",
        Tag === "h1" ? "text-5xl sm:text-6xl lg:text-7xl" : "text-4xl sm:text-5xl",
        onBlue ? "text-white display-shadow" : "text-turquoise-ink",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

/** Page header band used by inner pages. */
export function PageHero({ eyebrow, title, children }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="bg-turquoise text-white">
      <div className="mx-auto max-w-7xl px-4 pb-14 pt-12 sm:pb-20 sm:pt-16">
        {eyebrow && <Eyebrow onBlue>{eyebrow}</Eyebrow>}
        <Heading as="h1" onBlue className="mt-3 max-w-4xl">{title}</Heading>
        {children && <div className="mt-6 max-w-2xl text-lg text-white">{children}</div>}
      </div>
    </section>
  );
}
