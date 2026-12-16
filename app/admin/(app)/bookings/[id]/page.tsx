import Link from "next/link";
import { notFound } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel, StatusBadge, Table, Td, adminInput, Label } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AllergyBadge, Badge } from "@/components/ui/badge";
import { AGE_RANGES, ALLERGIES, DIETARY, dateLong, dateTime, labelFor, lagosToday, naira } from "@/lib/format";
import { approvePayment, cancelBooking, rejectPayment, rescheduleBooking, resendConfirmation, saveNotes } from "../actions";

export const metadata = { title: "Booking" };

export default async function BookingDetail({ params }: PageProps<"/admin/bookings/[id]">) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await serverClient();
  const [{ data: b }, { data: row }, { data: addons }, { data: payments }, { data: guests }, { data: events }, { data: notes }, { data: sessions }] = await Promise.all([
    sb.from("bookings").select("*").eq("id", id).maybeSingle(),
    sb.from("booking_list").select("location_name, session_label, package_name, experience_name, registered_count").eq("id", id).maybeSingle(),
    sb.from("booking_addons").select("*").eq("booking_id", id),
    sb.from("payments").select("*").eq("booking_id", id).order("submitted_at", { ascending: false }),
    sb.from("guest_registrations").select("*").eq("booking_id", id).order("registered_at"),
    sb.from("booking_events").select("*").eq("booking_id", id).order("at", { ascending: false }),
    sb.from("notifications").select("id, channel, recipient, template, status, error, created_at, sent_at").eq("booking_id", id).order("created_at", { ascending: false }).limit(30),
    sb.from("session_templates").select("id, label, open_to_under_18").eq("active", true).order("start_time"),
  ]);
  if (!b || !row) notFound();

  const receipts = await Promise.all((payments ?? []).map(async (p) => {
    if (!p.receipt_path) return null;
    const { data } = await sb.storage.from("receipts").createSignedUrl(p.receipt_path, 600);
    return data?.signedUrl ?? null;
  }));

  const live = ["confirmed", "rescheduled"].includes(b.status);
  const canCancel = ["pending_payment", "awaiting_verification", "confirmed", "rescheduled"].includes(b.status);
  const awaiting = b.status === "awaiting_verification";
  const allergyGroup = (b.group_allergies ?? []).length > 0 || !!b.allergy_notes;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/bookings", label: "Bookings" }}
        title={b.reference}
        subtitle={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={b.status} /> {row.experience_name} · {row.package_name} · {b.guests} guests</span>}
        actions={live ? (
          <ActionForm action={resendConfirmation}><input type="hidden" name="id" value={b.id} /><SubmitButton variant="ghost">Resend confirmation</SubmitButton></ActionForm>
        ) : undefined}
      />

      {awaiting && (
        <Panel title="Verify payment" className="mb-6 ring-2 ring-turquoise">
          <p className="mb-4 text-sm text-ink-soft">Check the bank app for a transfer of <strong className="text-ink">{naira(b.total)}</strong> with the reference shown below before approving. Approving confirms the booking and issues the group code. It can&apos;t be undone except by cancelling.</p>
          <div className="grid gap-6 lg:grid-cols-2">
            <ActionForm action={approvePayment} confirm={`Approve ${naira(b.total)} for ${b.reference}? Only do this once the money is in the account.`}>
              <input type="hidden" name="id" value={b.id} />
              <Label htmlFor="approve-notes">Internal note (optional)</Label>
              <input id="approve-notes" name="notes" className={adminInput} placeholder="e.g. Seen in GTB app 15:42" />
              <SubmitButton className="mt-3">Approve payment</SubmitButton>
            </ActionForm>
            <ActionForm action={rejectPayment}>
              <input type="hidden" name="id" value={b.id} />
              <Label htmlFor="reject-reason">Reason (the customer sees this)</Label>
              <input id="reject-reason" name="reason" required className={adminInput} placeholder="e.g. We can't find a transfer for this amount yet" />
              <SubmitButton variant="danger" className="mt-3">Reject and ask again</SubmitButton>
            </ActionForm>
          </div>
        </Panel>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          <Panel title="Session">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Item label="Date">{dateLong(b.session_date)}</Item>
              <Item label="Session">{row.session_label}</Item>
              <Item label="Location">{row.location_name}</Item>
              <Item label="Group code">{b.group_code ? <span className="font-mono font-bold">{b.group_code}</span> : <span className="text-ink-soft">Issued on approval</span>}</Item>
              <Item label="Guests">{b.guests} booked · {row.registered_count} registered</Item>
              <Item label="Under 18s">{b.has_under_18 ? `${b.under_18_count} (${b.under_18_ages ?? "ages not given"})` : "None"}</Item>
              {b.status === "pending_payment" && b.hold_expires_at && <Item label="Hold expires">{dateTime(b.hold_expires_at)}</Item>}
              {b.cancel_reason && <Item label="Cancel reason">{b.cancel_reason}</Item>}
            </dl>
          </Panel>

          <Panel title="Price">
            <dl className="space-y-2 text-sm">
              <Row label={`${b.guests} × ${naira(b.price_per_guest)}${b.adjustment_percent ? ` (${b.adjustment_percent > 0 ? "+" : ""}${b.adjustment_percent}% on ${naira(b.unit_price)})` : ""}`} value={naira(b.subtotal)} />
              {(addons ?? []).map((a) => <Row key={a.id} label={`${a.name}${a.quantity > 1 ? ` × ${a.quantity}` : ""}`} value={naira(a.line_total)} />)}
              {b.discount_total > 0 && <Row label="Discount" value={`− ${naira(b.discount_total)}`} />}
              <div className="border-t border-stone-200 pt-2"><Row label={<strong>Total</strong>} value={<strong>{naira(b.total)}</strong>} /></div>
            </dl>
          </Panel>

          <Panel title={<span className="flex items-center gap-2">Guests {(allergyGroup || (guests ?? []).some((g) => g.allergies.length || g.allergy_notes)) && <AllergyBadge />}</span>}>
            {allergyGroup && (
              <p className="mb-4 rounded-xl bg-red/5 p-3 text-sm ring-1 ring-red/30">
                <strong className="text-red-bright">Organiser says the group has:</strong>{" "}
                {[...(b.group_allergies ?? []).map((a: string) => labelFor(ALLERGIES, a)), ...(b.group_dietary ?? []).map((d: string) => labelFor(DIETARY, d))].join(", ") || "—"}
                {b.allergy_notes && <> · {b.allergy_notes}</>}
              </p>
            )}
            <Table head={["#", "Guest", "Age", "Allergies / dietary"]} empty={live ? "No one has registered yet. Share the group code with the organiser." : "Guests register once the booking is confirmed."}>
              {(guests ?? []).map((g, i) => (
                <tr key={g.id}>
                  <Td className="font-mono text-ink-soft">{String(i + 1).padStart(2, "0")}</Td>
                  <Td>
                    {g.full_name}{g.nickname && <span className="text-ink-soft"> “{g.nickname}”</span>}
                    {g.is_organiser && <Badge tone="blue" className="ml-2">Organiser</Badge>}
                    <span className="block text-xs text-ink-soft">{g.email}</span>
                  </Td>
                  <Td>{labelFor(AGE_RANGES, g.age_range)}</Td>
                  <Td>
                    {g.allergies.length || g.dietary.length || g.allergy_notes ? (
                      <span className={g.allergies.length || g.allergy_notes ? "font-semibold text-red-bright" : ""}>
                        {[...g.allergies.map((a: string) => labelFor(ALLERGIES, a)), ...g.dietary.map((d: string) => labelFor(DIETARY, d))].join(", ")}
                        {g.allergy_notes && <span className="block text-xs">{g.allergy_notes}</span>}
                      </span>
                    ) : <span className="text-ink-soft">None</span>}
                  </Td>
                </tr>
              ))}
            </Table>
          </Panel>

          <Panel title="Payments">
            {(payments ?? []).length === 0 ? <p className="text-ink-soft">No proof of payment yet.</p> : (
              <ul className="divide-y divide-stone-100">
                {(payments ?? []).map((p, i) => (
                  <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-semibold">Submitted {dateTime(p.submitted_at)}</p>
                      <p className="text-ink-soft">Transfer reference: <span className="font-mono text-ink">{p.transfer_reference ?? "—"}</span>{p.amount_claimed && <> · claimed {naira(p.amount_claimed)}</>}</p>
                      {p.reason && <p className="text-red-bright">Rejected: {p.reason}</p>}
                      {p.reviewed_at && <p className="text-ink-soft">Reviewed {dateTime(p.reviewed_at)}</p>}
                      {p.internal_notes && <p className="text-ink-soft">Note: {p.internal_notes}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={p.decision === "approved" ? "green" : p.decision === "rejected" ? "grey" : "blue"}>{p.decision}</Badge>
                      {receipts[i] && <a href={receipts[i]!} target="_blank" rel="noopener noreferrer" className="font-semibold text-turquoise-deep underline">View receipt</a>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="min-w-0 space-y-6">
          <Panel title="Organiser">
            <p className="font-semibold">{b.organiser_name}</p>
            <p><a className="text-turquoise-deep underline" href={`mailto:${b.organiser_email}`}>{b.organiser_email}</a></p>
            {b.organiser_whatsapp && <p><a className="text-turquoise-deep underline" href={`https://wa.me/${b.organiser_whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">WhatsApp {b.organiser_whatsapp}</a></p>}
            <p className="mt-2 text-xs text-ink-soft">Booked {dateTime(b.created_at)}{b.confirmed_at && ` · confirmed ${dateTime(b.confirmed_at)}`}</p>
          </Panel>

          <Panel title="Internal notes">
            <ActionForm action={saveNotes}>
              <input type="hidden" name="id" value={b.id} />
              <textarea name="notes" rows={4} defaultValue={b.internal_notes ?? ""} aria-label="Internal notes" className={adminInput} placeholder="Only staff see this." />
              <SubmitButton variant="ghost" className="mt-2">Save notes</SubmitButton>
            </ActionForm>
          </Panel>

          {live && (
            <Panel title="Reschedule">
              <ActionForm action={rescheduleBooking}>
                <input type="hidden" name="id" value={b.id} />
                <Label htmlFor="rs-date">New date</Label>
                <input id="rs-date" type="date" name="date" min={lagosToday()} required className={adminInput} />
                <div className="mt-3"><Label htmlFor="rs-session">Session</Label>
                  <select id="rs-session" name="session" required className={adminInput}>
                    {(sessions ?? []).filter((s) => !b.has_under_18 || s.open_to_under_18).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </div>
                <p className="mt-2 text-xs text-ink-soft">Same location. Capacity is checked; the organiser and guests are told.</p>
                <SubmitButton variant="ghost" className="mt-2">Move booking</SubmitButton>
              </ActionForm>
            </Panel>
          )}

          {canCancel && (
            <Panel title="Cancel booking">
              <ActionForm action={cancelBooking} confirm={`Cancel ${b.reference}? The places are released and the organiser is told. Refunds are handled outside the system.`}>
                <input type="hidden" name="id" value={b.id} />
                <Label htmlFor="cancel-reason">Reason</Label>
                <input id="cancel-reason" name="reason" className={adminInput} placeholder="e.g. Customer request" />
                <SubmitButton variant="danger" className="mt-2">Cancel booking</SubmitButton>
              </ActionForm>
            </Panel>
          )}

          <Panel title="History">
            <ol className="space-y-3 text-sm">
              {(events ?? []).map((e) => (
                <li key={e.id}>
                  <p className="font-semibold">{e.kind.replace(/_/g, " ")}</p>
                  <p className="text-xs text-ink-soft">{dateTime(e.at)}{e.actor_label && ` · ${e.actor_label}`}{e.data?.reason && ` · ${e.data.reason}`}</p>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel title="Messages">
            {(notes ?? []).length === 0 ? <p className="text-sm text-ink-soft">No messages queued.</p> : (
              <ul className="space-y-2 text-sm">
                {(notes ?? []).map((n) => (
                  <li key={n.id} className="flex items-start justify-between gap-2">
                    <span>{n.template.replace(/_/g, " ")}<span className="block text-xs text-ink-soft">{n.channel} · {n.recipient}</span></span>
                    <Badge tone={n.status === "sent" ? "green" : n.status === "failed" ? "red" : "grey"}>{n.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-ink-soft">Messages stay “queued” until an email provider is connected in Settings.</p>
          </Panel>
        </div>
      </div>
      <p className="mt-8 text-sm"><Link href={`/admin/sessions?location=${b.location_id}&date=${b.session_date}&session=${b.session_template_id}`} className="font-semibold text-turquoise-deep hover:underline">Open this session&apos;s sheet →</Link></p>
    </>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs font-bold uppercase tracking-wide text-ink-soft">{label}</dt><dd className="mt-0.5">{children}</dd></div>;
}
function Row({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return <div className="flex justify-between gap-4"><dt>{label}</dt><dd className="whitespace-nowrap">{value}</dd></div>;
}
