import "server-only";
import { serverClient } from "@/lib/supabase/server";

export type SheetGuest = { id: string; booking_id: string; full_name: string; nickname: string | null; email: string; age_range: string; allergies: string[]; dietary: string[]; allergy_notes: string | null; is_organiser: boolean };
type SheetAddon = { booking_id: string; name: string; quantity: number };
type SheetExtra = { id: string; group_allergies: string[]; group_dietary: string[]; allergy_notes: string | null; internal_notes: string | null };

type SheetBooking = { id: string; reference: string; status: string; guests: number; organiser_name: string; package_name: string; group_code: string | null; has_under_18: boolean; under_18_count: number | null; under_18_ages: string | null; registered_count: number; has_allergy: boolean };

export type SlotKey = { location: string; date: string; session: string };

export function slotFromParams(sp: Record<string, string | string[] | undefined>): SlotKey | null {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const s = { location: one("location"), date: one("date"), session: one("session") };
  const uuid = /^[0-9a-f-]{36}$/i;
  return uuid.test(s.location) && uuid.test(s.session) && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s : null;
}

/** Everything a host needs for one location + date + session. */
export async function loadSessionSheet(slot: SlotKey) {
  const sb = await serverClient();
  const [{ data: location }, { data: template }, { data: bookings }, { data: dealt }, { data: capacity }, { data: used }] = await Promise.all([
    sb.from("locations").select("id, name").eq("id", slot.location).maybeSingle(),
    sb.from("session_templates").select("id, label, start_time, open_to_under_18").eq("id", slot.session).maybeSingle(),
    sb.from("booking_list").select("*").eq("location_id", slot.location).eq("session_date", slot.date).eq("session_template_id", slot.session)
      .in("status", ["confirmed", "rescheduled", "awaiting_verification", "pending_payment"]).order("created_at"),
    sb.from("session_characters").select("id, number, character:characters(id, name, profession, personality, mission)")
      .eq("location_id", slot.location).eq("session_date", slot.date).eq("session_template_id", slot.session).order("number"),
    sb.rpc("slot_capacity", { p_location: slot.location, p_date: slot.date, p_tmpl: slot.session }),
    sb.rpc("slot_used", { p_location: slot.location, p_date: slot.date, p_tmpl: slot.session }),
  ]);
  const ids = (bookings ?? []).map((b) => b.id);
  const [{ data: guests }, { data: addons }, { data: full }] = ids.length
    ? await Promise.all([
        sb.from("guest_registrations").select("*").in("booking_id", ids).order("registered_at"),
        sb.from("booking_addons").select("booking_id, name, quantity").in("booking_id", ids),
        sb.from("bookings").select("id, group_allergies, group_dietary, allergy_notes, internal_notes").in("id", ids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  type Character = { id: string; name: string; profession: string; personality: string; mission: string };
  return {
    location, template,
    capacity: (capacity as number | null) ?? null,
    used: (used as number | null) ?? 0,
    bookings: ((bookings ?? []) as SheetBooking[]).map((b) => ({
      ...b,
      guestsList: ((guests ?? []) as SheetGuest[]).filter((g) => g.booking_id === b.id),
      addons: ((addons ?? []) as SheetAddon[]).filter((a) => a.booking_id === b.id),
      extra: ((full ?? []) as SheetExtra[]).find((f) => f.id === b.id),
    })),
    dealt: (dealt ?? []).map((d) => ({ id: d.id as string, number: d.number as number, character: d.character as unknown as Character })),
  };
}
