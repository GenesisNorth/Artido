import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { EditRow, PageHeader, Panel } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, Check, SelectField, TextField } from "@/components/admin/fields";
import { Badge } from "@/components/ui/badge";
import { deleteFaq, saveFaq } from "../catalogue/actions";

export const metadata = { title: "FAQ" };

const CATS = [{ value: "experience", label: "The experience" }, { value: "bookings", label: "Bookings & payment" }, { value: "food", label: "Food & drink" }, { value: "practical", label: "Practical" }];
type Faq = { id: string; category: string; question: string; answer_md: string; sort_order: number; published: boolean };

export default async function FaqAdmin() {
  await requireStaff();
  const sb = await serverClient();
  const { data: rows } = await sb.from("faq_items").select("*").order("category").order("sort_order");
  return (
    <>
      <PageHeader title="FAQ" subtitle="Answers support simple formatting: **bold**, lists and links." />
      <div className="space-y-6">
        {CATS.map((c) => (
          <section key={c.value}>
            <h2 className="mb-2 font-display text-lg font-extrabold uppercase text-turquoise-ink">{c.label}</h2>
            <div className="space-y-2">
              {(rows ?? []).filter((r: Faq) => r.category === c.value).map((r: Faq) => (
                <EditRow key={r.id} summary={<><span className="font-semibold">{r.question}</span>{!r.published && <Badge tone="grey">Hidden</Badge>}</>}>
                  <FaqForm f={r} />
                  <ActionForm action={deleteFaq} confirm="Delete this question?" className="mt-2"><input type="hidden" name="id" value={r.id} /><SubmitButton variant="danger">Delete</SubmitButton></ActionForm>
                </EditRow>
              ))}
            </div>
          </section>
        ))}
        <Panel title="Add a question"><FaqForm /></Panel>
      </div>
    </>
  );
}

function FaqForm({ f }: { f?: Faq }) {
  return (
    <ActionForm action={saveFaq} className="grid gap-4 sm:grid-cols-3">
      {f && <input type="hidden" name="id" value={f.id} />}
      <TextField name="question" label="Question" required defaultValue={f?.question} className="sm:col-span-2" />
      <SelectField name="category" label="Section" options={CATS} defaultValue={f?.category ?? "bookings"} />
      <AreaField name="answer_md" label="Answer" required rows={4} defaultValue={f?.answer_md} className="sm:col-span-3" />
      <TextField name="sort_order" label="Order" type="number" defaultValue={f?.sort_order ?? 0} />
      <Check name="published" label="Published" defaultChecked={f?.published ?? true} className="self-end pb-2" />
      <div className="self-end text-right"><SubmitButton>{f ? "Save" : "Add question"}</SubmitButton></div>
    </ActionForm>
  );
}
