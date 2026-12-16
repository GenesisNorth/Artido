"use server";

import { adminAction, bool, opt, str, type ActionResult } from "@/lib/server/admin";

export async function saveCharacter(_p: ActionResult, f: FormData) {
  const row = { name: str(f, "name"), profession: str(f, "profession"), personality: str(f, "personality"), mission: str(f, "mission"), active: bool(f, "active") };
  if (!row.name || !row.profession || !row.personality || !row.mission) return { ok: false, message: "Fill in name, profession, personality and mission." };
  const id = str(f, "id");
  return adminAction({ success: id ? "Character saved." : "Character added." }, (sb) =>
    id ? sb.from("characters").update(row).eq("id", id) : sb.from("characters").insert(row));
}

export async function saveSet(_p: ActionResult, f: FormData) {
  const id = str(f, "id");
  const name = str(f, "name");
  if (!name) return { ok: false, message: "Give the set a name." };
  const members = f.getAll("members").map(String);
  return adminAction({ success: "Set saved." }, async (sb) => {
    let setId = id;
    if (id) {
      const { error } = await sb.from("character_sets").update({ name, description: opt(f, "description") }).eq("id", id);
      if (error) return { error };
    } else {
      const { data, error } = await sb.from("character_sets").insert({ name, description: opt(f, "description") }).select("id").single();
      if (error) return { error };
      setId = data.id;
    }
    const { error: delErr } = await sb.from("character_set_items").delete().eq("set_id", setId);
    if (delErr) return { error: delErr };
    if (members.length) {
      const { error } = await sb.from("character_set_items").insert(members.map((character_id) => ({ set_id: setId, character_id })));
      if (error) return { error };
    }
  });
}

export async function deleteSet(_p: ActionResult, f: FormData) {
  return adminAction({ success: "Set deleted." }, (sb) => sb.from("character_sets").delete().eq("id", str(f, "id")));
}
