import { Suspense } from "react";
import { ContactStrip } from "./contact-strip";
import { Footer } from "./footer";
import { Header } from "./header";
import { MobileBar } from "./mobile-bar";
import { getFooterLocations, getPublicSettings } from "@/lib/data/site";

/** Contact strip, header, footer and mobile bar around public pages. */
export async function SiteChrome({ children }: { children: React.ReactNode }) {
  const [{ settings }, locations] = await Promise.all([getPublicSettings(), getFooterLocations()]);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-turquoise-ink"
      >
        Skip to content
      </a>
      <ContactStrip settings={settings} />
      <Header />
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer settings={settings} locations={locations} />
      <Suspense fallback={null}>
        <MobileBar settings={settings} />
      </Suspense>
    </>
  );
}
