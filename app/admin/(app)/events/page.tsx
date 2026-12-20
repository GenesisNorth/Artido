import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { EditRow, PageHeader, Panel } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, Check, PhotosField, SelectField, TextField } from "@/components/admin/fields";
import { Badge } from "@/components/ui/badge";
import { dateShort, lagosToday, naira } from "@/lib/format";
import { deleteEvent, saveEvent } from "../catalogue/actions";
import { SHOW_WHATS_ON } from "@/lib/features";

export const metadata = { title: "What's On" };

type Ev = { id: string; title: string; slug: string; description: string | null; photos: string[]; location_id: string; experience_id: string; event_date: string; session_template_id: string; price_per_person: number | null; capacity: number | null; published: boolean };
type Opt = { value: string; label: string };

export default async function EventsPage({ searchParams }: PageProps<"/admin/events">) {
  await requireStaff();
  const past = (await searchParams).past === "1";
  const sb = await serverClient();
  const today = lagosToday();
  let q = sb.from("events").select("*").order("event_date", { ascending: !past });
  q = past ? q.lt("event_date", today).limit(50) : q.gte("event_date", today);
  const [{ data: rows }, { data: locs }, { data: exps }, { data: tmpls }] = await Promise.all([
    q,
    sb.from("locations").select("id, name").neq("status", "inactive").order("sort_order"),
    sb.from("experiences").select("id, name").order("sort_order"),
    sb.from("session_templates").select("id, label").eq("active", true).order("start_time"),
  ]);
  const opts = {
    locs: (locs ?? []).map((l) => ({ value: l.id, label: l.name })),
    exps: (exps ?? []).map((e) => ({ value: e.id, label: e.name })),
    tmpls: (tmpls ?? []).map((t) => ({ value: t.id, label: t.label })),
  };
  return (
    <>
      <PageHeader title="What's On" subtitle={`Themed sessions on special dates. Price and capacity override the usual ones for that slot.${SHOW_WHATS_ON ? "" : " The What's On page is hidden on the website for now; published events still reserve their session."}`} actions={<a href={past ? "/admin/events" : "/admin/events?past=1"} className="text-sm font-semibold text-turquoise-deep hover:underline">{past ? "Upcoming events" : "Past events"}</a>} />
      <div className="space-y-3">
        {(rows ?? []).length === 0 && <Panel><p className="text-ink-soft">{past ? "No past events." : "No upcoming events."}</p></Panel>}
        {(rows ?? []).map((e: Ev) => (
          <EditRow key={e.id} summary={<><span><span className="font-bold">{e.title}</span> <span className="text-ink-soft">· {dateShort(e.event_date)} · {opts.locs.find((l) => l.value === e.location_id)?.label} · {opts.tmpls.find((t) => t.value === e.session_template_id)?.label}</span></span><span className="flex gap-2">{e.price_per_person && <Badge tone="white" className="ring-1 ring-stone-200">{naira(e.price_per_person)}</Badge>}<Badge tone={e.published ? "green" : "grey"}>{e.published ? "Published" : "Draft"}</Badge></span></>}>
            <EventForm e={e} {...opts} />
            <ActionForm action={deleteEvent} confirm={`Delete “${e.title}”? Bookings already made keep their details.`} className="mt-3">
              <input type="hidden" name="id" value={e.id} />
              <SubmitButton variant="danger">Delete event</SubmitButton>
            </ActionForm>
          </EditRow>
        ))}
        {!past && <Panel title="Create an event"><EventForm {...opts} today={today} /></Panel>}
      </div>
    </>
  );
}

function EventForm({ e, locs, exps, tmpls, today }: { e?: Ev; locs: Opt[]; exps: Opt[]; tmpls: Opt[]; today?: string }) {
  return (
    <ActionForm action={saveEvent} className="grid gap-4 sm:grid-cols-3">
      {e && <input type="hidden" name="id" value={e.id} />}
      <TextField name="title" label="Title" required defaultValue={e?.title} className="sm:col-span-2" />
      <TextField name="event_date" label="Date" type="date" required min={today} defaultValue={e?.event_date} />
      <SelectField name="location_id" label="Location" options={locs} defaultValue={e?.location_id} />
      <SelectField name="session_template_id" label="Session" options={tmpls} defaultValue={e?.session_template_id} />
      <SelectField name="experience_id" label="Experience" options={exps} defaultValue={e?.experience_id} />
      <TextField name="price_per_person" label="Price per person (₦)" inputMode="numeric" defaultValue={e?.price_per_person ?? ""} hint="Blank = usual price" />
      <TextField name="capacity" label="Capacity" inputMode="numeric" defaultValue={e?.capacity ?? ""} hint="Blank = usual capacity" />
      <TextField name="slug" label="Web address" defaultValue={e?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
      <AreaField name="description" label="Description" defaultValue={e?.description ?? ""} rows={3} className="sm:col-span-3" />
      <PhotosField photos={e?.photos} className="sm:col-span-2" />
      <Check name="published" label="Published on What's On" defaultChecked={e?.published ?? false} />
      <div className="sm:col-span-3"><SubmitButton>{e ? "Save event" : "Create event"}</SubmitButton></div>
    </ActionForm>
  );
}
