import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/server/staff";
import { PageHeader, Panel, Table, Td, adminInput } from "@/components/admin/ui";
import { dateLong, dateTime, lagosToday, naira, timeOnly } from "@/lib/format";
import { DatePicker } from "@/components/ui/pickers";

export const metadata = { title: "Reconciliation" };

type MoneyIn = { at: string; kind: "booking" | "private_event"; booking_id: string | null; enquiry_id: string | null; label: string; customer: string; expected: number | null; amount: number; transfer_reference: string | null; override_note: string | null; approved_by: string };
type MoneyOut = { at: string; booking_id: string; label: string; customer: string; amount: number; note: string | null; by: string };
type Owed = { booking_id: string; label: string; customer: string; amount: number | null; note: string | null; since: string };
type Recon = { date: string; money_in: MoneyIn[]; money_out: MoneyOut[]; refunds_owed: Owed[] };

export default async function ReconcilePage({ searchParams }: PageProps<"/admin/payments/reconcile">) {
  await requireOwner();
  const sp = await searchParams;
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : lagosToday();
  const sb = await serverClient();
  const { data, error } = await sb.rpc("admin_reconciliation", { p_date: date });
  if (error || !data) return <p className="text-red-bright">Couldn&apos;t load the reconciliation.</p>;
  const r = data as Recon;
  const totalIn = r.money_in.reduce((n, x) => n + x.amount, 0);
  const totalOut = r.money_out.reduce((n, x) => n + x.amount, 0);
  const href = (x: { booking_id: string | null; enquiry_id?: string | null }) =>
    x.booking_id ? `/admin/bookings/${x.booking_id}` : `/admin/enquiries/${x.enquiry_id}`;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/payments", label: "Payments" }}
        title="Daily reconciliation"
        subtitle="Tick each line off against the bank statement for the day. Anything here that isn't in the bank needs a conversation."
      />
      <form className="mb-6 flex flex-wrap items-end gap-3" action="/admin/payments/reconcile">
        <div className="text-sm font-semibold">
          <span id="rc-day">Day</span>
          <div className="mt-1 w-52"><DatePicker name="date" defaultValue={date} max={lagosToday()} required aria-describedby="rc-day" aria-label="Day" className={adminInput} /></div>
        </div>
        <button className="rounded-full bg-turquoise px-5 py-2.5 text-sm font-bold text-white">Show</button>
      </form>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Total label="Money in (approved)" value={totalIn} />
        <Total label="Money out (refunds)" value={totalOut} />
        <Total label="Net for the day" value={totalIn - totalOut} strong />
      </div>

      <Panel title={`Approved on ${dateLong(r.date)}`} className="mb-6">
        <Table head={["Time", "Booking", "Customer", "Bank ref", "Received", "Approved by"]} empty="Nothing approved on this day.">
          {r.money_in.map((x, i) => (
            <tr key={i}>
              <Td className="whitespace-nowrap text-ink-soft">{timeOnly(x.at)}</Td>
              <Td><Link href={href(x)} className="font-mono font-bold text-turquoise-deep hover:underline">{x.label}</Link>{x.kind === "private_event" && <span className="block text-xs text-ink-soft">Private event</span>}</Td>
              <Td>{x.customer}</Td>
              <Td className="font-mono text-xs">{x.transfer_reference ?? "—"}</Td>
              <Td className="whitespace-nowrap">
                <strong>{naira(x.amount)}</strong>
                {x.expected != null && x.expected !== x.amount && <span className="block text-xs font-semibold text-red-bright">due {naira(x.expected)}{x.override_note && `: ${x.override_note}`}</span>}
              </Td>
              <Td>{x.approved_by}</Td>
            </tr>
          ))}
        </Table>
      </Panel>

      <Panel title={`Refunded on ${dateLong(r.date)}`} className="mb-6">
        <Table head={["Time", "Booking", "Customer", "Amount", "Note", "By"]} empty="No refunds recorded on this day.">
          {r.money_out.map((x, i) => (
            <tr key={i}>
              <Td className="whitespace-nowrap text-ink-soft">{timeOnly(x.at)}</Td>
              <Td><Link href={href(x)} className="font-mono font-bold text-turquoise-deep hover:underline">{x.label}</Link></Td>
              <Td>{x.customer}</Td>
              <Td className="whitespace-nowrap font-bold">{naira(x.amount)}</Td>
              <Td className="text-sm">{x.note ?? "—"}</Td>
              <Td>{x.by}</Td>
            </tr>
          ))}
        </Table>
      </Panel>

      <Panel title="Refunds still owed (all days)">
        <Table head={["Booking", "Customer", "Up to", "Why", "Since"]} empty="No refunds owed.">
          {r.refunds_owed.map((x) => (
            <tr key={x.booking_id}>
              <Td><Link href={`/admin/bookings/${x.booking_id}`} className="font-mono font-bold text-turquoise-deep hover:underline">{x.label}</Link></Td>
              <Td>{x.customer}</Td>
              <Td className="whitespace-nowrap">{x.amount != null ? naira(x.amount) : "—"}</Td>
              <Td className="text-sm">{x.note ?? "Cancelled after payment."}</Td>
              <Td className="whitespace-nowrap text-ink-soft">{dateTime(x.since)}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}

function Total({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={`rounded-2xl p-5 shadow-sm ring-1 ring-stone-200 ${strong ? "bg-turquoise text-white" : "bg-white"}`}>
      <p className={`text-xs font-bold uppercase tracking-wide ${strong ? "text-white/80" : "text-ink-soft"}`}>{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold">{naira(value)}</p>
    </div>
  );
}
