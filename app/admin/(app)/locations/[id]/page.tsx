import { notFound } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel, Table, Td, adminInput, Label } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import Link from "next/link";
import { AreaField, Check, PhotosField, STATUS_OPTIONS, SelectField, TextField } from "@/components/admin/fields";
import { cn } from "@/lib/cn";
import { addDays, dateShort, lagosToday } from "@/lib/format";
import { addClosure, addOpenDate, removeClosure, removeOpenDate, saveLocation, saveSessionCapacity, saveWeeklySchedule } from "../../catalogue/actions";
import { DatePicker, Select } from "@/components/ui/pickers";

export const metadata = { title: "Location" };

export default async function LocationEdit({ params }: PageProps<"/admin/locations/[id]">) {
  await requireStaff();
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await serverClient();
  const today = lagosToday();
  const [{ data: l }, { data: exps }, { data: templates }, { data: caps }, { data: closures }, { data: weekly }, { data: openDates }, { data: clashes }] = await Promise.all([
    isNew ? Promise.resolve({ data: null }) : sb.from("locations").select("*, location_experiences(experience_id, price_per_person, capacity)").eq("id", id).maybeSingle(),
    sb.from("experiences").select("id, name, price_per_person").order("sort_order"),
    sb.from("session_templates").select("id, label, active").order("start_time"),
    isNew ? Promise.resolve({ data: [] }) : sb.from("session_capacity").select("session_template_id, capacity").eq("location_id", id),
    isNew ? Promise.resolve({ data: [] }) : sb.from("blocked_slots").select("id, blocked_date, session_template_id, reason, enquiry_id").eq("location_id", id).gte("blocked_date", today).order("blocked_date"),
    isNew ? Promise.resolve({ data: [] }) : sb.from("location_weekly_closures").select("weekday, session_template_id").eq("location_id", id),
    isNew ? Promise.resolve({ data: [] }) : sb.from("location_open_dates").select("id, open_date, reason").eq("location_id", id).gte("open_date", today).order("open_date"),
    isNew ? Promise.resolve({ data: [] }) : sb.rpc("bookings_on_closed_slots", { p_location: id }),
  ]);
  if (!isNew && !l) notFound();
  const offeredRows = (l?.location_experiences ?? []) as { experience_id: string; price_per_person: number | null; capacity: number | null }[];
  const offered = new Map(offeredRows.map((x) => [x.experience_id, x]));
  const hours = Object.entries((l?.hours ?? {}) as Record<string, string>).map(([d, h]) => `${d}: ${h}`).join("\n");

  return (
    <>
      <PageHeader back={{ href: "/admin/locations", label: "Locations" }} title={isNew ? "New location" : l!.name} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Details" className="xl:col-span-2">
          <ActionForm action={saveLocation} className="grid gap-4 sm:grid-cols-2">
            {l && <input type="hidden" name="id" value={l.id} />}
            <TextField name="name" label="Name" required defaultValue={l?.name} />
            <TextField name="slug" label="Web address" defaultValue={l?.slug} hint="Used in /locations/… Leave blank to generate." pattern="[a-z0-9]+(-[a-z0-9]+)*" />
            <TextField name="tagline" label="Tagline" defaultValue={l?.tagline ?? ""} className="sm:col-span-2" />
            <TextField name="address" label="Address" defaultValue={l?.address ?? ""} hint="Blank shows “To be announced”." />
            <TextField name="area" label="Area" defaultValue={l?.area ?? ""} placeholder="e.g. Lekki Phase 1" />
            <TextField name="map_url" label="Google Maps link" type="url" defaultValue={l?.map_url ?? ""} />
            <TextField name="phone" label="Venue phone" defaultValue={l?.phone ?? ""} hint="Only if the venue wants it public." />
            <TextField name="whatsapp" label="Venue WhatsApp (digits, 234…)" defaultValue={l?.whatsapp ?? ""} />
            <TextField name="default_capacity" label="Guests per session" inputMode="numeric" defaultValue={l?.default_capacity ?? ""} hint="Shared places. Blank = to be confirmed (not bookable, except experiences with their own room)." />
            <SelectField name="status" label="Status" options={STATUS_OPTIONS} defaultValue={l?.status ?? "inactive"} />
            <TextField name="sort_order" label="Order" type="number" defaultValue={l?.sort_order ?? 0} />
            <div className="self-end pb-2">
              <Check name="adults_only" label="18+ only (no under-18s at any session)" defaultChecked={l?.adults_only ?? false} />
            </div>
            <AreaField name="food_info" label="Food and drinks" defaultValue={l?.food_info ?? ""} />
            <AreaField name="parking_info" label="Parking and arrival" defaultValue={l?.parking_info ?? ""} />
            <AreaField name="hours" label="Opening hours (one per line, “Day: hours”)" defaultValue={hours} className="sm:col-span-2" />
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-ink-soft">Experiences offered here</legend>
              <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200">
                {(exps ?? []).map((e) => {
                  const o = offered.get(e.id);
                  return (
                    <div key={e.id} className="grid items-end gap-3 p-3 sm:grid-cols-[1fr_10rem_10rem]">
                      <label className="flex items-center gap-2 self-center text-sm font-semibold"><input type="checkbox" name="experiences" value={e.id} defaultChecked={!!o} /> {e.name}</label>
                      <div>
                        <Label htmlFor={`price-${e.id}`}>Price here (₦)</Label>
                        <input id={`price-${e.id}`} name={`price_${e.id}`} inputMode="numeric" defaultValue={o?.price_per_person ?? ""} placeholder={e.price_per_person ? String(e.price_per_person) : "Not set"} className={adminInput} />
                      </div>
                      <div>
                        <Label htmlFor={`room-${e.id}`}>Own room (guests)</Label>
                        <input id={`room-${e.id}`} name={`room_${e.id}`} inputMode="numeric" defaultValue={o?.capacity ?? ""} placeholder="Shared" className={adminInput} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-ink-soft">Price here: blank uses the experience&apos;s price; only the owner can change it. Own room: set it when the experience has its own room and places (e.g. the Splatter Room); blank shares the guests per session above.</p>
            </fieldset>
            <PhotosField photos={l?.photos} className="sm:col-span-2" />
            <div className="sm:col-span-2"><SubmitButton>{isNew ? "Create location" : "Save location"}</SubmitButton></div>
          </ActionForm>
        </Panel>

        {l && (
          <div className="space-y-6">
            <Panel title="Capacity by session">
              <ActionForm action={saveSessionCapacity} className="space-y-3">
                <input type="hidden" name="location" value={l.id} />
                {(templates ?? []).filter((t) => t.active).map((t) => {
                  const cap = caps?.find((c) => c.session_template_id === t.id)?.capacity;
                  return (
                    <div key={t.id} className="flex items-center justify-between gap-3">
                      <label htmlFor={`cap-${t.id}`} className="text-sm">{t.label}</label>
                      <input id={`cap-${t.id}`} name={`cap_${t.id}`} inputMode="numeric" defaultValue={cap ?? ""} placeholder={l.default_capacity ? String(l.default_capacity) : "TBC"} className={`${adminInput} w-24`} />
                    </div>
                  );
                })}
                <p className="text-xs text-ink-soft">Blank uses the location default. 0 closes that session every day.</p>
                <SubmitButton variant="ghost">Save capacities</SubmitButton>
              </ActionForm>
            </Panel>
          </div>
        )}
      </div>
      {l && (
        <OpeningDays
          locationId={l.id}
          today={today}
          templates={(templates ?? []).filter((t) => t.active)}
          allTemplates={templates ?? []}
          weekly={weekly ?? []}
          closures={closures ?? []}
          openDates={openDates ?? []}
          clashes={clashes ?? []}
        />
      )}
    </>
  );
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Tmpl = { id: string; label: string; active: boolean };
type Closure = { id: string; blocked_date: string; session_template_id: string | null; reason: string | null; enquiry_id: string | null };

/** Folds consecutive days with the same session and reason into one line. */
function groupClosures(rows: Closure[]) {
  const sorted = [...rows].sort((a, b) =>
    `${a.session_template_id}|${a.reason}|${a.enquiry_id}|${a.blocked_date}`.localeCompare(`${b.session_template_id}|${b.reason}|${b.enquiry_id}|${b.blocked_date}`));
  const groups: { ids: string[]; from: string; to: string; session: string | null; reason: string | null; enquiry: string | null }[] = [];
  for (const c of sorted) {
    const g = groups.at(-1);
    if (g && g.session === c.session_template_id && g.reason === c.reason && g.enquiry === c.enquiry_id && addDays(g.to, 1) === c.blocked_date) {
      g.ids.push(c.id);
      g.to = c.blocked_date;
    } else {
      groups.push({ ids: [c.id], from: c.blocked_date, to: c.blocked_date, session: c.session_template_id, reason: c.reason, enquiry: c.enquiry_id });
    }
  }
  return groups.sort((a, b) => a.from.localeCompare(b.from));
}

function OpeningDays({ locationId, today, templates, allTemplates, weekly, closures, openDates, clashes }: {
  locationId: string;
  today: string;
  templates: Tmpl[];
  allTemplates: Tmpl[];
  weekly: { weekday: number; session_template_id: string }[];
  closures: Closure[];
  openDates: { id: string; open_date: string; reason: string | null }[];
  clashes: { id: string; reference: string; session_date: string; session_label: string; organiser_name: string }[];
}) {
  const closed = new Set(weekly.map((w) => `${w.weekday}_${w.session_template_id}`));
  const label = (id: string | null) => allTemplates.find((t) => t.id === id)?.label ?? "Whole day";
  return (
    <section className="mt-8 space-y-6">
      <div>
        <h2 className="font-display text-2xl font-extrabold uppercase text-turquoise-ink">Opening days</h2>
        <p className="text-ink-soft">Customers can only pick days and sessions that are open. Closed ones don&apos;t appear on the booking calendar.</p>
      </div>

      {clashes.length > 0 && (
        <div role="alert" className="rounded-2xl bg-amber-100 p-5 text-amber-950 ring-1 ring-amber-300">
          <p className="font-bold">{clashes.length === 1 ? "1 booking is" : `${clashes.length} bookings are`} on a day or session that is now closed.</p>
          <p className="text-sm">They are still booked. Reschedule them, or reopen that time.</p>
          <ul className="mt-3 space-y-1 text-sm">
            {clashes.map((c) => (
              <li key={c.id}><Link href={`/admin/bookings/${c.id}`} className="font-mono font-bold underline">{c.reference}</Link> · {dateShort(c.session_date)} · {c.session_label} · {c.organiser_name}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Every week" className="xl:col-span-2">
          {templates.length === 0 ? <p className="text-ink-soft">Add session times in Settings first.</p> : (
            <ActionForm action={saveWeeklySchedule} className="space-y-4">
              <input type="hidden" name="location" value={locationId} />
              {templates.map((t) => <input key={t.id} type="hidden" name="sessions" value={t.id} />)}
              <ul className="divide-y divide-stone-100">
                {WEEKDAYS.map((day, i) => {
                  const wd = i + 1;
                  const openCount = templates.filter((t) => !closed.has(`${wd}_${t.id}`)).length;
                  return (
                    <li key={day} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                      <div className="w-32">
                        <p className="font-semibold">{day}</p>
                        <p className={cn("text-xs font-semibold", openCount === 0 ? "text-red-bright" : "text-ink-soft")}>
                          {openCount === 0 ? "Closed" : openCount === templates.length ? "Open all sessions" : `${openCount} of ${templates.length} sessions`}
                        </p>
                      </div>
                      <div className="flex flex-1 flex-wrap gap-2">
                        {templates.map((t) => (
                          <label key={t.id} className="cursor-pointer">
                            <input type="checkbox" name={`open_${wd}_${t.id}`} defaultChecked={!closed.has(`${wd}_${t.id}`)} className="peer sr-only" />
                            <span className="inline-flex select-none items-center rounded-full border border-stone-300 bg-white px-3 py-1.5 text-sm text-ink-soft line-through decoration-stone-400 transition-colors hover:border-turquoise peer-checked:border-turquoise peer-checked:bg-turquoise peer-checked:font-semibold peer-checked:text-white peer-checked:no-underline peer-focus-visible:ring-4 peer-focus-visible:ring-turquoise/25">
                              {t.label}
                            </span>
                          </label>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-ink-soft">Turquoise = open. Untick every session on a day to close that day. A published What&apos;s On event, or an extra open day, still opens its date.</p>
              <SubmitButton>Save weekly opening</SubmitButton>
            </ActionForm>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel title="Closed dates">
            <ActionForm action={addClosure} className="space-y-3">
              <input type="hidden" name="location" value={locationId} />
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="cl-date">From</Label><DatePicker id="cl-date" name="date" min={today} required className={adminInput} /></div>
                <div><Label htmlFor="cl-until">Until (optional)</Label><DatePicker id="cl-until" name="until" min={today} placeholder="Same day" className={adminInput} /></div>
              </div>
              <div><Label htmlFor="cl-ses">Session</Label>
                <Select id="cl-ses" name="session" defaultValue="" className={adminInput} options={[{ value: "", label: "Whole day" }, ...templates.map((t) => ({ value: t.id, label: t.label }))]} /></div>
              <div><Label htmlFor="cl-r">Reason (staff only)</Label><input id="cl-r" name="reason" className={adminInput} placeholder="e.g. Christmas break, venue private hire" /></div>
              <Check name="all_locations" label="Close every location (public holidays)" />
              <SubmitButton variant="ghost">Close</SubmitButton>
            </ActionForm>
            <div className="mt-4">
              <Table compact head={["Closed", ""]} empty="No upcoming closures.">
                {groupClosures(closures).map((g) => (
                  <tr key={g.ids[0]}>
                    <Td>
                      {dateShort(g.from)}{g.to !== g.from && <> – {dateShort(g.to)}</>} · {label(g.session)}
                      {g.reason && <span className="block text-xs text-ink-soft">{g.reason}</span>}
                    </Td>
                    <Td className="text-right">{g.enquiry ? <span className="text-xs text-ink-soft">Private event</span> : (
                      <ActionForm action={removeClosure}><input type="hidden" name="id" value={g.ids.join(",")} /><SubmitButton variant="ghost" className="h-8 px-3 text-xs">Reopen</SubmitButton></ActionForm>
                    )}</Td>
                  </tr>
                ))}
              </Table>
            </div>
          </Panel>

          <Panel title="Extra open days">
            <p className="mb-3 text-sm text-ink-soft">Open on a date that is normally closed, e.g. a public holiday Monday. All sessions run that day.</p>
            <ActionForm action={addOpenDate} className="space-y-3">
              <input type="hidden" name="location" value={locationId} />
              <div><Label htmlFor="op-date">Date</Label><DatePicker id="op-date" name="date" min={today} required className={adminInput} /></div>
              <div><Label htmlFor="op-r">Note (staff only)</Label><input id="op-r" name="reason" className={adminInput} placeholder="e.g. Boxing Day opening" /></div>
              <SubmitButton variant="ghost">Add open day</SubmitButton>
            </ActionForm>
            <div className="mt-4">
              <Table compact head={["Open", ""]} empty="No extra open days.">
                {openDates.map((o) => (
                  <tr key={o.id}>
                    <Td>{dateShort(o.open_date)}{o.reason && <span className="block text-xs text-ink-soft">{o.reason}</span>}</Td>
                    <Td className="text-right"><ActionForm action={removeOpenDate}><input type="hidden" name="id" value={o.id} /><SubmitButton variant="ghost" className="h-8 px-3 text-xs">Remove</SubmitButton></ActionForm></Td>
                  </tr>
                ))}
              </Table>
            </div>
          </Panel>
        </div>
      </div>
    </section>
  );
}
