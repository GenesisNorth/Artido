import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel, Stat, StatusBadge } from "@/components/admin/ui";
import { AllergyBadge } from "@/components/ui/badge";
import { dateLong, dateTime, naira } from "@/lib/format";

export const metadata = { title: "Overview" };

type Overview = {
  today: string;
  sessions: { location_id: string; location_name: string; session_template_id: string; label: string; start_time: string; capacity: number | null; booked: number; registered: number; has_allergy: boolean }[];
  awaiting_verification: number;
  verification_overdue: number;
  refunds_owed: number | null;
  pending_payment: number;
  new_enquiries: number;
  revenue_month: number | null;
  outstanding: number | null;
};

export default async function OverviewPage({ searchParams }: PageProps<"/admin">) {
  const me = await requireStaff();
  const sb = await serverClient();
  const [{ data, error }, { data: recent }, sp, { data: clashes }] = await Promise.all([
    sb.rpc("admin_overview"),
    sb.from("booking_list").select("id, reference, status, organiser_name, location_name, session_date, session_label, guests, total, created_at").order("created_at", { ascending: false }).limit(8),
    searchParams,
    sb.rpc("bookings_on_closed_slots", { p_location: null }),
  ]);
  if (error || !data) return <p className="text-red-bright">Couldn&apos;t load the overview. Check the database connection.</p>;
  const o = data as Overview;
  const owner = me.role === "owner";

  return (
    <>
      <PageHeader title={`Hello, ${me.fullName.split(" ")[0]}`} subtitle={dateLong(o.today)} />
      {sp.error === "owner_only" && (
        <p role="alert" className="mb-6 rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">That page is for the owner account only.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={o.verification_overdue > 0 ? `Payments to verify (${o.verification_overdue} urgent)` : "Payments to verify"} value={o.awaiting_verification} href="/admin/payments" tone={o.awaiting_verification > 0 ? "alert" : undefined} />
        <Stat label="Holds waiting for payment" value={o.pending_payment} href="/admin/bookings?status=pending_payment" />
        <Stat label="New private-event enquiries" value={o.new_enquiries} href="/admin/enquiries?status=new" tone={o.new_enquiries > 0 ? "alert" : undefined} />
        {owner ? (
          <Stat label="Confirmed revenue this month" value={naira(o.revenue_month ?? 0)} href="/admin/reports" />
        ) : (
          <Stat label="Sessions running today" value={o.sessions.length} href="/admin/sessions" />
        )}
      </div>
      {o.verification_overdue > 0 && (
        <p role="alert" className="mt-3 rounded-xl bg-red/5 px-4 py-3 text-sm font-semibold text-red-bright ring-1 ring-red/30">
          {o.verification_overdue} {o.verification_overdue === 1 ? "payment has" : "payments have"} waited over 12 hours or {o.verification_overdue === 1 ? "its session is" : "their sessions are"} within 24 hours. <Link href="/admin/payments" className="underline">Verify now</Link>
        </p>
      )}
      {(clashes ?? []).length > 0 && (
        <p className="mt-3 rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">
          {(clashes as { location_id: string }[]).length} {(clashes ?? []).length === 1 ? "booking is" : "bookings are"} on a day or session that is now closed.{" "}
          <Link href={`/admin/locations/${(clashes as { location_id: string }[])[0].location_id}`} className="underline">See opening days</Link>
        </p>
      )}
      {owner && (o.refunds_owed ?? 0) > 0 && (
        <p className="mt-3 rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">
          {o.refunds_owed} {o.refunds_owed === 1 ? "refund is" : "refunds are"} owed to customers. <Link href="/admin/payments/reconcile" className="underline">See refunds owed</Link>
        </p>
      )}
      {owner && o.outstanding != null && o.outstanding > 0 && (
        <p className="mt-3 text-sm text-ink-soft">Outstanding (holds, unverified payments and private-event balances): <strong>{naira(o.outstanding)}</strong></p>
      )}

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Panel title="Today's sessions" actions={<Link className="text-sm font-semibold text-turquoise-deep hover:underline" href="/admin/sessions">All session sheets →</Link>}>
          {o.sessions.length === 0 ? (
            <p className="text-ink-soft">No bookings for today yet.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {o.sessions.map((s) => (
                <li key={s.location_id + s.session_template_id}>
                  <Link href={`/admin/sessions?location=${s.location_id}&date=${o.today}&session=${s.session_template_id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-turquoise-deep">
                    <span>
                      <span className="font-bold">{s.location_name}</span> · {s.label}
                    </span>
                    <span className="flex items-center gap-2 text-sm">
                      {s.has_allergy && <AllergyBadge />}
                      <span>{s.booked}{s.capacity != null && `/${s.capacity}`} booked</span>
                      <span className="text-ink-soft">· {s.registered} registered</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Latest bookings" actions={<Link className="text-sm font-semibold text-turquoise-deep hover:underline" href="/admin/bookings">All bookings →</Link>}>
          {(recent ?? []).length === 0 ? (
            <p className="text-ink-soft">No bookings yet.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {(recent ?? []).map((b) => (
                <li key={b.id}>
                  <Link href={`/admin/bookings/${b.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-turquoise-deep">
                    <span>
                      <span className="font-mono text-sm font-bold">{b.reference}</span> · {b.organiser_name}
                      <span className="block text-xs text-ink-soft">{b.location_name} · {b.session_label} · {b.guests} guests · made {dateTime(b.created_at)}</span>
                    </span>
                    <StatusBadge status={b.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
