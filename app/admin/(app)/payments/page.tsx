import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel } from "@/components/admin/ui";
import { DuplicateWarnings, VerifyPaymentForms, type PaymentCheck as Check } from "@/components/admin/payment-forms";
import { AllergyBadge, Badge } from "@/components/ui/badge";
import { dateShort, dateTime, naira } from "@/lib/format";

export const metadata = { title: "Payments" };

export default async function PaymentsPage() {
  const me = await requireStaff();
  const owner = me.role === "owner";
  const sb = await serverClient();
  const { data: rows } = await sb.from("booking_list")
    .select("id, reference, organiser_name, organiser_email, total, guests, session_date, session_label, location_name, package_name, has_allergy")
    .eq("status", "awaiting_verification").order("session_date");
  const ids = (rows ?? []).map((r) => r.id);
  const [{ data: pays }, { data: checkRows }] = ids.length
    ? await Promise.all([
        sb.from("payments").select("booking_id, transfer_reference, receipt_path, submitted_at, amount_claimed").in("booking_id", ids).eq("decision", "pending").order("submitted_at", { ascending: false }),
        sb.rpc("payment_checks", { p_bookings: ids }),
      ])
    : [{ data: [] }, { data: [] }];
  const latest = new Map<string, NonNullable<typeof pays>[number]>();
  for (const p of pays ?? []) if (p.booking_id && !latest.has(p.booking_id)) latest.set(p.booking_id, p);
  const checks = new Map(((checkRows ?? []) as Check[]).map((c) => [c.booking_id, c]));
  const urls = new Map<string, string>();
  await Promise.all([...latest.values()].map(async (p) => {
    if (!p.receipt_path) return;
    const { data } = await sb.storage.from("receipts").createSignedUrl(p.receipt_path, 600);
    if (data) urls.set(p.booking_id!, data.signedUrl);
  }));

  return (
    <>
      <PageHeader
        title="Payments to verify"
        subtitle="Approve only when you can see the money in the bank account. Soonest sessions first."
        actions={owner ? <Link href="/admin/payments/reconcile" className="text-sm font-semibold text-turquoise-deep hover:underline">Daily reconciliation →</Link> : undefined}
      />
      {(rows ?? []).length === 0 ? (
        <Panel><p className="text-ink-soft">Nothing waiting. New receipts appear here as soon as customers upload them.</p></Panel>
      ) : (
        <div className="space-y-4">
          {(rows ?? []).map((b) => {
            const p = latest.get(b.id);
            const c = checks.get(b.id);
            return (
              <Panel key={b.id} className={c?.overdue ? "ring-2 ring-red-bright" : undefined}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/bookings/${b.id}`} className="font-mono text-lg font-bold text-turquoise-deep hover:underline">{b.reference}</Link>
                      {c?.overdue && <Badge tone="red">Urgent</Badge>}
                      {c?.waiting_hours != null && c.waiting_hours >= 1 && <span className="text-xs text-ink-soft">waiting {c.waiting_hours} h</span>}
                    </div>
                    <p className="font-semibold">{b.organiser_name} <span className="font-normal text-ink-soft">· {b.organiser_email}</span></p>
                    <p className="text-sm text-ink-soft">{dateShort(b.session_date)} · {b.session_label} · {b.location_name} · {b.package_name}, {b.guests} guests</p>
                    {b.has_allergy && <AllergyBadge className="mt-1" />}
                  </div>
                  <div className="text-right">
                    <p className="font-display text-3xl font-extrabold text-turquoise-ink">{naira(b.total)}</p>
                    {p && <p className="text-sm">Ref <span className="font-mono font-bold">{p.transfer_reference ?? "—"}</span></p>}
                    {p && <p className="text-xs text-ink-soft">uploaded {dateTime(p.submitted_at)}</p>}
                    {urls.get(b.id) && <a href={urls.get(b.id)} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-turquoise-deep underline">Open receipt</a>}
                  </div>
                </div>
                <DuplicateWarnings check={c} />
                <div className="mt-4 border-t border-stone-100 pt-4">
                  <VerifyPaymentForms bookingId={b.id} reference={b.reference} total={b.total} owner={owner} />
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </>
  );
}

