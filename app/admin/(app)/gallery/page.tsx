import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel, adminInput, Label } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, Check, SelectField, TextField } from "@/components/admin/fields";
import { addGalleryItems, deleteGalleryItem, saveGalleryItem } from "../catalogue/actions";

export const metadata = { title: "Gallery" };

const CATEGORIES = [
  { value: "figurine", label: "Figurine painting" }, { value: "events", label: "Events" }, { value: "private", label: "Private events" },
  { value: "groups", label: "Groups" }, { value: "celebrations", label: "Celebrations" }, { value: "splatter", label: "Splatter Room" },
];

export default async function GalleryAdmin() {
  await requireStaff();
  const sb = await serverClient();
  const [{ data: items }, { data: locs }] = await Promise.all([
    sb.from("gallery_items").select("*").order("sort_order").order("created_at", { ascending: false }),
    sb.from("locations").select("id, name").order("sort_order"),
  ]);
  const locOpts = [{ value: "", label: "No location" }, ...(locs ?? []).map((l) => ({ value: l.id, label: l.name }))];
  return (
    <>
      <PageHeader title="Gallery" subtitle="Photos and short videos for the public gallery. Only post guests who agreed to be shown." />
      <Panel title="Add media" className="mb-6">
        <ActionForm action={addGalleryItems} className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Label htmlFor="g-up">Upload (JPG, PNG, WebP, MP4; max 5 MB each)</Label>
            <input id="g-up" type="file" name="upload" multiple accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm" className="block text-sm file:mr-3 file:rounded-full file:border-0 file:bg-turquoise-tint file:px-4 file:py-2 file:font-semibold" />
          </div>
          <AreaField name="urls" label="…or paste links (one per line)" rows={2} className="sm:col-span-3" />
          <SelectField name="category" label="Category" options={CATEGORIES} />
          <SelectField name="location_id" label="Location" options={locOpts} />
          <TextField name="caption" label="Caption" />
          <div className="sm:col-span-3"><SubmitButton>Add to gallery</SubmitButton></div>
        </ActionForm>
      </Panel>
      {(items ?? []).length === 0 ? <Panel><p className="text-ink-soft">The gallery is empty. The public page shows a friendly placeholder until you add media.</p></Panel> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(items ?? []).map((g) => (
            <li key={g.id} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
              {g.kind === "video"
                ? <video src={g.url} poster={g.poster_url ?? undefined} className="aspect-video w-full bg-black object-cover" controls muted />
                // eslint-disable-next-line @next/next/no-img-element
                : <img src={g.url} alt={g.caption ?? ""} className="aspect-video w-full object-cover" />}
              <div className="p-4">
                <ActionForm action={saveGalleryItem} className="space-y-2">
                  <input type="hidden" name="id" value={g.id} />
                  <input name="caption" defaultValue={g.caption ?? ""} aria-label="Caption" placeholder="Caption" className={adminInput} />
                  <div className="grid grid-cols-2 gap-2">
                    <SelectField name="category" label="Category" options={CATEGORIES} defaultValue={g.category} />
                    <SelectField name="location_id" label="Location" options={locOpts} defaultValue={g.location_id ?? ""} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Check name="published" label="Published" defaultChecked={g.published} />
                    <input name="sort_order" type="number" defaultValue={g.sort_order} aria-label="Order" className={`${adminInput} w-20`} />
                    <SubmitButton variant="ghost" className="h-9">Save</SubmitButton>
                  </div>
                </ActionForm>
                <ActionForm action={deleteGalleryItem} confirm="Remove this from the gallery?" className="mt-2">
                  <input type="hidden" name="id" value={g.id} />
                  <SubmitButton variant="danger" className="h-9">Remove</SubmitButton>
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
