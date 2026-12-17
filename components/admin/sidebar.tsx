"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Wordmark } from "@/components/brand/wordmark";

export type NavItem = { href: string; label: string; badge?: number; ownerOnly?: boolean };

export function Sidebar({ groups, footer }: { groups: { title: string; items: NavItem[] }[]; footer: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  // Highlight only the most specific match (Payments vs Payments › Reconciliation).
  const matches = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`));
  const activeHref = groups.flatMap((g) => g.items).map((i) => i.href).filter(matches).sort((a, b) => b.length - a.length)[0];

  const nav = (
    <nav aria-label="Dashboard" className="space-y-6">
      {groups.map((g) => (
        <div key={g.title}>
          <p className="px-3 text-xs font-bold uppercase tracking-wider text-white/60">{g.title}</p>
          <ul className="mt-2 space-y-0.5">
            {g.items.map((item) => {
              const active = item.href === activeHref;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn("flex items-center justify-between rounded-xl px-3 py-2 text-sm font-semibold text-white/90 hover:bg-white/10", active && "bg-white text-turquoise-ink hover:bg-white")}
                  >
                    {item.label}
                    {!!item.badge && <span className="rounded-full bg-red px-2 text-xs font-bold text-white">{item.badge}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between bg-turquoise-deep px-4 lg:hidden print:hidden">
        <Link href="/admin"><Wordmark className="text-xl" /></Link>
        <button type="button" onClick={() => setOpen(true)} className="grid size-10 place-items-center text-white" aria-label="Open dashboard menu">
          <Menu aria-hidden />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-turquoise-deep p-4 lg:hidden" role="dialog" aria-modal="true" aria-label="Dashboard menu">
          <div className="mb-6 flex items-center justify-between">
            <Wordmark className="text-xl" />
            <button type="button" onClick={() => setOpen(false)} className="grid size-10 place-items-center text-white" aria-label="Close menu"><X aria-hidden /></button>
          </div>
          {nav}
          <div className="mt-8">{footer}</div>
        </div>
      )}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto bg-turquoise-deep p-4 lg:flex print:hidden">
        <Link href="/admin" className="mb-8 px-3"><Wordmark className="text-2xl" /></Link>
        <div className="flex-1">{nav}</div>
        <div className="mt-8">{footer}</div>
      </aside>
    </>
  );
}
