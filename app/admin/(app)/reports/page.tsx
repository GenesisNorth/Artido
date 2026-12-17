import { serverClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/server/staff";
import { PageHeader, Panel, Stat, Table, Td, adminInput } from "@/components/admin/ui";
import { buttonClass } from "@/components/ui/button";
import { dateLong, lagosToday, naira } from "@/lib/format";
import { DatePicker } from "@/components/ui/pickers";

export const metadata = { title: "Reports" };

type Line = { key: string; bookings: number; guests: number; revenue: number; addon_revenue: number };
type Report = {
  by_location: Line[]; by_package: Line[]; by_session: Line[];
  addons: { key: string; quantity: number; revenue: number }[];
  private: { enquiries: number; quoted: number; won: number; lost: number; quoted_value: number; received: number };
};

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  await requireOwner();
  const sp = await searchParams;
  const today = lagosToday();
  const valid = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const from = valid(sp.from) ? (sp.from as string) : today.slice(0, 8) + "01";
  const to = valid(sp.to) ? (sp.to as string) : today;
  const sb = await serverClient();
  const { data, error } = await sb.rpc("admin_report", { p_from: from, p_to: to });
  const r = data as Report | null;
  const totals = (r?.by_location ?? []).reduce((t, l) => ({ bookings: t.bookings + l.bookings, guests: t.guests + l.guests, revenue: t.revenue + l.revenue }), { bookings: 0, guests: 0, revenue: 0 });

  return (
    <>
      <PageHeader title="Reports" subtitle={`Confirmed sessions from ${dateLong(from)} to ${dateLong(to)}. Figures use the session date.`} />
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <div className="w-48"><DatePicker name="from" defaultValue={from} aria-label="From" required className={adminInput} /></div>
        <span className="pb-2 text-sm text-ink-soft">to</span>
        <div className="w-48"><DatePicker name="to" defaultValue={to} aria-label="To" required className={adminInput} /></div>
        <button className={buttonClass("solid", "sm", "normal-case tracking-normal")}>Update</button>
      </form>
      {error || !r ? <p role="alert" className="text-red-bright">Couldn&apos;t load the report.</p> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Confirmed bookings" value={totals.bookings} />
            <Stat label="Guests" value={totals.guests} />
            <Stat label="Booking revenue" value={naira(totals.revenue)} />
          </div>
          <div className="grid gap-6 xl:grid-cols-2">
            <Breakdown title="By location" rows={r.by_location} />
            <Breakdown title="By booking type" rows={r.by_package} />
            <Breakdown title="By session" rows={r.by_session} />
            <Panel title="Add-ons">
              <Table compact head={["Add-on", "Qty", "Revenue"]} empty="No add-ons sold in this period.">
                {r.addons.map((a) => <tr key={a.key}><Td>{a.key}</Td><Td>{a.quantity}</Td><Td>{naira(a.revenue)}</Td></tr>)}
              </Table>
            </Panel>
          </div>
          <Panel title="Private events (by enquiry date)">
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
              <Mini label="Enquiries" value={r.private.enquiries} />
              <Mini label="Quoted" value={r.private.quoted} />
              <Mini label="Won" value={r.private.won} />
              <Mini label="Lost" value={r.private.lost} />
              <Mini label="Won value" value={naira(r.private.quoted_value)} />
              <Mini label="Received" value={naira(r.private.received)} />
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}

function Breakdown({ title, rows }: { title: string; rows: Line[] }) {
  return (
    <Panel title={title}>
      <Table compact head={["", "Bookings", "Guests", "Revenue", "of which add-ons"]} empty="Nothing in this period.">
        {rows.map((l) => <tr key={l.key}><Td className="font-semibold">{l.key}</Td><Td>{l.bookings}</Td><Td>{l.guests}</Td><Td>{naira(l.revenue)}</Td><Td>{naira(l.addon_revenue)}</Td></tr>)}
      </Table>
    </Panel>
  );
}
function Mini({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><p className="text-xs font-bold uppercase text-ink-soft">{label}</p><p className="font-display text-xl font-extrabold text-turquoise-ink">{value}</p></div>;
}
