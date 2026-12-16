"use server";

import { adminAction, int, str, type ActionResult } from "@/lib/server/admin";

export async function dealCharacters(_p: ActionResult, f: FormData) {
  const count = int(f, "count");
  if (!count || Number.isNaN(count)) return { ok: false, message: "Enter how many cards to deal." };
  return adminAction({ success: `Dealt ${count} characters. Print the cards below.` }, (sb) =>
    sb.rpc("deal_characters", { p_location: str(f, "location"), p_date: str(f, "date"), p_tmpl: str(f, "session"), p_set: str(f, "set"), p_count: count }));
}

/** Swap one dealt card for a character not already in this session. */
export async function swapCharacter(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Card swapped." }, (sb) =>
    sb.from("session_characters").update({ character_id: str(f, "character") }).eq("id", str(f, "id")));
}

export async function clearCharacters(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Cards cleared for this session." }, (sb) =>
    sb.from("session_characters").delete().eq("location_id", str(f, "location")).eq("session_date", str(f, "date")).eq("session_template_id", str(f, "session")));
}
