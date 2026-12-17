import Link from "next/link";
import { cn } from "@/lib/cn";
import { Badge, type Tone } from "@/components/ui/badge";
import { BOOKING_STATUS, ENQUIRY_STATUS } from "@/lib/format";

export const adminInput =
  "block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-ink shadow-sm shadow-stone-900/5 transition placeholder:text-stone-400 hover:border-stone-400 focus:border-turquoise focus:outline-none focus:ring-4 focus:ring-turquoise/15 aria-invalid:border-red-bright";

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {back && <Link href={back.href} className="text-sm font-semibold text-turquoise-deep hover:underline">← {back.label}</Link>}
        <h1 className="font-display text-3xl font-extrabold uppercase text-turquoise-ink">{title}</h1>
        {subtitle && <div className="mt-1 text-ink-soft">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, actions, className, children }: { title?: React.ReactNode; actions?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200", className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-display text-lg font-extrabold uppercase text-turquoise-ink">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, href, tone }: { label: string; value: React.ReactNode; href?: string; tone?: "alert" }) {
  const body = (
    <div className={cn("rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200", tone === "alert" && "ring-2 ring-red-bright", href && "hover:ring-turquoise")}>
      <p className="text-sm font-semibold text-ink-soft">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold text-turquoise-ink">{value}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function StatusBadge({ status, kind = "booking" }: { status: string; kind?: "booking" | "enquiry" }) {
  const map = kind === "booking" ? BOOKING_STATUS : ENQUIRY_STATUS;
  const s = map[status] ?? { label: status, tone: "grey" as Tone };
  return <Badge tone={s.tone as Tone}>{s.label}</Badge>;
}

export function Table({ head, children, empty, compact }: { head: React.ReactNode[]; children: React.ReactNode; empty?: string; compact?: boolean }) {
  const rows = Array.isArray(children) ? children.filter(Boolean) : children;
  const isEmpty = Array.isArray(rows) && rows.length === 0;
  return (
    <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
      <table className={cn("w-full text-left text-sm", !compact && "min-w-[640px]")}>
        <thead className="bg-stone-50 text-xs uppercase tracking-wide text-ink-soft">
          <tr>{head.map((h, i) => <th key={i} className="px-4 py-3 font-bold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {isEmpty ? <tr><td colSpan={head.length} className="px-4 py-10 text-center text-ink-soft">{empty ?? "Nothing here yet."}</td></tr> : rows}
        </tbody>
      </table>
    </div>
  );
}

export function Td({ className, children, colSpan }: { className?: string; children?: React.ReactNode; colSpan?: number }) {
  return <td colSpan={colSpan} className={cn("px-4 py-3 align-top", className)}>{children}</td>;
}

export function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return <label htmlFor={htmlFor} className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-soft">{children}</label>;
}

export function OwnerNote({ owner, what }: { owner: boolean; what: string }) {
  if (owner) return null;
  return <p className="mb-4 rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">Only the owner account can change {what}. You can view them here.</p>;
}

/** A collapsible row with an edit form inside. */
export function EditRow({ summary, children, open }: { summary: React.ReactNode; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 p-4 hover:bg-turquoise-tint/40">{summary}</summary>
      <div className="border-t border-stone-100 p-4">{children}</div>
    </details>
  );
}
