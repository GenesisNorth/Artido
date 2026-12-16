"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { whatsappHref, type PublicSettings } from "@/lib/contact";
import { BOOK_HREF } from "./nav";

/** Sticky bottom bar on phones: the booking button and WhatsApp, always in reach. */
export function MobileBar({ settings }: { settings: PublicSettings }) {
  // The booking flow has its own sticky summary bar.
  if (usePathname().startsWith("/book")) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/20 bg-turquoise px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:hidden">
      <div className="flex items-center gap-3">
        <Link href={BOOK_HREF} className={buttonClass("light", "md", "flex-1")}>
          Let&apos;s do art
        </Link>
        {settings.whatsapp ? (
          <a
            href={whatsappHref(settings.whatsapp, "Hi Art I Do! I'd like to know more.")}
            target="_blank"
            rel="noopener"
            className={buttonClass("outline-light", "md", "px-4")}
          >
            <MessageCircle aria-hidden className="size-5" />
            <span>WhatsApp</span>
          </a>
        ) : (
          <span
            className={buttonClass("outline-light", "md", "pointer-events-none px-4 text-xs opacity-70")}
            title="WhatsApp number coming soon"
          >
            <MessageCircle aria-hidden className="size-5" />
            <span>Soon</span>
          </span>
        )}
      </div>
    </div>
  );
}
