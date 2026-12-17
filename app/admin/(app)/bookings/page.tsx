import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, StatusBadge, Table, Td, adminInput } from "@/components/admin/ui";
import { AllergyBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { BOOKING_STATUS, dateShort, naira } from "@/lib/format";
import { DatePicker, Select } from "@/components/ui/pickers";

export const metadata = { title: "Bookings" };

export default async function BookingsPage({ searchParams }: PageProps<"/admin/bookings">) {
  await requireStaff();
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const q = one("q"), status = one("status"), location = one("location"), from = one("from"), to = one("to");
  const sb = await serverClient();

  let query = sb.from("booking_list")
    .select("id, reference, status, session_date, session_label, guests, total, organiser_name, organiser_email, location_name, package_name, has_allergy, registered_count, has_under_18, group_code")
    .order("session_date", { ascending: false }).order("start_time").limit(200);
  if (status) query = query.eq("status", status);
  if (location) query = query.eq("location_id", location);
  if (from) query = query.gte("session_date", from);
  if (to) query = query.lte("session_date", to);
  if (q) {
    const safe = q.replace(/[%,()]/g, " ").trim();
    query = query.or(`reference.ilike.%${safe}%,organiser_name.ilike.%${safe}%,organiser_email.ilike.%${safe}%,group_code.ilike.%${safe}%`);
  }
  const [{ data: rows, error }, { data: locations }] = await Promise.all([
    query,
    sb.from("locations").select("id, name").order("sort_order"),
  ]);
  const qs = new URLSearchParams(Object.entries({ q, status, location, from, to }).filter(([, v]) => v)).toString();

  return (
    <>
      <PageHeader
        title="Bookings"
        subtitle="Search by reference, name, email or group code."
        actions={<>
          <a href={`/admin/export/bookings${qs ? `?${qs}` : ""}`} className={buttonClass("ghost", "sm", "normal-case tracking-normal ring-2 ring-turquoise")}>Export CSV</a>
          <a href={`/admin/export/guests${qs ? `?${qs}` : ""}`} className={buttonClass("ghost", "sm", "normal-case tracking-normal ring-2 ring-turquoise")}>Export guest list</a>
        </>}
      />
      <form className="mb-6 grid gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 sm:grid-cols-2 lg:grid-cols-6" role="search">
        <input name="q" defaultValue={q} placeholder="AIDO-…, name, email, ART-…" aria-label="Search" className={`${adminInput} lg:col-span-2`} />
        <Select name="status" defaultValue={status} aria-label="Status" className={adminInput}
          options={[{ value: "", label: "All statuses" }, ...Object.entries(BOOKING_STATUS).map(([v, s]) => ({ value: v, label: s.label }))]} />
        <Select name="location" defaultValue={location} aria-label="Location" className={adminInput}
          options={[{ value: "", label: "All locations" }, ...(locations ?? []).map((l) => ({ value: l.id, label: l.name }))]} />
        <div className="flex min-w-0 flex-wrap gap-2 sm:flex-nowrap lg:col-span-2">
          <div className="min-w-0 flex-1"><DatePicker name="from" defaultValue={from} aria-label="Session from" placeholder="From" className={adminInput} /></div>
          <div className="min-w-0 flex-1"><DatePicker name="to" defaultValue={to} aria-label="Session to" placeholder="To" className={adminInput} /></div>
          <button className={buttonClass("solid", "sm", "normal-case tracking-normal")}>Filter</button>
        </div>
      </form>
      {error && <p role="alert" className="mb-4 text-red-bright">Couldn&apos;t load bookings.</p>}
      <Table head={["Reference", "Organiser", "Session", "Guests", "Total", "Status"]} empty="No bookings match these filters.">
        {(rows ?? []).map((b) => (
          <tr key={b.id} className="hover:bg-turquoise-tint/40">
            <Td>
              <Link href={`/admin/bookings/${b.id}`} className="font-mono font-bold text-turquoise-deep hover:underline">{b.reference}</Link>
              <span className="block text-xs text-ink-soft">{b.package_name}</span>
            </Td>
            <Td>{b.organiser_name}<span className="block text-xs text-ink-soft">{b.organiser_email}</span></Td>
            <Td>{dateShort(b.session_date)} · {b.session_label}<span className="block text-xs text-ink-soft">{b.location_name}</span></Td>
            <Td>
              {b.guests}
              <span className="block text-xs text-ink-soft">{b.registered_count} registered</span>
            </Td>
            <Td>{naira(b.total)}</Td>
            <Td>
              <div className="flex flex-wrap gap-1">
                <StatusBadge status={b.status} />
                {b.has_allergy && <AllergyBadge />}
                {b.has_under_18 && <span className="rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-900">Under 18s</span>}
              </div>
            </Td>
          </tr>
        ))}
      </Table>
      {(rows?.length ?? 0) === 200 && <p className="mt-3 text-sm text-ink-soft">Showing the first 200. Narrow the filters to see more.</p>}
    </>
  );
}
