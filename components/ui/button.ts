import { cn } from "@/lib/cn";

type Variant = "solid" | "light" | "outline-light" | "ghost";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-display font-extrabold uppercase tracking-wide " +
  "transition-[transform,box-shadow,background-color] duration-150 select-none " +
  "active:translate-x-[2px] active:translate-y-[2px] active:shadow-none " +
  "disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  // Turquoise on cream/white surfaces
  solid: "bg-turquoise text-white shadow-[var(--shadow-pop-sm)] hover:bg-turquoise-deep",
  // White on blue surfaces (header, hero, footer)
  light: "bg-white text-turquoise-ink shadow-[var(--shadow-pop-sm)] hover:bg-cream",
  "outline-light": "border-2 border-white text-white hover:bg-white/10",
  ghost: "text-turquoise-ink hover:bg-turquoise-tint",
};

const sizes: Record<Size, string> = {
  sm: "h-10 px-4 text-sm",
  md: "h-12 px-6 text-base",
  lg: "h-14 px-8 text-lg",
};

/** Class names for buttons and button-styled links. */
export function buttonClass(variant: Variant = "solid", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}
