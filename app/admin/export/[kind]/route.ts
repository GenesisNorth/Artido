import { NextResponse, type NextRequest } from "next/server";
import { serverClient } from "@/lib/supabase/server";
import { AGE_RANGES, labelFor, lagosToday } from "@/lib/format";

/** CSV exports of bookings or registered guests, for signed-in staff only. */
export async function GET(req: NextRequest, ctx: RouteContext<"/admin/export/[kind]">) {
  const { kind } = await ctx.params;
  if (kind !== "bookings" && kind !== "guests") return new NextResponse("Not found", { status: 404 });
  const sb = await serverClient();
  const { data: isStaff } = await sb.rpc("is_staff");
  if (!isStaff) return new NextResponse("Sign in as staff to export.", { status: 401 });

  const sp = req.nextUrl.searchParams;
  let q = sb.from("booking_list").select("*").order("session_date").order("start_time").limit(5000);
  if (sp.get("status")) q = q.eq("status", sp.get("status")!);
  if (sp.get("location")) q = q.eq("location_id", sp.get("location")!);
  if (sp.get("from")) q = q.gte("session_date", sp.get("from")!);
  if (sp.get("to")) q = q.lte("session_date", sp.get("to")!);
  if (sp.get("date")) q = q.eq("session_date", sp.get("date")!);
  if (sp.get("session")) q = q.eq("session_template_id", sp.get("session")!);
  if (sp.get("q")) {
    const safe = sp.get("q")!.replace(/[%,()]/g, " ").trim();
    q = q.or(`reference.ilike.%${safe}%,organiser_name.ilike.%${safe}%,organiser_email.ilike.%${safe}%,group_code.ilike.%${safe}%`);
  }
  const { data: rows, error } = await q;
  if (error) return new NextResponse("Export failed.", { status: 500 });

  let table: (string | number | null)[][];
  if (kind === "bookings") {
    table = [["Reference", "Status", "Date", "Session", "Location", "Experience", "Booking type", "Guests", "Registered", "Under 18s", "Total (NGN)", "Add-ons (NGN)", "Organiser", "Email", "WhatsApp", "Group code", "Allergy flag", "Created"]];
    for (const b of rows ?? []) {
      table.push([b.reference, b.status, b.session_date, b.session_label, b.location_name, b.experience_name, b.package_name, b.guests, b.registered_count,
        b.has_under_18 ? `${b.under_18_count ?? ""} ${b.under_18_ages ?? ""}`.trim() : "", b.total, b.addon_total, b.organiser_name, b.organiser_email,
        b.organiser_whatsapp, b.group_code, b.has_allergy ? "YES" : "", b.created_at]);
    }
  } else {
    const ids = (rows ?? []).map((b) => b.id);
    const byId = new Map((rows ?? []).map((b) => [b.id, b]));
    const { data: guests } = ids.length
      ? await sb.from("guest_registrations").select("*").in("booking_id", ids).order("registered_at")
      : { data: [] as never[] };
    table = [["Reference", "Date", "Session", "Location", "Guest", "Nickname", "Email", "Age range", "Allergies", "Dietary", "Notes", "Organiser"]];
    for (const g of guests ?? []) {
      const b = byId.get(g.booking_id)!;
      table.push([b.reference, b.session_date, b.session_label, b.location_name, g.full_name, g.nickname, g.email, labelFor(AGE_RANGES, g.age_range),
        (g.allergies ?? []).join("; "), (g.dietary ?? []).join("; "), g.allergy_notes, g.is_organiser ? "yes" : ""]);
    }
  }
  const csv = "﻿" + table.map((r) => r.map(cell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="artido-${kind}-${lagosToday()}.csv"`,
      "cache-control": "no-store",
    },
  });
}

function cell(v: string | number | null | undefined) {
  if (v == null) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // block spreadsheet formula injection
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
