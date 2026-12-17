import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { loadSessionSheet, slotFromParams } from "@/lib/server/session-sheet";
import { PageHeader, Panel, StatusBadge, Table, Td, adminInput, Label } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AllergyBadge, Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { AGE_RANGES, ALLERGIES, DIETARY, dateLong, labelFor, lagosToday } from "@/lib/format";
import { clearCharacters, dealCharacters, swapCharacter } from "./actions";
import { DatePicker, NumberInput, Select } from "@/components/ui/pickers";

export const metadata = { title: "Session sheets" };

export default async function SessionsPage({ searchParams }: PageProps<"/admin/sessions">) {
  await requireStaff();
  const sp = await searchParams;
  const sb = await serverClient();
  const [{ data: locations }, { data: templates }, { data: sets }, { data: allChars }] = await Promise.all([
    sb.from("locations").select("id, name, status").neq("status", "inactive").order("sort_order"),
    sb.from("session_templates").select("id, label").eq("active", true).order("start_time"),
    sb.from("character_sets").select("id, name, character_set_items(count)").order("name"),
    sb.from("characters").select("id, name").eq("active", true).order("name"),
  ]);
  const slot = slotFromParams(sp);
  const date = slot?.date ?? (typeof sp.date === "string" ? sp.date : lagosToday());

  return (
    <>
      <PageHeader title="Session sheets" subtitle="Everything the host needs: who is coming, ages, allergies, add-ons and character cards." />
      <form className="mb-6 grid gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 sm:grid-cols-4">
        <div><Label htmlFor="s-loc">Location</Label>
          <Select id="s-loc" name="location" defaultValue={slot?.location ?? locations?.[0]?.id} className={adminInput}
            options={(locations ?? []).map((l) => ({ value: l.id, label: l.name }))} /></div>
        <div><Label htmlFor="s-date">Date</Label><DatePicker id="s-date" name="date" defaultValue={date} required className={adminInput} /></div>
        <div><Label htmlFor="s-ses">Session</Label>
          <Select id="s-ses" name="session" defaultValue={slot?.session} className={adminInput}
            options={(templates ?? []).map((t) => ({ value: t.id, label: t.label }))} /></div>
        <div className="flex items-end"><button className={buttonClass("solid", "sm", "w-full normal-case tracking-normal")}>Open sheet</button></div>
      </form>
      {slot ? <Sheet slot={slot} sets={(sets ?? []).map((s) => ({ id: s.id, name: s.name, count: (s.character_set_items as unknown as { count: number }[])[0]?.count ?? 0 }))} allChars={allChars ?? []} /> : (
        <Panel><p className="text-ink-soft">Choose a location, date and session, then open the sheet.</p></Panel>
      )}
    </>
  );
}

async function Sheet({ slot, sets, allChars }: { slot: NonNullable<ReturnType<typeof slotFromParams>>; sets: { id: string; name: string; count: number }[]; allChars: { id: string; name: string }[] }) {
  const s = await loadSessionSheet(slot);
  if (!s.location || !s.template) return <Panel><p>That session doesn&apos;t exist.</p></Panel>;
  const qs = new URLSearchParams(slot).toString();
  const confirmed = s.bookings.filter((b) => ["confirmed", "rescheduled"].includes(b.status));
  const confirmedGuests = confirmed.reduce((n, b) => n + b.guests, 0);
  const registered = confirmed.reduce((n, b) => n + b.registered_count, 0);
  const dealtIds = new Set(s.dealt.map((d) => d.character.id));
  const spare = allChars.filter((c) => !dealtIds.has(c.id));

  const allergyRows = confirmed.flatMap((b) => [
    ...(b.extra && (b.extra.group_allergies.length || b.extra.allergy_notes) ? [{ who: `${b.organiser_name}'s group (whole booking)`, ref: b.reference, what: [...b.extra.group_allergies.map((a: string) => labelFor(ALLERGIES, a)), ...b.extra.group_dietary.map((d: string) => labelFor(DIETARY, d))].join(", "), notes: b.extra.allergy_notes }] : []),
    ...b.guestsList.filter((g) => g.allergies.length || g.dietary.length || g.allergy_notes).map((g) => ({ who: g.full_name, ref: b.reference, what: [...g.allergies.map((a: string) => labelFor(ALLERGIES, a)), ...g.dietary.map((d: string) => labelFor(DIETARY, d))].join(", "), notes: g.allergy_notes })),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-extrabold text-turquoise-ink">{s.location.name} · {dateLong(slot.date)} · {s.template.label}</h2>
        <div className="flex flex-wrap gap-2">
          <a href={`/admin/print/attendance?${qs}`} target="_blank" className={buttonClass("ghost", "sm", "normal-case tracking-normal ring-2 ring-turquoise")}>Print attendance</a>
          <a href={`/admin/print/characters?${qs}`} target="_blank" className={buttonClass("ghost", "sm", "normal-case tracking-normal ring-2 ring-turquoise")}>Print character cards</a>
          <a href={`/admin/print/numbers?${qs}`} target="_blank" className={buttonClass("ghost", "sm", "normal-case tracking-normal ring-2 ring-turquoise")}>Print number cards</a>
          <a href={`/admin/export/guests?location=${slot.location}&date=${slot.date}&session=${slot.session}&status=confirmed`} className={buttonClass("ghost", "sm", "normal-case tracking-normal ring-2 ring-turquoise")}>Guest CSV</a>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <Mini label="Confirmed guests" value={`${confirmedGuests}`} />
        <Mini label="Registered" value={`${registered} of ${confirmedGuests}`} />
        <Mini label="Places used / capacity" value={`${s.used} / ${s.capacity ?? "not set"}`} />
        <Mini label="Under 18s" value={s.template.open_to_under_18 ? `${confirmed.reduce((n, b) => n + (b.under_18_count ?? 0), 0)}` : "18+ session"} />
      </div>

      <Panel title={<span className="flex items-center gap-2">Kitchen &amp; host allergy list {allergyRows.length > 0 && <AllergyBadge />}</span>}>
        {allergyRows.length === 0 ? <p className="text-ink-soft">No allergies or dietary needs reported so far{registered < confirmedGuests ? " (not everyone has registered yet)" : ""}.</p> : (
          <ul className="divide-y divide-stone-100">
            {allergyRows.map((r, i) => (
              <li key={i} className="py-2"><strong>{r.who}</strong> <span className="text-xs text-ink-soft">{r.ref}</span>: <span className="font-semibold text-red-bright">{r.what || "see notes"}</span>{r.notes && <span className="block text-sm">{r.notes}</span>}</li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Bookings in this session">
        <Table head={["Booking", "Guests", "Ages", "Add-ons", "Status"]} empty="No bookings in this session.">
          {s.bookings.map((b) => (
            <tr key={b.id}>
              <Td><Link href={`/admin/bookings/${b.id}`} className="font-mono font-bold text-turquoise-deep hover:underline">{b.reference}</Link><span className="block">{b.organiser_name}</span>{b.extra?.internal_notes && <span className="block text-xs text-ink-soft">Note: {b.extra.internal_notes}</span>}</Td>
              <Td>{b.guests} <span className="block text-xs text-ink-soft">{b.registered_count} registered</span></Td>
              <Td>{b.has_under_18 ? `${b.under_18_count} under 18 (${b.under_18_ages ?? "?"})` : "Adults"}
                {b.guestsList.length > 0 && <span className="block text-xs text-ink-soft">{Object.entries(b.guestsList.reduce<Record<string, number>>((m, g) => ({ ...m, [g.age_range]: (m[g.age_range] ?? 0) + 1 }), {})).map(([k, v]) => `${v}× ${labelFor(AGE_RANGES, k)}`).join(", ")}</span>}</Td>
              <Td>{b.addons.length ? b.addons.map((a) => `${a.name}${a.quantity > 1 ? ` ×${a.quantity}` : ""}`).join(", ") : "—"}</Td>
              <Td><div className="flex flex-wrap gap-1"><StatusBadge status={b.status} />{b.has_allergy && <AllergyBadge />}</div></Td>
            </tr>
          ))}
        </Table>
        {s.bookings.some((b) => !["confirmed", "rescheduled"].includes(b.status)) && <p className="mt-2 text-xs text-ink-soft">Unpaid holds and unverified payments are listed but aren&apos;t confirmed yet.</p>}
      </Panel>

      <Panel title="Art I Do Universe: character cards">
        <p className="mb-4 text-sm text-ink-soft">Deal one card per guest. Guests never see characters online; hand out the printed cards at the icebreaker.</p>
        <ActionForm action={dealCharacters} confirm={s.dealt.length ? "Re-deal? This replaces the cards already dealt for this session." : undefined} className="flex flex-wrap items-end gap-3">
          {Object.entries(slot).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <div><Label htmlFor="deal-set">Set</Label>
            <div className="w-56"><Select id="deal-set" name="set" className={adminInput} options={sets.map((x) => ({ value: x.id, label: `${x.name} (${x.count})` }))} /></div></div>
          <div><Label htmlFor="deal-count">Cards</Label>
            <NumberInput id="deal-count" name="count" min={1} max={200} defaultValue={Math.max(confirmedGuests, 1)} className={`${adminInput} w-32`} /></div>
          <SubmitButton>{s.dealt.length ? "Re-deal" : "Deal cards"}</SubmitButton>
        </ActionForm>
        {s.dealt.length > 0 && (
          <>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {s.dealt.map((d) => (
                <li key={d.id} className="rounded-xl bg-cream p-3 ring-1 ring-cream-deep">
                  <p className="flex items-center gap-2 font-bold"><Badge tone="blue">#{d.number}</Badge> {d.character.name}</p>
                  <p className="text-xs text-ink-soft">{d.character.profession}</p>
                  <ActionForm action={swapCharacter} className="mt-2 flex gap-2">
                    <input type="hidden" name="id" value={d.id} />
                    <div className="min-w-0 flex-1"><Select name="character" aria-label={`Swap card ${d.number}`} placeholder="Swap for…" required className={`${adminInput} py-1 text-xs`}
                      options={spare.map((c) => ({ value: c.id, label: c.name }))} /></div>
                    <SubmitButton variant="ghost" className="h-8 px-3 text-xs">Swap</SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
            <ActionForm action={clearCharacters} confirm="Clear all dealt cards for this session?" className="mt-4">
              {Object.entries(slot).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <SubmitButton variant="danger">Clear cards</SubmitButton>
            </ActionForm>
          </>
        )}
      </Panel>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200"><p className="text-xs font-bold uppercase text-ink-soft">{label}</p><p className="mt-1 font-display text-2xl font-extrabold text-turquoise-ink">{value}</p></div>;
}
