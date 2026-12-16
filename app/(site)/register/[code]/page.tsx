import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarDays, Clock, MapPin, Users } from "lucide-react";
import { FormMessage } from "@/components/ui/form";
import { RegisterForm } from "@/components/booking/register-form";
import { getPublicSettings } from "@/lib/data/site";
import { whatsappHref } from "@/lib/contact";
import { dateLong, dateTime } from "@/lib/format";
import { CODE_MESSAGES, lookupCode } from "@/lib/server/group-code";

export const metadata: Metadata = { title: "Guest registration", robots: { index: false } };

export default async function RegisterCodePage({ params }: PageProps<"/register/[code]">) {
  const { code } = await params;
  const [r, { settings }] = await Promise.all([lookupCode(decodeURIComponent(code)), getPublicSettings()]);
  const wa = settings.whatsapp ? whatsappHref(settings.whatsapp, `Hi Art I Do, I'm registered with group code ${code} and need to tell you about allergies:`) : null;

  return (
    <div className="bg-cream">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
        <p className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-red">Guest registration</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold uppercase text-turquoise-ink sm:text-5xl">You&apos;re invited</h1>
        {!r.ok ? (
          <div className="mt-8 max-w-xl space-y-4">
            <FormMessage>{CODE_MESSAGES[r.reason]}</FormMessage>
            <Link href="/register" className="font-semibold text-turquoise-deep underline">Try another code</Link>
          </div>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-[20rem_1fr]">
            <aside className="h-fit rounded-[var(--radius-card)] bg-turquoise p-6 text-white">
              <p className="font-mono text-lg font-bold tracking-wider">{r.code}</p>
              <h2 className="mt-2 font-display text-2xl font-extrabold uppercase">{r.experience_name}</h2>
              <ul className="mt-5 space-y-3 text-sm">
                <li className="flex gap-3"><MapPin aria-hidden className="size-5 shrink-0" /><span><strong>{r.location_name}</strong><br />{r.location_address}</span></li>
                <li className="flex gap-3"><CalendarDays aria-hidden className="size-5 shrink-0" />{dateLong(r.session_date)}</li>
                <li className="flex gap-3"><Clock aria-hidden className="size-5 shrink-0" />{r.session_label}</li>
                <li className="flex gap-3"><Users aria-hidden className="size-5 shrink-0" />{r.registered} of {r.guests} places registered</li>
              </ul>
              <p className="mt-5 rounded-2xl bg-white/15 p-3 text-sm">Register by <strong>{dateTime(r.deadline)}</strong> so the kitchen can plan for your allergies.</p>
            </aside>
            {r.registered >= r.guests ? (
              <FormMessage tone="info">All {r.guests} places in this booking are registered. If you think you should be on the list, check with your organiser.</FormMessage>
            ) : (
              <Suspense fallback={<div className="h-[40rem] animate-pulse rounded-[var(--radius-card)] bg-white" />}>
                <RegisterForm code={r.code} deadlinePassed={r.deadline_passed} teamWhatsappHref={wa} />
              </Suspense>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
