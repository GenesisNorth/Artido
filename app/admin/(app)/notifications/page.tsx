import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { emailConfigured } from "@/lib/email/resend";
import { PageHeader, Panel, Table, Td } from "@/components/admin/ui";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { dateTime } from "@/lib/format";
import { retryNotification, sendQueuedNow, sendTestEmail } from "./actions";

export const metadata = { title: "Messages" };

const STATUSES = ["queued", "sent", "failed", "skipped"];

export default async function NotificationsPage({ searchParams }: PageProps<"/admin/notifications">) {
  const me = await requireStaff();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && STATUSES.includes(sp.status) ? sp.status : "";
  const sb = await serverClient();
  let q = sb.from("notifications").select("id, channel, recipient, template, status, attempts, error, created_at, sent_at, next_attempt_at, booking_id, enquiry_id").order("created_at", { ascending: false }).limit(200);
  if (status) q = q.eq("status", status);
  const [{ data: rows }, { data: all }] = await Promise.all([q, sb.from("notifications").select("status")]);
  const count = (s: string) => (all ?? []).filter((r) => r.status === s).length;
  const connected = emailConfigured();

  return (
    <>
      <PageHeader
        title="Messages"
        subtitle="Every email and WhatsApp message the system sends, with its delivery status."
        actions={<>
          <Link href="/admin/notifications/preview" className={buttonClass("ghost", "sm", "normal-case tracking-normal ring-2 ring-turquoise")}>Preview templates</Link>
          <ActionForm action={sendQueuedNow}><SubmitButton>Send queued now</SubmitButton></ActionForm>
        </>}
      />
      {!connected && (
        <p className="mb-6 rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">
          Email is not connected, so messages stay queued and nothing is sent. Add RESEND_API_KEY and EMAIL_FROM to the server environment; queued messages then go out automatically.
        </p>
      )}
      <div className="mb-6 flex flex-wrap gap-2">
        <Link href="/admin/notifications" className={buttonClass(status ? "ghost" : "solid", "sm", "normal-case tracking-normal")}>All</Link>
        {STATUSES.map((s) => (
          <Link key={s} href={`/admin/notifications?status=${s}`} className={buttonClass(status === s ? "solid" : "ghost", "sm", "normal-case tracking-normal")}>
            {s[0].toUpperCase() + s.slice(1)} ({count(s)})
          </Link>
        ))}
      </div>
      <Table head={["Message", "To", "Status", "Created"]} empty="No messages.">
        {(rows ?? []).map((n) => (
          <tr key={n.id}>
            <Td>
              <span className="font-semibold">{n.template.replace(/_/g, " ")}</span>
              <span className="block text-xs text-ink-soft">
                {n.channel}
                {n.booking_id && <> · <Link className="underline" href={`/admin/bookings/${n.booking_id}`}>booking</Link></>}
                {n.enquiry_id && <> · <Link className="underline" href={`/admin/enquiries/${n.enquiry_id}`}>enquiry</Link></>}
              </span>
            </Td>
            <Td className="break-all">{n.recipient}</Td>
            <Td>
              <Badge tone={n.status === "sent" ? "green" : n.status === "failed" ? "red" : n.status === "queued" ? "blue" : "grey"}>{n.status}</Badge>
              {n.status === "queued" && n.attempts > 0 && <span className="block text-xs text-ink-soft">attempt {n.attempts}, next {dateTime(n.next_attempt_at)}</span>}
              {n.error && <span className="block max-w-xs text-xs text-red-bright">{n.error}</span>}
              {(n.status === "failed" || (n.status === "skipped" && n.channel === "whatsapp")) && (
                <ActionForm action={retryNotification} className="mt-1"><input type="hidden" name="id" value={n.id} /><SubmitButton variant="ghost" className="h-8 px-3 text-xs">Retry</SubmitButton></ActionForm>
              )}
            </Td>
            <Td className="whitespace-nowrap">{dateTime(n.created_at)}{n.sent_at && <span className="block text-xs text-ink-soft">sent {dateTime(n.sent_at)}</span>}</Td>
          </tr>
        ))}
      </Table>
      {me.role === "owner" && (
        <Panel title="Check the connection" className="mt-6">
          <p className="mb-3 text-sm text-ink-soft">Sends a sample email to {me.email}.</p>
          <ActionForm action={sendTestEmail}><SubmitButton variant="ghost">Send me a test email</SubmitButton></ActionForm>
        </Panel>
      )}
    </>
  );
}
