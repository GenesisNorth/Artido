import { notFound } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel, StatusBadge, adminInput, Label } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { dateLong, dateTime, lagosToday, naira, addDays } from "@/lib/format";
import { confirmPrivateEvent, recordEnquiryPayment, saveEnquiryNotes, sendQuote, setEnquiryStatus } from "../actions";
import { DatePicker, NumberInput, Select } from "@/components/ui/pickers";

export const metadata = { title: "Enquiry" };

export default async function EnquiryDetail({ params }: PageProps<"/admin/enquiries/[id]">) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await serverClient();
  const [{ data: e }, { data: locations }, { data: templates }, { data: payments }, { data: notes }] = await Promise.all([
    sb.from("enquiries").select("*").eq("id", id).maybeSingle(),
    sb.from("locations").select("id, name").neq("status", "inactive").order("sort_order"),
    sb.from("session_templates").select("id, label").eq("active", true).order("start_time"),
    sb.from("payments").select("id, amount_received, transfer_reference, internal_notes, reviewed_at").eq("enquiry_id", id).order("reviewed_at", { ascending: false }),
    sb.from("notifications").select("id, template, status, created_at").eq("enquiry_id", id).order("created_at", { ascending: false }),
  ]);
  if (!e) notFound();
  const locName = (lid: string | null) => locations?.find((l) => l.id === lid)?.name;
  const deposit = e.quote_total ? Math.ceil((e.quote_total * (e.deposit_percent ?? 0)) / 100) : 0;
  const balance = e.quote_total ? Math.max(e.quote_total - e.amount_received, 0) : 0;
  const today = lagosToday();

  return (
    <>
      <PageHeader back={{ href: "/admin/enquiries", label: "Private events" }} title={e.name} subtitle={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={e.status} kind="enquiry" /> {e.event_type} · {e.guests} guests</span>} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          <Panel title="Request">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <Item label="Contact">{e.email}<br />{e.phone}{e.whatsapp && <><br />WhatsApp {e.whatsapp}</>}{e.company && <><br />{e.company}</>}</Item>
              <Item label="Preferred">{e.preferred_date ? dateLong(e.preferred_date) : "Flexible"}{e.preferred_time && ` · ${e.preferred_time}`}<br />{locName(e.preferred_location_id) ?? "Any location"}{e.duration && ` · ${e.duration}`}</Item>
              <Item label="Budget">{e.budget_band ?? "Not given"}</Item>
              <Item label="Activities">{e.activities.length ? e.activities.join(", ") : "—"}</Item>
              {e.food_requirements && <Item label="Food / allergies">{e.food_requirements}</Item>}
              {e.additional_info && <Item label="More details">{e.additional_info}</Item>}
              <Item label="Received">{dateTime(e.created_at)}</Item>
            </dl>
          </Panel>

          <Panel title="Quotation">
            {e.quote_total && (
              <p className="mb-4 rounded-xl bg-turquoise-tint p-3 text-sm">
                Quoted <strong>{naira(e.quote_total)}</strong>{e.deposit_percent ? `, ${e.deposit_percent}% deposit (${naira(deposit)})` : ""}{e.quote_expiry && `, valid until ${dateLong(e.quote_expiry)}`}.
                {e.quote_sent_at && <> Sent {dateTime(e.quote_sent_at)}.</>}
              </p>
            )}
            <ActionForm action={sendQuote} className="grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="id" value={e.id} />
              <div><Label htmlFor="q-total">Total (₦)</Label><input id="q-total" name="total" inputMode="numeric" required defaultValue={e.quote_total ?? ""} className={adminInput} /></div>
              <div><Label htmlFor="q-dep">Deposit %</Label><NumberInput id="q-dep" name="deposit" min={0} max={100} step={5} defaultValue={e.deposit_percent ?? 50} className={adminInput} /></div>
              <div><Label htmlFor="q-exp">Valid until</Label><DatePicker id="q-exp" name="expiry" min={today} required defaultValue={e.quote_expiry ?? addDays(today, 7)} className={adminInput} /></div>
              <div className="sm:col-span-3"><Label htmlFor="q-terms">Payment terms and what&apos;s included</Label><textarea id="q-terms" name="terms" rows={4} defaultValue={e.payment_terms ?? ""} className={adminInput} placeholder="e.g. 50% deposit secures the date; balance due 3 days before. Includes figurines, paints, host, decor." /></div>
              <div className="sm:col-span-3"><SubmitButton>{e.quote_total ? "Update and resend quote" : "Send quote"}</SubmitButton></div>
            </ActionForm>
          </Panel>

          <Panel title="Payments received">
            {e.quote_total ? <p className="mb-3 text-sm">Received <strong>{naira(e.amount_received)}</strong> of {naira(e.quote_total)} · balance <strong>{naira(balance)}</strong></p> : <p className="mb-3 text-sm text-ink-soft">Send a quote before recording payments.</p>}
            <ul className="mb-4 divide-y divide-stone-100 text-sm">
              {(payments ?? []).map((p) => <li key={p.id} className="py-2">{naira(p.amount_received)} · ref <span className="font-mono">{p.transfer_reference ?? "—"}</span>{p.reviewed_at && ` · ${dateTime(p.reviewed_at)}`}{p.internal_notes && <span className="block text-ink-soft">{p.internal_notes}</span>}</li>)}
            </ul>
            {e.quote_total && (
              <ActionForm action={recordEnquiryPayment} confirm="Record this payment? Only once the money is in the bank account." className="grid gap-3 sm:grid-cols-3">
                <input type="hidden" name="id" value={e.id} />
                <div><Label htmlFor="p-amt">Amount (₦)</Label><input id="p-amt" name="amount" inputMode="numeric" required className={adminInput} defaultValue={e.amount_received === 0 && deposit ? deposit : balance || ""} /></div>
                <div><Label htmlFor="p-ref">Transfer reference</Label><input id="p-ref" name="reference" className={adminInput} /></div>
                <div><Label htmlFor="p-note">Note</Label><input id="p-note" name="notes" className={adminInput} /></div>
                <div className="sm:col-span-3"><SubmitButton variant="ghost">Record payment</SubmitButton></div>
              </ActionForm>
            )}
          </Panel>

          <Panel title="Confirm the event">
            {e.status === "confirmed" ? (
              <p className="text-sm">Confirmed for <strong>{e.confirmed_date && dateLong(e.confirmed_date)}</strong> at {locName(e.confirmed_location_id)} · {templates?.find((t) => t.id === e.confirmed_session_template_id)?.label ?? "whole day"}. Public bookings are closed for that slot.</p>
            ) : (
              <ActionForm action={confirmPrivateEvent} className="grid gap-3 sm:grid-cols-3">
                <input type="hidden" name="id" value={e.id} />
                <div><Label htmlFor="c-loc">Location</Label><Select id="c-loc" name="location" defaultValue={e.preferred_location_id ?? undefined} className={adminInput} options={(locations ?? []).map((l) => ({ value: l.id, label: l.name }))} /></div>
                <div><Label htmlFor="c-date">Date</Label><DatePicker id="c-date" name="date" min={today} required defaultValue={e.preferred_date ?? ""} className={adminInput} /></div>
                <div><Label htmlFor="c-ses">Session</Label><Select id="c-ses" name="session" defaultValue="" className={adminInput} options={[{ value: "", label: "Whole day" }, ...(templates ?? []).map((t) => ({ value: t.id, label: t.label }))]} /></div>
                <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="override" /> Confirm even if public bookings already exist in that slot (reschedule them yourself)</label>
                <div className="sm:col-span-3">
                  <p className="mb-2 text-xs text-ink-soft">Needs the quote accepted and paid as agreed (status Accepted, Deposit paid or Paid in full).</p>
                  <SubmitButton>Confirm private event</SubmitButton>
                </div>
              </ActionForm>
            )}
          </Panel>
        </div>

        <div className="min-w-0 space-y-6">
          <Panel title="Status">
            <ActionForm action={setEnquiryStatus} className="flex gap-2">
              <input type="hidden" name="id" value={e.id} />
              <div className="min-w-0 flex-1"><Select name="status" aria-label="Status" required className={adminInput}
                defaultValue={["new", "contacted", "quoted", "accepted", "lost"].includes(e.status) ? e.status : ""}
                placeholder={e.status.replace(/_/g, " ").replace(/^./, (c: string) => c.toUpperCase())}
                options={["new", "contacted", "quoted", "accepted", "lost"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))} /></div>
              <SubmitButton variant="ghost">Save</SubmitButton>
            </ActionForm>
            <p className="mt-2 text-xs text-ink-soft">Deposit paid, Paid in full and Confirmed are set by recording payments and confirming.</p>
          </Panel>
          <Panel title="Notes">
            <ActionForm action={saveEnquiryNotes}>
              <input type="hidden" name="id" value={e.id} />
              <textarea name="notes" rows={5} defaultValue={e.notes ?? ""} aria-label="Notes" className={adminInput} placeholder="Calls, decisions, special requests." />
              <SubmitButton variant="ghost" className="mt-2">Save notes</SubmitButton>
            </ActionForm>
          </Panel>
          <Panel title="Messages">
            {(notes ?? []).length === 0 ? <p className="text-sm text-ink-soft">None yet.</p> : (
              <ul className="space-y-1 text-sm">{(notes ?? []).map((n) => <li key={n.id}>{n.template.replace(/_/g, " ")} · <span className="text-ink-soft">{n.status}</span></li>)}</ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs font-bold uppercase tracking-wide text-ink-soft">{label}</dt><dd className="mt-0.5">{children}</dd></div>;
}
