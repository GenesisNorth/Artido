import { serverClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/server/staff";
import { EditRow, PageHeader, Panel, Table, Td } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { AreaField, Check, SelectField, TextField } from "@/components/admin/fields";
import { Badge } from "@/components/ui/badge";
import { addStaff, saveBank, saveContact, savePolicies, saveSessionTemplate, saveTimings, updateStaff } from "./actions";

export const metadata = { title: "Settings" };

type Tmpl = { id: string; label: string; start_time: string; duration_min: number; open_to_under_18: boolean; active: boolean; sort_order: number };
const ROLES = [{ value: "staff", label: "Staff" }, { value: "owner", label: "Owner" }];

export default async function SettingsPage() {
  const me = await requireOwner();
  const sb = await serverClient();
  const [{ data: s }, { data: tmpls }, { data: staff }, { data: queue }] = await Promise.all([
    sb.from("settings").select("*").eq("id", 1).single(),
    sb.from("session_templates").select("*").order("start_time"),
    sb.from("staff").select("user_id, full_name, role, active").order("full_name"),
    sb.from("notifications").select("status, channel"),
  ]);
  if (!s) return <p className="text-red-bright">Settings row missing. Run the seed.</p>;
  const count = (status: string, channel?: string) => (queue ?? []).filter((n) => n.status === status && (!channel || n.channel === channel)).length;
  const integrations = [
    { name: "Email (Resend)", on: !!process.env.RESEND_API_KEY, note: `${count("queued", "email")} queued, ${count("sent", "email")} sent, ${count("failed", "email")} failed. Details and a test email under Messages.` },
    { name: "WhatsApp Business API", on: !!process.env.WHATSAPP_API_TOKEN && !!process.env.WHATSAPP_PHONE_NUMBER_ID, note: "Phase 2. Until then, customers use the WhatsApp links on the site." },
    { name: "Online card payments (Paystack)", on: !!process.env.PAYSTACK_SECRET_KEY, note: "Not used in Phase 1: bank transfer only." },
    { name: "Staff accounts (service key)", on: !!process.env.SUPABASE_SERVICE_ROLE_KEY, note: "Needed to add staff and for customer bookings." },
  ];

  return (
    <>
      <PageHeader title="Settings" subtitle="Owner only. Changes show on the public site straight away." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Integrations">
          <ul className="space-y-3">
            {integrations.map((i) => (
              <li key={i.name} className="flex items-start justify-between gap-3">
                <span><strong>{i.name}</strong><span className="block text-xs text-ink-soft">{i.note}</span></span>
                <Badge tone={i.on ? "green" : "grey"}>{i.on ? "Connected" : "Not connected"}</Badge>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-ink-soft">Keys live in the hosting environment variables, never in this dashboard.</p>
        </Panel>

        <Panel title="Bank transfer details">
          {!s.bank_account_number && <p className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">Not set: customers can&apos;t pay until these are filled in.</p>}
          <ActionForm action={saveBank} confirm="Customers will be told to pay into this account. Double-check every digit. Save?" className="grid gap-4 sm:grid-cols-2">
            <TextField name="bank_account_name" label="Account name" defaultValue={s.bank_account_name ?? ""} className="sm:col-span-2" />
            <TextField name="bank_name" label="Bank" defaultValue={s.bank_name ?? ""} />
            <TextField name="bank_account_number" label="Account number (NUBAN)" inputMode="numeric" maxLength={10} defaultValue={s.bank_account_number ?? ""} />
            <div><SubmitButton>Save bank details</SubmitButton></div>
          </ActionForm>
        </Panel>

        <Panel title="Contact details">
          <ActionForm action={saveContact} className="grid gap-4 sm:grid-cols-2">
            <TextField name="enquiries_email" label="Enquiries email" type="email" required defaultValue={s.enquiries_email} />
            <TextField name="phone" label="Phone" defaultValue={s.phone ?? ""} placeholder="+234 …" />
            <TextField name="whatsapp" label="WhatsApp (234…)" defaultValue={s.whatsapp ?? ""} />
            <TextField name="instagram_url" label="Instagram link" defaultValue={s.instagram_url ?? ""} />
            <TextField name="tiktok_url" label="TikTok link" defaultValue={s.tiktok_url ?? ""} />
            <TextField name="facebook_url" label="Facebook link" defaultValue={s.facebook_url ?? ""} />
            <TextField name="x_url" label="X link" defaultValue={s.x_url ?? ""} />
            <div className="self-end"><SubmitButton>Save contact details</SubmitButton></div>
          </ActionForm>
        </Panel>

        <Panel title="Booking rules">
          <ActionForm action={saveTimings} className="grid gap-4 sm:grid-cols-2">
            <TextField name="hold_minutes" label="Payment hold (minutes)" type="number" min={5} max={1440} defaultValue={s.hold_minutes} />
            <TextField name="late_proof_grace_hours" label="Late receipt accepted for (hours)" type="number" min={0} max={168} defaultValue={s.late_proof_grace_hours} />
            <TextField name="registration_deadline_hours" label="Guest registration closes (hours before)" type="number" min={0} max={336} defaultValue={s.registration_deadline_hours} />
            <TextField name="booking_window_days" label="Bookable ahead (days)" type="number" min={7} max={365} defaultValue={s.booking_window_days} />
            <TextField name="limited_threshold" label="“Limited” when places left ≤" type="number" min={0} defaultValue={s.limited_threshold} />
            <TextField name="booking_cutoff_minutes" label="Stop online booking (minutes before start)" type="number" min={0} defaultValue={s.booking_cutoff_minutes} />
            <div><SubmitButton>Save rules</SubmitButton></div>
          </ActionForm>
        </Panel>
      </div>

      <div className="mt-6 space-y-6">
        <Panel title="Sessions">
          <div className="space-y-2">
            {(tmpls ?? []).map((t: Tmpl) => (
              <EditRow key={t.id} summary={<><span className="font-semibold">{t.label}</span><span className="flex gap-2"><Badge tone={t.open_to_under_18 ? "blue" : "amber"}>{t.open_to_under_18 ? "All ages" : "18+"}</Badge>{!t.active && <Badge tone="grey">Off</Badge>}</span></>}>
                <TemplateForm t={t} />
              </EditRow>
            ))}
            <EditRow summary={<span className="font-semibold text-turquoise-deep">+ Add a session time</span>}><TemplateForm /></EditRow>
          </div>
        </Panel>

        <Panel title="Policies">
          <p className="mb-3 text-sm text-ink-soft">These drafts need review by a Nigerian lawyer before launch (NDPA for privacy). Simple formatting: # headings, **bold**, lists.</p>
          <ActionForm action={savePolicies} confirm="Publish these policies to the website?" className="grid gap-4 xl:grid-cols-3">
            <AreaField name="terms_md" label="Booking terms" rows={14} defaultValue={s.terms_md} />
            <AreaField name="cancellation_md" label="Cancellation policy" rows={14} defaultValue={s.cancellation_md} />
            <AreaField name="privacy_md" label="Privacy policy" rows={14} defaultValue={s.privacy_md} />
            <div><SubmitButton>Publish policies</SubmitButton></div>
          </ActionForm>
        </Panel>

        <Panel title="Team">
          <Table head={["Name", "Role", "Access", ""]}>
            {(staff ?? []).map((m) => (
              <tr key={m.user_id}>
                <Td colSpan={4}>
                  <ActionForm action={updateStaff} className="grid items-end gap-3 sm:grid-cols-4">
                    <input type="hidden" name="user_id" value={m.user_id} />
                    <TextField name="full_name" label="Name" defaultValue={m.full_name} />
                    <SelectField name="role" label="Role" options={ROLES} defaultValue={m.role} />
                    <Check name="active" label={m.user_id === me.userId ? "Active (you)" : "Can sign in"} defaultChecked={m.active} className="pb-2" />
                    <div><SubmitButton variant="ghost">Save</SubmitButton></div>
                  </ActionForm>
                </Td>
              </tr>
            ))}
          </Table>
          <h3 className="mb-2 mt-6 font-bold">Add a team member</h3>
          <ActionForm action={addStaff} className="grid items-end gap-3 sm:grid-cols-5">
            <TextField name="full_name" label="Name" required />
            <TextField name="email" label="Email" type="email" required />
            <TextField name="password" label="Starting password" type="text" minLength={12} required autoComplete="off" />
            <SelectField name="role" label="Role" options={ROLES} defaultValue="staff" />
            <div><SubmitButton>Add</SubmitButton></div>
          </ActionForm>
          <p className="mt-2 text-xs text-ink-soft">Staff handle bookings, payments, sessions and content. Owners also change prices, bank details, settings and the team.</p>
        </Panel>
      </div>
    </>
  );
}

function TemplateForm({ t }: { t?: Tmpl }) {
  return (
    <ActionForm action={saveSessionTemplate} className="grid items-end gap-3 sm:grid-cols-6">
      {t && <input type="hidden" name="id" value={t.id} />}
      <TextField name="label" label="Label" required defaultValue={t?.label} placeholder="12:00 PM – 2:00 PM" className="sm:col-span-2" />
      <TextField name="start_time" label="Starts (Lagos)" type="time" required defaultValue={t?.start_time?.slice(0, 5)} />
      <TextField name="duration_min" label="Minutes" type="number" defaultValue={t?.duration_min ?? 120} />
      <TextField name="sort_order" label="Order" type="number" defaultValue={t?.sort_order ?? 0} />
      <div className="space-y-1">
        <Check name="open_to_under_18" label="Under 18s allowed" defaultChecked={t?.open_to_under_18 ?? false} />
        <Check name="active" label="On" defaultChecked={t?.active ?? true} />
      </div>
      <div className="sm:col-span-6"><SubmitButton variant="ghost">{t ? "Save session" : "Add session"}</SubmitButton></div>
    </ActionForm>
  );
}
