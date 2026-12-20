import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { EditRow, OwnerNote, PageHeader, Panel } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, Check, TextField } from "@/components/admin/fields";
import { Badge } from "@/components/ui/badge";
import { savePackage } from "../catalogue/actions";

export const metadata = { title: "Booking types" };

type Pkg = { id: string; code: string; name: string; tagline: string | null; min_guests: number; max_guests: number; adjustment_percent: number; inclusions: string[]; active: boolean; sort_order: number; experience_ids: string[] };
type Exp = { id: string; name: string };

export default async function PackagesPage() {
  const me = await requireStaff();
  const owner = me.role === "owner";
  const sb = await serverClient();
  const [{ data: rows }, { data: exps }] = await Promise.all([
    sb.from("packages").select("*").order("sort_order"),
    sb.from("experiences").select("id, name").neq("status", "inactive").order("sort_order"),
  ]);
  const experiences = (exps ?? []) as Exp[];
  const forWhat = (p: Pkg) => p.experience_ids.length === 0 ? "" : ` · ${experiences.filter((e) => p.experience_ids.includes(e.id)).map((e) => e.name).join(", ")} only`;
  return (
    <>
      <PageHeader title="Booking types" subtitle="Duo, Squad and Crew. Tick the experiences a type is for (none ticked = all). The adjustment changes the per-guest price; 0 = no discount." />
      <OwnerNote owner={owner} what="booking types" />
      <div className="space-y-3">
        {(rows ?? []).map((p: Pkg) => (
          <EditRow key={p.id} summary={<><span className="font-bold">{p.name} <span className="font-normal text-ink-soft">· {p.min_guests === p.max_guests ? `exactly ${p.min_guests}` : `${p.min_guests}–${p.max_guests}`} guests{forWhat(p)}{p.adjustment_percent ? ` · ${p.adjustment_percent > 0 ? "+" : ""}${p.adjustment_percent}%` : ""}</span></span>{!p.active && <Badge tone="grey">Hidden</Badge>}</>}>
            <PackageForm p={p} owner={owner} experiences={experiences} />
          </EditRow>
        ))}
        {owner && <Panel title="Add a booking type"><PackageForm owner={owner} experiences={experiences} /></Panel>}
      </div>
    </>
  );
}

function PackageForm({ p, owner, experiences }: { p?: Pkg; owner: boolean; experiences: Exp[] }) {
  return (
    <ActionForm action={savePackage}>
      <fieldset disabled={!owner} className="grid gap-4 sm:grid-cols-3">
        {p && <input type="hidden" name="id" value={p.id} />}
        <TextField name="name" label="Name" required defaultValue={p?.name} />
        <TextField name="code" label="Code" defaultValue={p?.code} pattern="[a-z0-9_]+" hint="Lowercase, e.g. crew" />
        <TextField name="tagline" label="Tagline" defaultValue={p?.tagline ?? ""} />
        <TextField name="min_guests" label="Min guests" type="number" min={1} required defaultValue={p?.min_guests ?? 2} />
        <TextField name="max_guests" label="Max guests" type="number" min={1} required defaultValue={p?.max_guests ?? 2} />
        <TextField name="adjustment_percent" label="Price adjustment %" type="number" min={-90} max={100} defaultValue={p?.adjustment_percent ?? 0} />
        <fieldset className="sm:col-span-3">
          <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-ink-soft">For these experiences (none ticked = all)</legend>
          <div className="flex flex-wrap gap-4">
            {experiences.map((e) => (
              <label key={e.id} className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" name="experience_ids" value={e.id} defaultChecked={p?.experience_ids?.includes(e.id) ?? false} /> {e.name}
              </label>
            ))}
          </div>
        </fieldset>
        <AreaField name="inclusions" label="Perks (one per line)" defaultValue={(p?.inclusions ?? []).join("\n")} className="sm:col-span-2" />
        <div className="space-y-3">
          <TextField name="sort_order" label="Order" type="number" defaultValue={p?.sort_order ?? 0} />
          <Check name="active" label="Offered" defaultChecked={p?.active ?? true} />
        </div>
        {owner && <div className="sm:col-span-3"><SubmitButton>{p ? "Save" : "Add booking type"}</SubmitButton></div>}
      </fieldset>
    </ActionForm>
  );
}
