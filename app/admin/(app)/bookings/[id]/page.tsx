import Link from "next/link";
import { notFound } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { EditRow, PageHeader, Panel, StatusBadge, Table, Td, adminInput, Label } from "@/components/admin/ui";
import { DuplicateWarnings, VerifyPaymentForms, type PaymentCheck } from "@/components/admin/payment-forms";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AllergyBadge, Badge } from "@/components/ui/badge";
import { AGE_RANGES, ALLERGIES, DIETARY, dateLong, dateTime, labelFor, lagosToday, naira } from "@/lib/format";
import { cancelBooking, recordRefund, removeGuest, rescheduleBooking, resendConfirmation, saveNotes, updateGuest } from "../actions";

export const metadata = { title: "Booking" };

export default async function BookingDetail({ params }: PageProps<"/admin/bookings/[id]">) {
  const me = await requireStaff();
  const owner = me.role === "owner";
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
  const [{ data: staffRows }, { data: checkRows }] = await Promise.all([
    sb.from("staff").select("user_id, full_name"),
    sb.rpc("payment_checks", { p_bookings: [id] }),
  ]);
  const staffName = new Map((staffRows ?? []).map((s) => [s.user_id as string, s.full_name as string]));
  const check = ((checkRows ?? []) as PaymentCheck[])[0];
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
        <Panel title="Verify payment" className={`mb-6 ring-2 ${check?.overdue ? "ring-red-bright" : "ring-turquoise"}`}>
          <p className="mb-4 text-sm text-ink-soft">Check the bank app for a transfer of <strong className="text-ink">{naira(b.total)}</strong> with the reference shown under Payments. Approving confirms the booking and issues the group code. It can&apos;t be undone except by cancelling.</p>
          {check?.overdue && <p className="mb-4 text-sm font-semibold text-red-bright">Urgent: this receipt has waited a long time or the session is within 24 hours.</p>}
          <DuplicateWarnings check={check} />
          <div className="mt-4"><VerifyPaymentForms bookingId={b.id} reference={b.reference} total={b.total} owner={owner} /></div>
        </Panel>
      )}

      {b.refund_status && <RefundPanel b={b} owner={owner} byName={b.refund_by ? staffName.get(b.refund_by) : undefined} />}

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
            <Table head={["#", "Guest", "Age", "Allergies / dietary", ""]} empty={live ? "No one has registered yet. Share the group code with the organiser." : "Guests register once the booking is confirmed."}>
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
                  <Td className="w-0"><GuestFix guest={g} /></Td>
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
                      <p className="text-ink-soft">Transfer reference: <span className="font-mono text-ink">{p.transfer_reference ?? "—"}</span>{p.amount_claimed && <> · due {naira(p.amount_claimed)}</>}</p>
                      {p.decision === "approved" && p.amount_received != null && (
                        <p className={p.amount_received === p.amount_claimed ? "text-ink" : "font-semibold text-red-bright"}>Received {naira(p.amount_received)}</p>
                      )}
                      {p.amount_override_note && <p className="text-red-bright">Owner accepted a different amount: {p.amount_override_note}</p>}
                      {p.reason && <p className="text-red-bright">Rejected: {p.reason}</p>}
                      {p.reviewed_at && <p className="text-ink-soft">{p.decision === "approved" ? "Approved" : "Reviewed"} {dateTime(p.reviewed_at)}{p.reviewed_by && ` by ${staffName.get(p.reviewed_by) ?? "a former staff member"}`}</p>}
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
              <ActionForm action={cancelBooking} confirm={`Cancel ${b.reference}? The places are released and the organiser is told. If they have paid, a refund is recorded as owed for the owner to settle.`}>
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

type BookingRow = { id: string; refund_status: "owed" | "refunded" | "not_refunded" | null; refund_due: number | null; refund_amount: number | null; refund_note: string | null; refunded_at: string | null };

function RefundPanel({ b, owner, byName }: { b: BookingRow; owner: boolean; byName?: string }) {
  const owed = b.refund_status === "owed";
  return (
    <Panel title="Refund" className={`mb-6 ${owed ? "ring-2 ring-amber-400" : ""}`}>
      {owed ? (
        <p className="text-sm"><strong>Refund owed{b.refund_due != null && `: up to ${naira(b.refund_due)}`}.</strong> {b.refund_note}</p>
      ) : b.refund_status === "refunded" ? (
        <p className="text-sm">Refunded <strong>{naira(b.refund_amount)}</strong>{b.refunded_at && ` on ${dateTime(b.refunded_at)}`}{byName && ` by ${byName}`}.{b.refund_note && ` ${b.refund_note}`}</p>
      ) : (
        <p className="text-sm">Not refunded{b.refunded_at && ` (recorded ${dateTime(b.refunded_at)}${byName ? ` by ${byName}` : ""})`}. {b.refund_note}</p>
      )}
      {owed && (owner ? (
        <ActionForm action={recordRefund} className="mt-4 grid gap-3 sm:grid-cols-[auto_1fr_2fr_auto] sm:items-end">
          <input type="hidden" name="id" value={b.id} />
          <div><Label htmlFor="rf-outcome">Outcome</Label>
            <select id="rf-outcome" name="outcome" className={adminInput} defaultValue="refunded">
              <option value="refunded">Refunded</option>
              <option value="not_refunded">Not refunded</option>
            </select>
          </div>
          <div><Label htmlFor="rf-amount">Amount sent back (₦)</Label><input id="rf-amount" name="amount" inputMode="numeric" className={adminInput} placeholder={b.refund_due != null ? String(b.refund_due) : ""} /></div>
          <div><Label htmlFor="rf-note">Note</Label><input id="rf-note" name="note" className={adminInput} placeholder="e.g. Sent from GTB 14:10, or: no refund under the cancellation policy" /></div>
          <SubmitButton variant="ghost">Record</SubmitButton>
        </ActionForm>
      ) : <p className="mt-2 text-xs text-ink-soft">The owner records refunds.</p>)}
    </Panel>
  );
}

type GuestRow = { id: string; full_name: string; nickname: string | null; email: string; age_range: string; allergies: string[]; dietary: string[]; allergy_notes: string | null };

function GuestFix({ guest: g }: { guest: GuestRow }) {
  return (
    <EditRow summary={<span className="text-xs font-semibold text-turquoise-deep">Fix</span>}>
      <div className="w-[min(80vw,28rem)] space-y-4">
        <ActionForm action={updateGuest} className="space-y-3">
          <input type="hidden" name="guest_id" value={g.id} />
          <div><Label htmlFor={`gn-${g.id}`}>Name</Label><input id={`gn-${g.id}`} name="full_name" defaultValue={g.full_name} required className={adminInput} /></div>
          <div><Label htmlFor={`gk-${g.id}`}>Nickname</Label><input id={`gk-${g.id}`} name="nickname" defaultValue={g.nickname ?? ""} className={adminInput} /></div>
          <div><Label htmlFor={`ge-${g.id}`}>Email</Label><input id={`ge-${g.id}`} type="email" name="email" defaultValue={g.email} required className={adminInput} /></div>
          <div><Label htmlFor={`ga-${g.id}`}>Age range</Label>
            <select id={`ga-${g.id}`} name="age_range" defaultValue={g.age_range} className={adminInput}>
              {AGE_RANGES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </div>
          <fieldset><legend className="text-xs font-bold uppercase tracking-wide text-ink-soft">Allergies</legend>
            <div className="mt-1 grid grid-cols-2 gap-1 text-sm">
              {ALLERGIES.map((a) => <label key={a.value} className="flex items-center gap-2"><input type="checkbox" name="allergies" value={a.value} defaultChecked={g.allergies.includes(a.value)} className="size-4 accent-turquoise" />{a.label}</label>)}
            </div>
          </fieldset>
          <fieldset><legend className="text-xs font-bold uppercase tracking-wide text-ink-soft">Dietary</legend>
            <div className="mt-1 grid grid-cols-2 gap-1 text-sm">
              {DIETARY.map((d) => <label key={d.value} className="flex items-center gap-2"><input type="checkbox" name="dietary" value={d.value} defaultChecked={g.dietary.includes(d.value)} className="size-4 accent-turquoise" />{d.label}</label>)}
            </div>
          </fieldset>
          <div><Label htmlFor={`gx-${g.id}`}>Allergy notes</Label><input id={`gx-${g.id}`} name="allergy_notes" defaultValue={g.allergy_notes ?? ""} className={adminInput} /></div>
          <SubmitButton variant="ghost">Save changes</SubmitButton>
        </ActionForm>
        <ActionForm action={removeGuest} confirm={`Remove ${g.full_name} from this booking? Their place becomes free to register again.`} className="border-t border-stone-100 pt-4">
          <input type="hidden" name="guest_id" value={g.id} />
          <Label htmlFor={`gr-${g.id}`}>Reason for removing</Label>
          <input id={`gr-${g.id}`} name="reason" required className={adminInput} placeholder="e.g. Not part of this group" />
          <SubmitButton variant="danger" className="mt-2">Remove guest</SubmitButton>
        </ActionForm>
      </div>
    </EditRow>
  );
}
