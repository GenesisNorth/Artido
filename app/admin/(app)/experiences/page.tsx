import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { EditRow, OwnerNote, PageHeader, Panel } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, PhotosField, SelectField, STATUS_OPTIONS, TextField } from "@/components/admin/fields";
import { Badge } from "@/components/ui/badge";
import { naira } from "@/lib/format";
import { saveExperience } from "../catalogue/actions";

export const metadata = { title: "Experiences" };

type Exp = { id: string; name: string; slug: string; short_desc: string | null; description: string | null; price_per_person: number | null; duration_min: number; inclusions: string[]; photos: string[]; status: string; sort_order: number };

export default async function ExperiencesPage() {
  const me = await requireStaff();
  const owner = me.role === "owner";
  const sb = await serverClient();
  const { data: rows } = await sb.from("experiences").select("*").order("sort_order");
  return (
    <>
      <PageHeader title="Experiences" subtitle="What guests can book. The price per person here is the base for every booking type." />
      <OwnerNote owner={owner} what="experiences and prices" />
      <div className="space-y-3">
        {(rows ?? []).map((e: Exp) => (
          <EditRow key={e.id} summary={<><span className="font-bold">{e.name}</span><span className="flex gap-2"><Badge tone={e.status === "active" ? "green" : e.status === "coming_soon" ? "amber" : "grey"}>{e.status.replace("_", " ")}</Badge><Badge tone="white" className="ring-1 ring-stone-200">{naira(e.price_per_person)}</Badge></span></>}>
            <ExperienceForm e={e} owner={owner} />
          </EditRow>
        ))}
        {owner && <Panel title="Add an experience"><ExperienceForm owner /></Panel>}
      </div>
    </>
  );
}

function ExperienceForm({ e, owner }: { e?: Exp; owner: boolean }) {
  return (
    <ActionForm action={saveExperience}>
      <fieldset disabled={!owner} className="grid gap-4 sm:grid-cols-2">
        {e && <input type="hidden" name="id" value={e.id} />}
        <TextField name="name" label="Name" required defaultValue={e?.name} />
        <TextField name="slug" label="Web address" defaultValue={e?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        <TextField name="price_per_person" label="Price per person (₦)" inputMode="numeric" defaultValue={e?.price_per_person ?? ""} hint="Blank = “Price coming soon” (not bookable). A venue can set its own price on its Location page." />
        <TextField name="duration_min" label="Duration (minutes)" type="number" defaultValue={e?.duration_min ?? 120} />
        <SelectField name="status" label="Status" options={STATUS_OPTIONS} defaultValue={e?.status ?? "inactive"} />
        <TextField name="sort_order" label="Order" type="number" defaultValue={e?.sort_order ?? 0} />
        <AreaField name="short_desc" label="Short description (cards)" defaultValue={e?.short_desc ?? ""} rows={2} className="sm:col-span-2" />
        <AreaField name="description" label="Full description" defaultValue={e?.description ?? ""} rows={5} className="sm:col-span-2" />
        <AreaField name="inclusions" label="What's included (one per line)" defaultValue={(e?.inclusions ?? []).join("\n")} rows={4} className="sm:col-span-2" />
        <PhotosField photos={e?.photos} className="sm:col-span-2" />
        {owner && <div className="sm:col-span-2"><SubmitButton>{e ? "Save" : "Add experience"}</SubmitButton></div>}
      </fieldset>
    </ActionForm>
  );
}
