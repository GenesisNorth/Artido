import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { EditRow, OwnerNote, PageHeader, Panel } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, Check, SelectField, TextField } from "@/components/admin/fields";
import { Badge } from "@/components/ui/badge";
import { naira } from "@/lib/format";
import { saveAddon } from "../catalogue/actions";

export const metadata = { title: "Add-ons" };

type Addon = { id: string; name: string; description: string | null; price: number | null; charged_per: string; active: boolean; sort_order: number };

export default async function AddonsPage() {
  const me = await requireStaff();
  const owner = me.role === "owner";
  const sb = await serverClient();
  const { data: rows } = await sb.from("addons").select("*").order("sort_order");
  return (
    <>
      <PageHeader title="Add-ons" subtitle="Extras guests can add while booking. An add-on needs a price before it can be offered." />
      <OwnerNote owner={owner} what="add-ons" />
      <div className="space-y-3">
        {(rows ?? []).map((a: Addon) => (
          <EditRow key={a.id} summary={<><span className="font-bold">{a.name} <span className="font-normal text-ink-soft">· {a.price == null ? "not priced" : `${naira(a.price)} per ${a.charged_per}`}</span></span><Badge tone={a.active ? "green" : "grey"}>{a.active ? "Offered" : "Not offered"}</Badge></>}>
            <AddonForm a={a} owner={owner} />
          </EditRow>
        ))}
        {owner && <Panel title="Add an add-on"><AddonForm owner /></Panel>}
      </div>
    </>
  );
}

function AddonForm({ a, owner }: { a?: Addon; owner: boolean }) {
  return (
    <ActionForm action={saveAddon}>
      <fieldset disabled={!owner} className="grid gap-4 sm:grid-cols-3">
        {a && <input type="hidden" name="id" value={a.id} />}
        <TextField name="name" label="Name" required defaultValue={a?.name} />
        <TextField name="price" label="Price (₦)" inputMode="numeric" defaultValue={a?.price ?? ""} />
        <SelectField name="charged_per" label="Charged per" options={[{ value: "booking", label: "Booking" }, { value: "guest", label: "Guest" }]} defaultValue={a?.charged_per ?? "booking"} />
        <AreaField name="description" label="Description" defaultValue={a?.description ?? ""} className="sm:col-span-2" />
        <div className="space-y-3">
          <TextField name="sort_order" label="Order" type="number" defaultValue={a?.sort_order ?? 0} />
          <Check name="active" label="Offered to guests" defaultChecked={a?.active ?? false} />
        </div>
        {owner && <div className="sm:col-span-3"><SubmitButton>{a ? "Save" : "Add"}</SubmitButton></div>}
      </fieldset>
    </ActionForm>
  );
}
