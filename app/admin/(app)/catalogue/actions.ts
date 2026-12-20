"use server";

import { adminAction, bool, collectPhotos, int, lines, opt, slugify, str, uploadMedia, type ActionResult } from "@/lib/server/admin";
import { CATALOGUE_TAGS as T } from "@/lib/data/catalogue";
import { TAGS } from "@/lib/data/site";

const STATUSES = ["active", "coming_soon", "inactive"];
const bad = (n: number | null) => n !== null && Number.isNaN(n);

/* ---------------- Locations ---------------- */
export async function saveLocation(_p: ActionResult, f: FormData) {
  const id = str(f, "id");
  const name = str(f, "name");
  const capacity = int(f, "default_capacity");
  const status = str(f, "status");
  if (!name) return { ok: false, message: "Give the location a name." };
  if (bad(capacity) || (capacity !== null && capacity < 1)) return { ok: false, message: "Capacity must be a whole number above 0, or blank for “to be confirmed”." };
  if (!STATUSES.includes(status)) return { ok: false, message: "Choose a status." };
  const exps = f.getAll("experiences").map(String);
  const offers: { experience_id: string; price_per_person: number | null; capacity: number | null }[] = [];
  for (const experience_id of exps) {
    const price = int(f, `price_${experience_id}`);
    const room = int(f, `room_${experience_id}`);
    if (bad(price) || (price !== null && price <= 0)) return { ok: false, message: "Prices must be whole Naira above 0, or blank to use the experience's price." };
    if (bad(room) || (room !== null && room < 1)) return { ok: false, message: "An own room needs at least 1 guest, or leave it blank to share the location's places." };
    offers.push({ experience_id, price_per_person: price, capacity: room });
  }
  if (status === "active" && capacity === null && !offers.some((o) => o.capacity !== null)) {
    return { ok: false, message: "Set a capacity (or an own room) before making a location bookable." };
  }
  const hours: Record<string, string> = {};
  for (const l of lines(f, "hours")) {
    const i = l.indexOf(":");
    if (i > 0) hours[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  }
  return adminAction({ success: "Location saved.", tags: [T.locations, T.availability, TAGS.locations] }, async (sb) => {
    const photos = await collectPhotos(sb, f, "locations");
    if (typeof photos === "string") return photos;
    const row = {
      name, slug: str(f, "slug") || slugify(name), tagline: opt(f, "tagline"), address: opt(f, "address"), area: opt(f, "area"),
      map_url: opt(f, "map_url"), phone: opt(f, "phone"), whatsapp: opt(f, "whatsapp")?.replace(/\D/g, "") || null,
      food_info: opt(f, "food_info"), parking_info: opt(f, "parking_info"), hours, photos,
      status, default_capacity: capacity, adults_only: bool(f, "adults_only"), sort_order: int(f, "sort_order") ?? 0,
    };
    const { data, error } = id
      ? await sb.from("locations").update(row).eq("id", id).select("id").single()
      : await sb.from("locations").insert(row).select("id").single();
    if (error) return { error };
    const { error: e1 } = await sb.from("location_experiences").delete().eq("location_id", data.id).not("experience_id", "in", `(${exps.join(",") || "00000000-0000-0000-0000-000000000000"})`);
    if (e1) return { error: e1 };
    if (exps.length) {
      const { error: e2 } = await sb.from("location_experiences").upsert(offers.map((o) => ({ location_id: data.id, ...o })), { onConflict: "location_id,experience_id" });
      if (e2) return { error: e2 };
    }
  });
}

export async function saveSessionCapacity(_p: ActionResult, f: FormData) {
  const location = str(f, "location");
  const rows: { location_id: string; session_template_id: string; capacity: number }[] = [];
  const clear: string[] = [];
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("cap_")) continue;
    const tmpl = k.slice(4);
    const raw = String(v).trim();
    if (raw === "") { clear.push(tmpl); continue; }
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) return { ok: false, message: "Capacities must be whole numbers (0 closes that session)." };
    rows.push({ location_id: location, session_template_id: tmpl, capacity: n });
  }
  return adminAction({ success: "Session capacities saved.", tags: [T.availability, T.locations] }, async (sb) => {
    if (rows.length) {
      const { error } = await sb.from("session_capacity").upsert(rows);
      if (error) return { error };
    }
    if (clear.length) {
      const { error } = await sb.from("session_capacity").delete().eq("location_id", location).in("session_template_id", clear);
      if (error) return { error };
    }
  });
}

/** Weekly opening: checkboxes named open_<weekday>_<session id>; anything unticked is closed. */
export async function saveWeeklySchedule(_p: ActionResult, f: FormData) {
  const location = str(f, "location");
  const sessions = f.getAll("sessions").map(String);
  const closed: { weekday: number; session: string }[] = [];
  for (let weekday = 1; weekday <= 7; weekday++) {
    for (const session of sessions) if (!f.has(`open_${weekday}_${session}`)) closed.push({ weekday, session });
  }
  if (closed.length === sessions.length * 7 && sessions.length > 0) {
    return { ok: false, message: "That closes every day. To stop bookings at this location, set its status to Hidden or Coming soon instead." };
  }
  return adminAction({ success: "Weekly opening saved. Customers can only pick the days and sessions ticked here.", tags: [T.availability, T.locations] }, (sb) =>
    sb.rpc("save_weekly_schedule", { p_location: location, p_closed: closed }));
}

/** Close a day or a run of days, at this location or all of them. */
export async function addClosure(_p: ActionResult, f: FormData) {
  const from = str(f, "date");
  const to = str(f, "until") || from;
  if (!from) return { ok: false, message: "Choose a date to close." };
  if (to < from) return { ok: false, message: "The “until” date is before the first day." };
  return adminAction({ success: "Closed. No new bookings can be made then.", tags: [T.availability] }, async (sb) => {
    let locations = [str(f, "location")];
    if (bool(f, "all_locations")) {
      const { data, error } = await sb.from("locations").select("id");
      if (error) return { error };
      locations = (data ?? []).map((l) => l.id);
    }
    return sb.rpc("add_closures", { p_locations: locations, p_from: from, p_to: to, p_tmpl: opt(f, "session"), p_reason: opt(f, "reason") });
  });
}

/** Reopen one closure row, or a grouped run of them (ids comma-separated). */
export async function removeClosure(_p: ActionResult, f: FormData) {
  const ids = str(f, "id").split(",").filter(Boolean);
  return adminAction({ success: "Reopened.", tags: [T.availability] }, (sb) => sb.from("blocked_slots").delete().in("id", ids).is("enquiry_id", null));
}

/** Open on a date the weekly schedule normally closes (all sessions that day). */
export async function addOpenDate(_p: ActionResult, f: FormData) {
  if (!str(f, "date")) return { ok: false, message: "Choose the date to open." };
  return adminAction({ success: "Extra open day added.", tags: [T.availability] }, (sb, me) =>
    sb.from("location_open_dates").insert({ location_id: str(f, "location"), open_date: str(f, "date"), reason: opt(f, "reason"), created_by: me.userId }));
}

export async function removeOpenDate(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Extra open day removed.", tags: [T.availability] }, (sb) => sb.from("location_open_dates").delete().eq("id", str(f, "id")));
}

/* ---------------- Experiences (owner) ---------------- */
export async function saveExperience(_p: ActionResult, f: FormData) {
  const id = str(f, "id");
  const name = str(f, "name");
  const price = int(f, "price_per_person");
  const duration = int(f, "duration_min");
  const status = str(f, "status");
  if (!name) return { ok: false, message: "Give the experience a name." };
  if (bad(price) || (price !== null && price <= 0)) return { ok: false, message: "Price must be whole Naira above 0, or blank for “coming soon”." };
  if (status === "active" && price === null) return { ok: false, message: "Set a price before making an experience bookable." };
  return adminAction({ owner: true, success: "Experience saved.", tags: [T.experiences, T.availability, TAGS.experiences] }, async (sb) => {
    const photos = await collectPhotos(sb, f, "experiences");
    if (typeof photos === "string") return photos;
    const row = {
      name, slug: str(f, "slug") || slugify(name), short_desc: opt(f, "short_desc"), description: opt(f, "description"),
      price_per_person: price, duration_min: duration && !Number.isNaN(duration) ? duration : 150,
      inclusions: lines(f, "inclusions"), photos, status, sort_order: int(f, "sort_order") ?? 0,
    };
    return id ? sb.from("experiences").update(row).eq("id", id) : sb.from("experiences").insert(row);
  });
}

/* ---------------- Packages (owner) ---------------- */
export async function savePackage(_p: ActionResult, f: FormData) {
  const id = str(f, "id");
  const min = int(f, "min_guests"), max = int(f, "max_guests"), adj = int(f, "adjustment_percent");
  if (!str(f, "name")) return { ok: false, message: "Give the booking type a name." };
  if (!min || !max || bad(min) || bad(max) || max < min) return { ok: false, message: "Minimum and maximum guests must be whole numbers, max ≥ min." };
  if (bad(adj) || (adj ?? 0) < -90 || (adj ?? 0) > 100) return { ok: false, message: "Price adjustment must be between −90% and +100%." };
  const row = {
    name: str(f, "name"), code: str(f, "code") || slugify(str(f, "name")).replace(/-/g, "_"), tagline: opt(f, "tagline"),
    min_guests: min, max_guests: max, adjustment_percent: adj ?? 0, inclusions: lines(f, "inclusions"),
    active: bool(f, "active"), sort_order: int(f, "sort_order") ?? 0,
    // No experience ticked = every experience.
    experience_ids: f.getAll("experience_ids").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)),
  };
  return adminAction({ owner: true, success: "Booking type saved.", tags: [T.packages, T.availability] }, (sb) =>
    id ? sb.from("packages").update(row).eq("id", id) : sb.from("packages").insert(row));
}

/* ---------------- Add-ons (owner) ---------------- */
export async function saveAddon(_p: ActionResult, f: FormData) {
  const id = str(f, "id");
  const price = int(f, "price");
  const active = bool(f, "active");
  if (!str(f, "name")) return { ok: false, message: "Give the add-on a name." };
  if (bad(price) || (price !== null && price < 0)) return { ok: false, message: "Price must be whole Naira." };
  if (active && price === null) return { ok: false, message: "Set a price before offering this add-on." };
  const charged = str(f, "charged_per") === "guest" ? "guest" : "booking";
  const row = { name: str(f, "name"), description: opt(f, "description"), price, charged_per: charged, active, sort_order: int(f, "sort_order") ?? 0 };
  return adminAction({ owner: true, success: "Add-on saved.", tags: [T.addons] }, (sb) =>
    id ? sb.from("addons").update(row).eq("id", id) : sb.from("addons").insert(row));
}

/* ---------------- Events ---------------- */
export async function saveEvent(_p: ActionResult, f: FormData) {
  const id = str(f, "id");
  const title = str(f, "title");
  const price = int(f, "price_per_person"), cap = int(f, "capacity");
  if (!title || !str(f, "event_date") || !str(f, "location_id") || !str(f, "session_template_id") || !str(f, "experience_id"))
    return { ok: false, message: "Fill in title, date, location, session and experience." };
  if (bad(price) || bad(cap)) return { ok: false, message: "Price and capacity must be whole numbers (or blank to use the defaults)." };
  return adminAction({ success: "Event saved.", tags: [T.events, T.availability] }, async (sb) => {
    const photos = await collectPhotos(sb, f, "events");
    if (typeof photos === "string") return photos;
    const row = {
      title, slug: str(f, "slug") || slugify(`${title}-${str(f, "event_date")}`), description: opt(f, "description"), photos,
      location_id: str(f, "location_id"), experience_id: str(f, "experience_id"), event_date: str(f, "event_date"),
      session_template_id: str(f, "session_template_id"), price_per_person: price, capacity: cap, published: bool(f, "published"),
    };
    const res = id ? await sb.from("events").update(row).eq("id", id) : await sb.from("events").insert(row);
    if ((res.error as { code?: string } | null)?.code === "23503") return "That experience isn't offered at that location. Add it on the location first.";
    return res;
  });
}

export async function deleteEvent(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Event deleted.", tags: [T.events, T.availability] }, (sb) => sb.from("events").delete().eq("id", str(f, "id")));
}

/* ---------------- Gallery ---------------- */
export async function addGalleryItems(_p: ActionResult, f: FormData) {
  const category = str(f, "category");
  return adminAction({ success: "Added to the gallery.", tags: [T.gallery] }, async (sb) => {
    const urls = await uploadMedia(sb, f, "upload", "gallery");
    if (typeof urls === "string") return urls;
    const linked = lines(f, "urls");
    const all = [...urls, ...linked];
    if (!all.length) return "Choose files to upload or paste links.";
    return sb.from("gallery_items").insert(all.map((url, i) => ({
      url, kind: /\.(mp4|webm)(\?|$)/i.test(url) ? "video" : "image", category, caption: opt(f, "caption"),
      location_id: opt(f, "location_id"), sort_order: (int(f, "sort_order") ?? 0) + i, published: true,
    })));
  });
}

export async function saveGalleryItem(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Saved.", tags: [T.gallery] }, (sb) =>
    sb.from("gallery_items").update({ caption: opt(f, "caption"), category: str(f, "category"), location_id: opt(f, "location_id"), sort_order: int(f, "sort_order") ?? 0, published: bool(f, "published") }).eq("id", str(f, "id")));
}

export async function deleteGalleryItem(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Removed from the gallery.", tags: [T.gallery] }, (sb) => sb.from("gallery_items").delete().eq("id", str(f, "id")));
}

/* ---------------- FAQ ---------------- */
export async function saveFaq(_p: ActionResult, f: FormData) {
  const id = str(f, "id");
  if (!str(f, "question") || !str(f, "answer_md")) return { ok: false, message: "Write the question and the answer." };
  const row = { category: str(f, "category"), question: str(f, "question"), answer_md: str(f, "answer_md"), sort_order: int(f, "sort_order") ?? 0, published: bool(f, "published") };
  return adminAction({ success: "FAQ saved.", tags: [T.faq] }, (sb) => id ? sb.from("faq_items").update(row).eq("id", id) : sb.from("faq_items").insert(row));
}

export async function deleteFaq(_p: ActionResult, f: FormData) {
  return adminAction({ success: "FAQ deleted.", tags: [T.faq] }, (sb) => sb.from("faq_items").delete().eq("id", str(f, "id")));
}
