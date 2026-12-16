import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Panel } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { TextField } from "@/components/admin/fields";
import { changePassword } from "./actions";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const me = await requireStaff();
  return (
    <>
      <PageHeader title="My account" subtitle={`${me.fullName} · ${me.email} · ${me.role}`} />
      <Panel title="Change password" className="max-w-lg">
        <ActionForm action={changePassword} className="space-y-4">
          <TextField name="current" label="Current password" type="password" required autoComplete="current-password" />
          <TextField name="next" label="New password (12+ characters)" type="password" minLength={12} required autoComplete="new-password" />
          <TextField name="confirm" label="New password again" type="password" minLength={12} required autoComplete="new-password" />
          <SubmitButton>Change password</SubmitButton>
        </ActionForm>
      </Panel>
    </>
  );
}
