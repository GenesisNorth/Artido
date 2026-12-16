import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { EditRow, OwnerNote, PageHeader, Panel } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, Check, TextField } from "@/components/admin/fields";
import { Badge } from "@/components/ui/badge";
import { savePackage } from "../catalogue/actions";

export const metadata = { title: "Booking types" };

type Pkg = { id: string; code: string; name: string; tagline: string | null; min_guests: number; max_guests: number; adjustment_percent: number; inclusions: string[]; active: boolean; sort_order: number };

export default async function PackagesPage() {
  const me = await requireStaff();
  const owner = me.role === "owner";
  const sb = await serverClient();
  const { data: rows } = await sb.from("packages").select("*").order("sort_order");
  return (
    <>
      <PageHeader title="Booking types" subtitle="Duo and Crew. The adjustment changes the per-guest price (e.g. −10% for Crew)." />
      <OwnerNote owner={owner} what="booking types" />
      <div className="space-y-3">
        {(rows ?? []).map((p: Pkg) => (
          <EditRow key={p.id} summary={<><span className="font-bold">{p.name} <span className="font-normal text-ink-soft">· {p.min_guests === p.max_guests ? `exactly ${p.min_guests}` : `${p.min_guests}–${p.max_guests}`} guests{p.adjustment_percent ? ` · ${p.adjustment_percent > 0 ? "+" : ""}${p.adjustment_percent}%` : ""}</span></span>{!p.active && <Badge tone="grey">Hidden</Badge>}</>}>
            <PackageForm p={p} owner={owner} />
          </EditRow>
        ))}
        {owner && <Panel title="Add a booking type"><PackageForm owner /></Panel>}
      </div>
    </>
  );
}

function PackageForm({ p, owner }: { p?: Pkg; owner: boolean }) {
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
