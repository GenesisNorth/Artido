import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { telHref, whatsappHref, type PublicSettings } from "@/lib/contact";
import type { FooterLocation } from "@/lib/data/site";
import { LEGAL_NAV, MAIN_NAV } from "./nav";

export function Footer({
  settings,
  locations,
}: {
  settings: PublicSettings;
  locations: FooterLocation[];
}) {
  const socials = [
    { label: "Instagram", href: settings.instagram_url },
    { label: "TikTok", href: settings.tiktok_url },
    { label: "Facebook", href: settings.facebook_url },
    { label: "X", href: settings.x_url },
  ].filter((s): s is { label: string; href: string } => Boolean(s.href));

  const heading = "font-display text-lg font-extrabold uppercase tracking-wide";

  return (
    <footer className="bg-turquoise text-white pb-24 sm:pb-0">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          <Wordmark className="text-4xl" />
          <p className="max-w-xs text-white/90">
            A creative studio and social experience in Lagos. Come as you are. Leave with a creation and a memory.
          </p>
          {socials.length > 0 && (
            <ul className="flex flex-wrap gap-3">
              {socials.map((s) => (
                <li key={s.label}>
                  <a href={s.href} target="_blank" rel="noopener" className="font-semibold underline-offset-4 hover:underline">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-label="Footer" className="space-y-3">
          <h2 className={heading}>Explore</h2>
          <ul className="space-y-2">
            {MAIN_NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="hover:underline underline-offset-4">{item.label}</Link>
              </li>
            ))}
            <li><Link href="/faq" className="hover:underline underline-offset-4">FAQ</Link></li>
            <li><Link href="/register" className="hover:underline underline-offset-4">Register with a group code</Link></li>
          </ul>
        </nav>

        <div className="space-y-3">
          <h2 className={heading}>Our studios</h2>
          {locations.length === 0 ? (
            <p className="text-white/80">Studio addresses will appear here.</p>
          ) : (
            <ul className="space-y-4">
              {locations.map((l) => (
                <li key={l.slug}>
                  <Link href={`/locations/${l.slug}`} className="font-semibold hover:underline underline-offset-4">
                    {l.name}
                  </Link>
                  <p className="text-sm text-white/85">
                    {[
                      l.status === "coming_soon" ? "Coming soon" : null,
                      l.address ?? "Address to be announced",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-3">
          <h2 className={heading}>Talk to us</h2>
          <ul className="space-y-2">
            <li>
              {settings.phone ? (
                <a href={telHref(settings.phone)} className="hover:underline underline-offset-4">{settings.phone}</a>
              ) : (
                <span className="text-white/75">Phone: number coming soon</span>
              )}
            </li>
            <li>
              {settings.whatsapp ? (
                <a href={whatsappHref(settings.whatsapp)} target="_blank" rel="noopener" className="hover:underline underline-offset-4">
                  WhatsApp us
                </a>
              ) : (
                <span className="text-white/75">WhatsApp: number coming soon</span>
              )}
            </li>
            <li>
              <a href={`mailto:${settings.enquiries_email}`} className="break-all hover:underline underline-offset-4">
                {settings.enquiries_email}
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/20">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-sm text-white/85 md:flex-row md:items-center md:justify-between">
          <p>© Art I Do, Lagos</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {LEGAL_NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="hover:underline underline-offset-4">{item.label}</Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
