import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, StatusBadge, Table, Td, adminInput } from "@/components/admin/ui";
import { buttonClass } from "@/components/ui/button";
import { ENQUIRY_STATUS, dateShort, dateTime, naira } from "@/lib/format";
import { Select } from "@/components/ui/pickers";

export const metadata = { title: "Private events" };

export default async function EnquiriesPage({ searchParams }: PageProps<"/admin/enquiries">) {
  await requireStaff();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const sb = await serverClient();
  let q = sb.from("enquiries").select("id, name, company, email, event_type, guests, preferred_date, status, quote_total, amount_received, created_at, location:locations!enquiries_preferred_location_id_fkey(name)").order("created_at", { ascending: false }).limit(200);
  if (status) q = q.eq("status", status);
  const { data: rows, error } = await q;

  return (
    <>
      <PageHeader title="Private events" subtitle="Enquiry → quote → deposit → confirmed. Confirming closes the slot to public bookings." />
      <form className="mb-6 flex flex-wrap gap-2">
        <div className="w-52"><Select name="status" defaultValue={status} aria-label="Status" className={adminInput}
          options={[{ value: "", label: "All statuses" }, ...Object.entries(ENQUIRY_STATUS).map(([v, s]) => ({ value: v, label: s.label }))]} /></div>
        <button className={buttonClass("solid", "sm", "normal-case tracking-normal")}>Filter</button>
      </form>
      {error && <p role="alert" className="mb-4 text-red-bright">Couldn&apos;t load enquiries.</p>}
      <Table head={["Client", "Event", "Guests", "Preferred", "Quote", "Status"]} empty="No enquiries yet.">
        {(rows ?? []).map((e) => (
          <tr key={e.id} className="hover:bg-turquoise-tint/40">
            <Td><Link href={`/admin/enquiries/${e.id}`} className="font-bold text-turquoise-deep hover:underline">{e.name}</Link>{e.company && <span className="block text-xs">{e.company}</span>}<span className="block text-xs text-ink-soft">received {dateTime(e.created_at)}</span></Td>
            <Td>{e.event_type}</Td>
            <Td>{e.guests}</Td>
            <Td>{e.preferred_date ? dateShort(e.preferred_date) : "Flexible"}<span className="block text-xs text-ink-soft">{(e.location as unknown as { name: string } | null)?.name ?? "Any location"}</span></Td>
            <Td>{e.quote_total ? naira(e.quote_total) : "—"}{e.amount_received > 0 && <span className="block text-xs text-ink-soft">{naira(e.amount_received)} received</span>}</Td>
            <Td><StatusBadge status={e.status} kind="enquiry" /></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
