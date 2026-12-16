import Link from "next/link";
import { Suspense } from "react";
import { Menu } from "lucide-react";
import { Wordmark } from "@/components/brand/wordmark";
import { buttonClass } from "@/components/ui/button";
import { BOOK_HREF, MAIN_NAV } from "./nav";
import { MobileMenu } from "./mobile-menu";
import { NavLink } from "./nav-link";

export function Header() {
  return (
    <header className="sticky top-0 z-40 bg-turquoise text-white shadow-[0_1px_0_rgb(0_0_0/0.08)]">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 lg:h-20">
        <Link href="/" aria-label="Art I Do home" className="shrink-0">
          <Wordmark className="text-2xl lg:text-3xl" />
        </Link>

        <nav aria-label="Main" className="hidden flex-1 items-center justify-center gap-0.5 xl:flex">
          <Suspense
            fallback={MAIN_NAV.map((item) => (
              <Link key={item.href} href={item.href} className="whitespace-nowrap rounded-full px-3 py-2 text-[0.95rem] font-semibold hover:bg-white/15">
                {item.label}
              </Link>
            ))}
          >
            {MAIN_NAV.map((item) => (
              <NavLink key={item.href} href={item.href}>
                {item.label}
              </NavLink>
            ))}
          </Suspense>
        </nav>

        <div className="ml-auto flex items-center gap-4 xl:ml-0">
          <Link href={BOOK_HREF} className={buttonClass("light", "md", "hidden sm:inline-flex")}>
            Let&apos;s do art
          </Link>
          <Suspense
            fallback={
              <span className="grid size-11 place-items-center xl:hidden" aria-hidden>
                <Menu className="size-6" />
              </span>
            }
          >
            <MobileMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
