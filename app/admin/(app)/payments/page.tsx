import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel, adminInput } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AllergyBadge } from "@/components/ui/badge";
import { dateShort, dateTime, naira } from "@/lib/format";
import { approvePayment, rejectPayment } from "../bookings/actions";

export const metadata = { title: "Payments" };

export default async function PaymentsPage() {
  await requireStaff();
  const sb = await serverClient();
  const { data: rows } = await sb.from("booking_list")
    .select("id, reference, organiser_name, organiser_email, total, guests, session_date, session_label, location_name, package_name, has_allergy")
    .eq("status", "awaiting_verification").order("session_date");
  const ids = (rows ?? []).map((r) => r.id);
  const { data: pays } = ids.length
    ? await sb.from("payments").select("booking_id, transfer_reference, receipt_path, submitted_at, amount_claimed").in("booking_id", ids).eq("decision", "pending").order("submitted_at", { ascending: false })
    : { data: [] };
  const latest = new Map<string, NonNullable<typeof pays>[number]>();
  for (const p of pays ?? []) if (p.booking_id && !latest.has(p.booking_id)) latest.set(p.booking_id, p);
  const urls = new Map<string, string>();
  await Promise.all([...latest.values()].map(async (p) => {
    if (!p.receipt_path) return;
    const { data } = await sb.storage.from("receipts").createSignedUrl(p.receipt_path, 600);
    if (data) urls.set(p.booking_id!, data.signedUrl);
  }));

  return (
    <>
      <PageHeader title="Payments to verify" subtitle="Check each transfer has arrived in the bank account before approving. Soonest sessions first." />
      {(rows ?? []).length === 0 ? (
        <Panel><p className="text-ink-soft">Nothing waiting. New receipts appear here as soon as customers upload them.</p></Panel>
      ) : (
        <div className="space-y-4">
          {(rows ?? []).map((b) => {
            const p = latest.get(b.id);
            return (
              <Panel key={b.id}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <Link href={`/admin/bookings/${b.id}`} className="font-mono text-lg font-bold text-turquoise-deep hover:underline">{b.reference}</Link>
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
                <div className="mt-4 grid gap-4 border-t border-stone-100 pt-4 md:grid-cols-2">
                  <ActionForm action={approvePayment} confirm={`Approve ${naira(b.total)} for ${b.reference}? Only if the money is in the account.`} className="flex flex-wrap items-start gap-2">
                    <input type="hidden" name="id" value={b.id} />
                    <input name="notes" aria-label="Internal note" placeholder="Internal note (optional)" className={`${adminInput} min-w-0 flex-1`} />
                    <SubmitButton>Approve</SubmitButton>
                  </ActionForm>
                  <ActionForm action={rejectPayment} className="flex flex-wrap items-start gap-2">
                    <input type="hidden" name="id" value={b.id} />
                    <input name="reason" required aria-label="Reason for rejection" placeholder="Reason (customer sees this)" className={`${adminInput} min-w-0 flex-1`} />
                    <SubmitButton variant="danger">Reject</SubmitButton>
                  </ActionForm>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </>
  );
}
