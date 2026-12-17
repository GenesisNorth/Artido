import { notFound } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel, Table, Td, adminInput, Label } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, PhotosField, SelectField, STATUS_OPTIONS, TextField } from "@/components/admin/fields";
import { dateShort, lagosToday } from "@/lib/format";
import { addClosure, removeClosure, saveLocation, saveSessionCapacity } from "../../catalogue/actions";
import { DatePicker, Select } from "@/components/ui/pickers";

export const metadata = { title: "Location" };

export default async function LocationEdit({ params }: PageProps<"/admin/locations/[id]">) {
  await requireStaff();
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await serverClient();
  const today = lagosToday();
  const [{ data: l }, { data: exps }, { data: templates }, { data: caps }, { data: closures }] = await Promise.all([
    isNew ? Promise.resolve({ data: null }) : sb.from("locations").select("*, location_experiences(experience_id)").eq("id", id).maybeSingle(),
    sb.from("experiences").select("id, name").order("sort_order"),
    sb.from("session_templates").select("id, label, active").order("start_time"),
    isNew ? Promise.resolve({ data: [] }) : sb.from("session_capacity").select("session_template_id, capacity").eq("location_id", id),
    isNew ? Promise.resolve({ data: [] }) : sb.from("blocked_slots").select("id, blocked_date, session_template_id, reason, enquiry_id").eq("location_id", id).gte("blocked_date", today).order("blocked_date"),
  ]);
  if (!isNew && !l) notFound();
  const offered = new Set(((l?.location_experiences ?? []) as { experience_id: string }[]).map((x) => x.experience_id));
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
            <TextField name="area" label="Area" defaultValue={l?.area ?? ""} placeholder="e.g. Victoria Island" />
            <TextField name="map_url" label="Google Maps link" type="url" defaultValue={l?.map_url ?? ""} />
            <TextField name="phone" label="Venue phone" defaultValue={l?.phone ?? ""} hint="Only if the venue wants it public." />
            <TextField name="whatsapp" label="Venue WhatsApp (digits, 234…)" defaultValue={l?.whatsapp ?? ""} />
            <TextField name="default_capacity" label="Guests per session" inputMode="numeric" defaultValue={l?.default_capacity ?? ""} hint="Blank = to be confirmed (not bookable)." />
            <SelectField name="status" label="Status" options={STATUS_OPTIONS} defaultValue={l?.status ?? "inactive"} />
            <TextField name="sort_order" label="Order" type="number" defaultValue={l?.sort_order ?? 0} />
            <AreaField name="food_info" label="Food and drinks" defaultValue={l?.food_info ?? ""} />
            <AreaField name="parking_info" label="Parking and arrival" defaultValue={l?.parking_info ?? ""} />
            <AreaField name="hours" label="Opening hours (one per line, “Day: hours”)" defaultValue={hours} className="sm:col-span-2" />
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-ink-soft">Experiences offered here</legend>
              <div className="flex flex-wrap gap-4">
                {(exps ?? []).map((e) => <label key={e.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="experiences" value={e.id} defaultChecked={offered.has(e.id)} /> {e.name}</label>)}
              </div>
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
            <Panel title="Closures">
              <ActionForm action={addClosure} className="space-y-3">
                <input type="hidden" name="location" value={l.id} />
                <div><Label htmlFor="cl-date">Date</Label><DatePicker id="cl-date" name="date" min={today} required className={adminInput} /></div>
                <div><Label htmlFor="cl-ses">Session</Label>
                  <Select id="cl-ses" name="session" defaultValue="" className={adminInput} options={[{ value: "", label: "Whole day" }, ...(templates ?? []).map((t) => ({ value: t.id, label: t.label }))]} /></div>
                <div><Label htmlFor="cl-r">Reason (staff only)</Label><input id="cl-r" name="reason" className={adminInput} placeholder="e.g. Venue private hire" /></div>
                <SubmitButton variant="ghost">Close slot</SubmitButton>
              </ActionForm>
              <div className="mt-4">
                <Table compact head={["Closed", ""]} empty="No upcoming closures.">
                  {(closures ?? []).map((c) => (
                    <tr key={c.id}>
                      <Td>{dateShort(c.blocked_date)} · {templates?.find((t) => t.id === c.session_template_id)?.label ?? "Whole day"}{c.reason && <span className="block text-xs text-ink-soft">{c.reason}</span>}</Td>
                      <Td className="text-right">{c.enquiry_id ? <span className="text-xs text-ink-soft">Private event</span> : (
                        <ActionForm action={removeClosure}><input type="hidden" name="id" value={c.id} /><SubmitButton variant="ghost" className="h-8 px-3 text-xs">Reopen</SubmitButton></ActionForm>
                      )}</Td>
                    </tr>
                  ))}
                </Table>
              </div>
            </Panel>
          </div>
        )}
      </div>
    </>
  );
}
