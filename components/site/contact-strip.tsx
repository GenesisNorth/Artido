import Link from "next/link";
import { Mail, MessageCircle, Phone, Ticket } from "lucide-react";
import { telHref, whatsappHref, type PublicSettings } from "@/lib/contact";
import { REGISTER_HREF } from "./nav";

/**
 * Slim contact bar on every page, plus the secondary "group code" link.
 * Placeholders are labelled, never invented. Labels shorten on phones.
 */
export function ContactStrip({ settings }: { settings: PublicSettings }) {
  const item = "inline-flex items-center gap-1.5 whitespace-nowrap";
  const placeholder = `${item} opacity-75`;

  return (
    <div className="bg-turquoise-deep text-xs text-white sm:text-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2">
        <Link href={REGISTER_HREF} className={`${item} font-semibold hover:underline`}>
          <Ticket aria-hidden className="size-3.5" />
          <span className="sm:hidden">Got a group code?</span>
          <span className="hidden sm:inline">Got a group code? Register here</span>
        </Link>

        <div className="flex items-center gap-x-4 sm:gap-x-5">
          {settings.phone ? (
            <a href={telHref(settings.phone)} className={`${item} hover:underline`}>
              <Phone aria-hidden className="size-3.5" />
              <span className="sr-only sm:not-sr-only">{settings.phone}</span>
            </a>
          ) : (
            <span className={placeholder} title="Phone number coming soon">
              <Phone aria-hidden className="size-3.5" />
              <span className="sr-only lg:not-sr-only">Phone: number coming soon</span>
            </span>
          )}
          {settings.whatsapp ? (
            <a href={whatsappHref(settings.whatsapp)} className={`${item} hover:underline`} target="_blank" rel="noopener">
              <MessageCircle aria-hidden className="size-3.5" />
              <span className="sr-only sm:not-sr-only">Chat on WhatsApp</span>
            </a>
          ) : (
            <span className={placeholder} title="WhatsApp number coming soon">
              <MessageCircle aria-hidden className="size-3.5" />
              <span className="sr-only lg:not-sr-only">WhatsApp: number coming soon</span>
            </span>
          )}
          <a href={`mailto:${settings.enquiries_email}`} className={`${item} hover:underline`}>
            <Mail aria-hidden className="size-3.5" />
            <span className="sr-only md:not-sr-only">{settings.enquiries_email}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
