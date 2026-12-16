import { cn } from "@/lib/cn";

/**
 * Temporary text wordmark in the logo's style: white lettering with a hard
 * deep-red shadow. Use on blue backgrounds only.
 * TODO(client assets): replace with the supplied ARTIDO logo SVG in public/brand/.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "font-display font-extrabold uppercase leading-none tracking-tight text-white display-shadow",
        className,
      )}
    >
      Art I Do
    </span>
  );
}
