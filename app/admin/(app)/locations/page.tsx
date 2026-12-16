import Link from "next/link";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader, Table, Td } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Locations" };

export default async function LocationsPage() {
  await requireStaff();
  const sb = await serverClient();
  const { data: rows } = await sb.from("locations").select("id, name, area, address, status, default_capacity, location_experiences(experience:experiences(name))").order("sort_order");
  return (
    <>
      <PageHeader title="Locations" subtitle="Partner venues and the studio: status, capacity, closures and photos." actions={<Link href="/admin/locations/new" className={buttonClass("solid", "sm", "normal-case tracking-normal")}>Add location</Link>} />
      <Table head={["Location", "Experiences", "Capacity per session", "Status"]}>
        {(rows ?? []).map((l) => (
          <tr key={l.id} className="hover:bg-turquoise-tint/40">
            <Td><Link href={`/admin/locations/${l.id}`} className="font-bold text-turquoise-deep hover:underline">{l.name}</Link><span className="block text-xs text-ink-soft">{l.address ?? "Address to be announced"}</span></Td>
            <Td>{(l.location_experiences as unknown as { experience: { name: string } }[]).map((x) => x.experience.name).join(", ") || "—"}</Td>
            <Td>{l.default_capacity ?? <span className="font-semibold text-amber-800">To be confirmed</span>}</Td>
            <Td><Badge tone={l.status === "active" ? "green" : l.status === "coming_soon" ? "amber" : "grey"}>{l.status === "coming_soon" ? "Coming soon" : l.status === "active" ? "Active" : "Hidden"}</Badge></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
