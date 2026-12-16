import Image from "next/image";
import { cn } from "@/lib/cn";

/**
 * A photo from the media bucket, or a branded placeholder until real
 * photography is uploaded in admin.
 */
export function Photo({
  src,
  alt,
  className,
  sizes = "(min-width: 1024px) 33vw, 100vw",
  priority,
  label,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  label?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-cream-deep", className)}>
      {src ? (
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
      ) : (
        <div role="img" aria-label={alt} className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_30%_20%,#fff_0,transparent_40%),repeating-linear-gradient(135deg,var(--color-cream)_0_14px,var(--color-cream-deep)_14px_28px)] p-6 text-center">
          <span className="font-display text-sm font-extrabold uppercase tracking-wide text-turquoise-deep/80">
            {label ?? "Photo coming soon"}
          </span>
        </div>
      )}
    </div>
  );
}
