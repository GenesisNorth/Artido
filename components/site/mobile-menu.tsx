"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Wordmark } from "@/components/brand/wordmark";
import { buttonClass } from "@/components/ui/button";
import { BOOK_HREF, MAIN_NAV, REGISTER_HREF } from "./nav";

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const panelId = useId();

  // Close when the route changes (adjusting state during render, not in an effect)
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="xl:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="grid size-11 place-items-center rounded-full hover:bg-white/15"
      >
        <Menu aria-hidden className="size-6" />
        <span className="sr-only">Open menu</span>
      </button>

      <div
        id={panelId}
        hidden={!open}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="fixed inset-0 z-50 overflow-y-auto bg-turquoise px-6 pb-12"
      >
        <div className="flex h-16 items-center justify-between">
          <Wordmark className="text-2xl" />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="grid size-11 place-items-center rounded-full hover:bg-white/15"
          >
            <X aria-hidden className="size-6" />
            <span className="sr-only">Close menu</span>
          </button>
        </div>
        <nav aria-label="Mobile" className="flex flex-col">
          {MAIN_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className="border-b border-white/20 py-4 font-display text-3xl font-extrabold uppercase"
            >
              {item.label}
            </Link>
          ))}
          <Link href="/faq" className="border-b border-white/20 py-4 font-display text-3xl font-extrabold uppercase">
            FAQ
          </Link>
        </nav>
        <div className="mt-8 flex flex-col gap-4">
          <Link href={BOOK_HREF} className={buttonClass("light", "lg")}>
            Let&apos;s do art
          </Link>
          <Link href={REGISTER_HREF} className="text-center font-semibold underline underline-offset-4">
            Got a group code? Register here
          </Link>
        </div>
      </div>
    </div>
  );
}
