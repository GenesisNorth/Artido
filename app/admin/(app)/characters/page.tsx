import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel, adminInput, Label } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { Badge } from "@/components/ui/badge";
import { deleteSet, saveCharacter, saveSet } from "./actions";

export const metadata = { title: "Characters" };

type Character = { id: string; name: string; profession: string; personality: string; mission: string; active: boolean };

export default async function CharactersPage() {
  await requireStaff();
  const sb = await serverClient();
  const [{ data: chars }, { data: sets }] = await Promise.all([
    sb.from("characters").select("*").order("name"),
    sb.from("character_sets").select("id, name, description, character_set_items(character_id)").order("name"),
  ]);

  return (
    <>
      <PageHeader title="Art I Do Universe" subtitle="Characters for the 30-minute icebreaker. Guests only ever see the printed cards." />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          <Panel title="Add a character"><CharacterForm /></Panel>
          {(chars ?? []).map((c: Character) => (
            <details key={c.id} className="group rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4">
                <span><strong>{c.name}</strong> <span className="text-ink-soft">· {c.profession}</span></span>
                {!c.active && <Badge tone="grey">Inactive</Badge>}
              </summary>
              <div className="border-t border-stone-100 p-4"><CharacterForm c={c} /></div>
            </details>
          ))}
        </div>
        <div className="space-y-4">
          <Panel title="New set"><SetForm chars={chars ?? []} /></Panel>
          {(sets ?? []).map((s) => {
            const members = new Set((s.character_set_items as { character_id: string }[]).map((i) => i.character_id));
            return (
              <Panel key={s.id} title={`${s.name} (${members.size})`}>
                <SetForm chars={chars ?? []} set={{ id: s.id, name: s.name, description: s.description, members }} />
                <ActionForm action={deleteSet} confirm={`Delete the set "${s.name}"? Characters stay in the library.`} className="mt-2">
                  <input type="hidden" name="id" value={s.id} />
                  <SubmitButton variant="danger">Delete set</SubmitButton>
                </ActionForm>
              </Panel>
            );
          })}
        </div>
      </div>
    </>
  );
}

function CharacterForm({ c }: { c?: Character }) {
  const p = c?.id ?? "new";
  return (
    <ActionForm action={saveCharacter} className="grid gap-3 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <div><Label htmlFor={`n-${p}`}>Name</Label><input id={`n-${p}`} name="name" required defaultValue={c?.name} className={adminInput} /></div>
      <div><Label htmlFor={`pr-${p}`}>Profession</Label><input id={`pr-${p}`} name="profession" required defaultValue={c?.profession} className={adminInput} /></div>
      <div className="sm:col-span-2"><Label htmlFor={`pe-${p}`}>Personality</Label><textarea id={`pe-${p}`} name="personality" rows={2} required defaultValue={c?.personality} className={adminInput} /></div>
      <div className="sm:col-span-2"><Label htmlFor={`m-${p}`}>Mission</Label><textarea id={`m-${p}`} name="mission" rows={2} required defaultValue={c?.mission} className={adminInput} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Active (can be dealt)</label>
      <div className="sm:text-right"><SubmitButton>{c ? "Save" : "Add character"}</SubmitButton></div>
    </ActionForm>
  );
}

function SetForm({ chars, set }: { chars: Character[]; set?: { id: string; name: string; description: string | null; members: Set<string> } }) {
  return (
    <ActionForm action={saveSet} className="space-y-3">
      {set && <input type="hidden" name="id" value={set.id} />}
      <input name="name" required defaultValue={set?.name} aria-label="Set name" placeholder="Set name" className={adminInput} />
      <input name="description" defaultValue={set?.description ?? ""} aria-label="Description" placeholder="When to use it" className={adminInput} />
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-turquoise-deep">Choose characters</summary>
        <div className="mt-2 max-h-64 space-y-1 overflow-y-auto rounded-xl bg-stone-50 p-2">
          {chars.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="members" value={c.id} defaultChecked={set?.members.has(c.id)} /> {c.name}{!c.active && <span className="text-xs text-ink-soft">(inactive)</span>}</label>
          ))}
        </div>
      </details>
      <SubmitButton variant="ghost">{set ? "Save set" : "Create set"}</SubmitButton>
    </ActionForm>
  );
}
