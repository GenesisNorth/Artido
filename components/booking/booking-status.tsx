import Link from "next/link";
import { CalendarDays, CheckCircle2, Clock, Hourglass, MapPin, MessageCircle, UserPlus, Users, XCircle } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { dateLong, dateTime, naira, timeOnly } from "@/lib/format";
import { whatsappHref } from "@/lib/contact";
import type { CustomerBooking } from "@/lib/server/booking-access";
import { CopyButton } from "./copy-button";
import { AutoRefresh, Countdown } from "./countdown";
import { ProofForm } from "./payment-panel";

export function BookingStatus({ b, siteUrl, teamWhatsapp }: { b: CustomerBooking; siteUrl: string; teamWhatsapp: string | null }) {
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div className="min-w-0 space-y-6">
        {b.status === "pending_payment" && <Pay b={b} />}
        {b.status === "awaiting_verification" && <UnderReview />}
        {(b.status === "confirmed" || b.status === "rescheduled") && <Confirmed b={b} siteUrl={siteUrl} />}
        {b.status === "expired" && <Ended icon="expired" title="Reservation released" teamWhatsapp={teamWhatsapp}
          body={b.latest_payment
            ? "Your payment arrived after the session filled up. Our team has been alerted and will contact you to reschedule or refund."
            : "The payment period ended before we received your transfer details, so your spots were released. You're welcome to book again."} />}
        {b.status === "cancelled" && <Ended icon="cancelled" title="Booking cancelled" teamWhatsapp={teamWhatsapp}
          body="This booking has been cancelled. If you think this is a mistake, please get in touch with your booking reference." />}
      </div>
      <aside className="space-y-4">
        <Details b={b} />
      </aside>
    </div>
  );
}

function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn("rounded-[var(--radius-card)] bg-white p-6 text-ink sm:p-8", className)}>{children}</section>;
}

function Pay({ b }: { b: CustomerBooking }) {
  const rejected = b.latest_payment?.decision === "rejected";
  const bank = b.bank;
  return (
    <>
      <Card className="bg-turquoise text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-white/90">Complete your payment</p>
            <p className="mt-1 text-lg">Your spots are held until {b.hold_expires_at ? timeOnly(b.hold_expires_at) : "the deadline"}.</p>
          </div>
          {b.hold_expires_at && <div className="rounded-2xl bg-white/15 px-5 py-3 text-center"><Countdown until={b.hold_expires_at} /><span className="block text-xs">minutes left</span></div>}
        </div>
      </Card>

      {rejected && (
        <FormMessage>
          <strong>We couldn&apos;t verify your last payment.</strong> {b.latest_payment?.reason} Please check the details and send your proof again.
        </FormMessage>
      )}

      <Card>
        <h2 className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">1. Transfer the exact amount</h2>
        <dl className="mt-5 space-y-3">
          <Row label="Amount payable" value={<span className="font-display text-3xl font-extrabold text-turquoise-ink">{naira(b.total)}</span>} copy={String(b.total)} />
          {bank?.configured ? (
            <>
              <Row label="Account name" value={bank.account_name} copy={bank.account_name ?? ""} />
              <Row label="Bank" value={bank.bank_name} />
              <Row label="Account number" value={<span className="font-mono text-xl tracking-wider">{bank.account_number}</span>} copy={bank.account_number ?? ""} />
            </>
          ) : (
            <FormMessage tone="info">Our bank details are being set up. Please message us on WhatsApp or email us before transferring.</FormMessage>
          )}
          <Row label="Narration" value={<span className="font-mono text-xl font-bold tracking-wider">{b.reference}</span>} copy={b.reference} />
        </dl>
        <p className="mt-5 rounded-2xl bg-cream px-4 py-3 font-semibold">
          Transfer the exact amount and use your booking reference as the narration.
        </p>
      </Card>

      <Card>
        <h2 className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">2. Send us your proof</h2>
        <div className="mt-5"><ProofForm reference={b.reference} /></div>
      </Card>

      <Card>
        <h2 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">What happens next?</h2>
        <ol className="mt-4 space-y-2">
          {["Make the transfer.", "Enter the transfer reference.", "Upload the receipt.", "Our team verifies the payment in our bank account.", "Your confirmation and group code arrive by email (and WhatsApp if you gave us a number)."].map((t, i) => (
            <li key={t} className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-turquoise font-bold text-white">{i + 1}</span><span className="pt-0.5">{t}</span></li>
          ))}
        </ol>
      </Card>
    </>
  );
}

function Row({ label, value, copy }: { label: string; value: React.ReactNode; copy?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3">
      <div>
        <dt className="text-sm text-ink-soft">{label}</dt>
        <dd className="font-semibold">{value}</dd>
      </div>
      {copy && <CopyButton value={copy} />}
    </div>
  );
}

function UnderReview() {
  return (
    <Card className="text-center">
      <AutoRefresh seconds={30} />
      <Hourglass aria-hidden className="mx-auto size-14 text-turquoise" />
      <h2 className="mt-4 font-display text-3xl font-extrabold uppercase text-turquoise-ink">Payment under review: your spots are reserved!</h2>
      <p className="mx-auto mt-4 max-w-lg text-lg text-ink-soft">
        We&apos;re checking your transfer against our bank account. As soon as it&apos;s verified, we&apos;ll email your
        confirmation and group code. This page updates by itself.
      </p>
    </Card>
  );
}

function Confirmed({ b, siteUrl }: { b: CustomerBooking; siteUrl: string }) {
  const code = b.group_code!;
  const link = `${siteUrl}/register/${code}`;
  const registered = b.registrations.length;
  const pct = Math.round((registered / b.guests) * 100);
  const invite =
    `You're invited to Art I Do! 🎨\n${b.experience.name} at ${b.location.name}\n${dateLong(b.session_date)}, ${b.session_label}\n\n` +
    `Register yourself and your allergies with group code ${code}:\n${link}\n\nArrive 10 minutes early. Who will you be today?`;
  const organiser = b.registrations.some((r) => r.is_organiser);

  return (
    <>
      <Card className="bg-turquoise text-white">
        <CheckCircle2 aria-hidden className="size-12" />
        <p className="mt-3 font-display text-sm font-extrabold uppercase tracking-[0.2em] text-white/90">
          {b.status === "rescheduled" ? "Confirmed · rescheduled" : "Booking confirmed"}
        </p>
        <h2 className="mt-2 font-display text-4xl font-extrabold uppercase leading-none display-shadow sm:text-5xl">One booking. Everyone gets invited.</h2>
        <p className="mt-4 text-lg">Share your group code. Each guest registers with their age range and allergies, so you don&apos;t have to chase anyone.</p>
      </Card>

      <Card>
        <p className="text-sm font-semibold text-ink-soft">Group code</p>
        <div className="mt-1 flex flex-wrap items-center gap-4">
          <span className="whitespace-nowrap font-display text-4xl font-extrabold tracking-wider text-turquoise-ink sm:text-5xl">{code}</span>
          <CopyButton value={code} />
        </div>
        <p className="mt-6 text-sm font-semibold text-ink-soft">Registration link</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <span className="break-all font-mono text-sm">{link}</span>
          <CopyButton value={link} label="Copy link" />
        </div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <a href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noopener" className={buttonClass("solid", "md")}>
            <MessageCircle aria-hidden className="size-5" /> Share on WhatsApp
          </a>
          {!organiser && (
            <Link href={`/register/${code}?email=${encodeURIComponent(b.organiser_email)}&name=${encodeURIComponent(b.organiser_name)}`} className={buttonClass("ghost", "md", "border-2 border-turquoise")}>
              <UserPlus aria-hidden className="size-5" /> Register myself<span className="hidden sm:inline"> and my allergies</span>
            </Link>
          )}
        </div>
        <p className="mt-5 flex items-center gap-2 text-sm text-ink-soft">
          <Clock aria-hidden className="size-4" /> Registration deadline: <strong className="text-ink">{dateTime(b.registration_deadline)}</strong>
        </p>
      </Card>

      <Card>
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">Guest list</h2>
          <p className="font-semibold">{registered} of {b.guests} guests registered</p>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-valuenow={registered} aria-valuemin={0} aria-valuemax={b.guests} aria-label="Guests registered">
          <div className="h-full rounded-full bg-turquoise transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {Array.from({ length: b.guests }, (_, i) => {
            const r = b.registrations[i];
            return (
              <li key={i} className={cn("flex items-center justify-between rounded-2xl px-4 py-3", r ? "bg-turquoise-tint" : "bg-cream")}>
                <span className="font-semibold">Guest {String(i + 1).padStart(2, "0")}{r ? ` · ${r.nickname || r.first_name}${r.is_organiser ? " (you)" : ""}` : ""}</span>
                <span className={cn("text-xs font-bold uppercase", r ? "text-turquoise-ink" : "text-ink-soft")}>{r ? "Registered" : "Waiting"}</span>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}

function Ended({ icon, title, body, teamWhatsapp }: { icon: "expired" | "cancelled"; title: string; body: string; teamWhatsapp: string | null }) {
  return (
    <Card className="text-center">
      {icon === "expired" ? <Hourglass aria-hidden className="mx-auto size-14 text-stone-400" /> : <XCircle aria-hidden className="mx-auto size-14 text-stone-400" />}
      <h2 className="mt-4 font-display text-3xl font-extrabold uppercase text-turquoise-ink">{title}</h2>
      <p className="mx-auto mt-4 max-w-lg text-lg text-ink-soft">{body}</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/book" className={buttonClass("solid", "md")}>Book again</Link>
        {teamWhatsapp && <a href={whatsappHref(teamWhatsapp, "Hi Art I Do, about my booking:")} target="_blank" rel="noopener" className={buttonClass("ghost", "md")}>WhatsApp us</a>}
      </div>
    </Card>
  );
}

function Details({ b }: { b: CustomerBooking }) {
  return (
    <div className="rounded-[var(--radius-card)] bg-white p-6 text-ink shadow-[6px_6px_0_var(--color-turquoise)]">
      <p className="text-sm text-ink-soft">Booking reference</p>
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-xl font-bold tracking-wider">{b.reference}</p>
        <CopyButton value={b.reference} />
      </div>
      <ul className="mt-5 space-y-3 text-sm">
        <li className="flex gap-3"><MapPin aria-hidden className="size-5 shrink-0 text-turquoise" /><span><strong>{b.location.name}</strong><br />{b.location.address}</span></li>
        <li className="flex gap-3"><CalendarDays aria-hidden className="size-5 shrink-0 text-turquoise" /><span>{dateLong(b.session_date)}<br />{b.session_label}</span></li>
        <li className="flex gap-3"><Users aria-hidden className="size-5 shrink-0 text-turquoise" /><span>{b.package.name} · {b.guests} guests{b.has_under_18 ? ` · ${b.under_18_count} under 18 (${b.under_18_ages})` : ""}</span></li>
      </ul>
      <dl className="mt-5 space-y-1 border-t-2 border-dashed border-stone-300 pt-4 text-sm">
        <div className="flex justify-between"><dt>{b.experience.name}{b.event_title ? ` · ${b.event_title}` : ""}</dt><dd /></div>
        <div className="flex justify-between"><dt>{b.guests} × {naira(b.price_per_guest)}</dt><dd>{naira(b.subtotal)}</dd></div>
        {b.addons.map((a) => (
          <div key={a.name} className="flex justify-between gap-3"><dt>{a.name}{a.quantity > 1 ? ` × ${a.quantity}` : ""}</dt><dd>{naira(a.line_total)}</dd></div>
        ))}
        <div className="flex items-baseline justify-between pt-2"><dt className="font-bold">Total</dt><dd className="font-display text-2xl font-extrabold text-turquoise-ink">{naira(b.total)}</dd></div>
      </dl>
      <p className="mt-4 text-xs text-ink-soft">Arrive at least 10 minutes early. Sessions end on time at the two-and-a-half-hour mark.</p>
    </div>
  );
}
