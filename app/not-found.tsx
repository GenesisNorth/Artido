import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { SiteChrome } from "@/components/site/site-chrome";

export default function NotFound() {
  return (
    <SiteChrome>
    <section className="bg-turquoise text-white">
      <div className="mx-auto max-w-3xl px-4 py-24 text-center">
        <p className="font-display text-sm font-extrabold uppercase tracking-[0.2em]">404</p>
        <h1 className="mt-4 font-display text-5xl font-extrabold uppercase display-shadow sm:text-6xl">
          This page is still drying
        </h1>
        <p className="mx-auto mt-6 max-w-md text-lg">
          We couldn&apos;t find what you were looking for. It may not be painted yet.
        </p>
        <div className="mt-10 flex flex-col justify-center gap-4 sm:flex-row">
          <Link href="/" className={buttonClass("outline-light", "lg")}>Back home</Link>
          <Link href="/book" className={buttonClass("light", "lg")}>Let&apos;s do art</Link>
        </div>
      </div>
    </section>
    </SiteChrome>
  );
}
