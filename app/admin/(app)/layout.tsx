import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { requireStaff } from "@/lib/server/staff";
import { serverClient } from "@/lib/supabase/server";
import { Sidebar, type NavItem } from "@/components/admin/sidebar";
import { signOut } from "../login/actions";
import { dateTime } from "@/lib/format";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s · Art I Do dashboard" }, robots: { index: false } };

async function Shell({ children }: { children: React.ReactNode }) {
  const me = await requireStaff();
  const sb = await serverClient();
  const [{ count: awaiting }, { count: newEnquiries }, { count: failed }, { data: bankNotice }, { count: newMessages }] = await Promise.all([
    sb.from("bookings").select("id", { count: "exact", head: true }).eq("status", "awaiting_verification"),
    sb.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
    sb.from("notifications").select("id", { count: "exact", head: true }).eq("status", "failed"),
    sb.rpc("bank_change_notice"),
    sb.from("contact_messages").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);
  const bank = bankNotice as { changed_at: string; changed_by: string | null } | null;
  const owner = me.role === "owner";
  const groups: { title: string; items: NavItem[] }[] = [
    { title: "Today", items: [
      { href: "/admin", label: "Overview" },
      { href: "/admin/inbox", label: "Inbox", badge: newMessages ?? 0 },
      { href: "/admin/sessions", label: "Session sheets" },
    ] },
    { title: "Sales", items: [
      { href: "/admin/bookings", label: "Bookings" },
      { href: "/admin/payments", label: "Payments", badge: awaiting ?? 0 },
      ...(owner ? [{ href: "/admin/payments/reconcile", label: "Reconciliation" }] : []),
      { href: "/admin/enquiries", label: "Private events", badge: newEnquiries ?? 0 },
      { href: "/admin/notifications", label: "Messages", badge: failed ?? 0 },
      ...(owner ? [{ href: "/admin/reports", label: "Reports" }] : []),
    ] },
    { title: "Catalogue", items: [
      { href: "/admin/locations", label: "Locations" },
      { href: "/admin/experiences", label: "Experiences" },
      { href: "/admin/packages", label: "Booking types" },
      { href: "/admin/addons", label: "Add-ons" },
      { href: "/admin/events", label: "What's On" },
      { href: "/admin/gallery", label: "Gallery" },
      { href: "/admin/faq", label: "FAQ" },
      { href: "/admin/characters", label: "Characters" },
    ] },
    ...(owner ? [{ title: "Studio", items: [{ href: "/admin/settings", label: "Settings" }] }] : []),
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-stone-100 lg:flex-row print:block print:bg-white">
      <Sidebar
        groups={groups}
        footer={
          <div className="rounded-xl bg-white/10 p-3 text-sm text-white">
            <p className="font-semibold">{me.fullName}</p>
            <p className="text-xs capitalize text-white/70">{me.role}</p>
            <div className="mt-2 flex gap-3 text-xs font-semibold">
              <Link href="/admin/account" className="underline">My account</Link>
              <form action={signOut}><button className="underline">Sign out</button></form>
            </div>
          </div>
        }
      />
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8 print:p-0">
        {bank && (
          <p role="alert" className="mb-6 rounded-xl bg-red px-4 py-3 text-sm font-semibold text-white print:hidden">
            Security notice: the bank details customers pay into were changed {dateTime(bank.changed_at)}{bank.changed_by ? ` by ${bank.changed_by}` : ""}. If this wasn&apos;t expected, tell the owner immediately.
          </p>
        )}
        {children}
      </main>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-stone-100" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
