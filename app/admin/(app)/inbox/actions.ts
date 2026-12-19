"use server";

import { adminAction, str } from "@/lib/server/admin";

/** Marks a contact message handled, or reopens it. */
export async function setMessageStatus(f: FormData): Promise<void> {
  const id = str(f, "id");
  const status = str(f, "status") === "handled" ? "handled" : "new";
  await adminAction({ success: status === "handled" ? "Marked as handled." : "Moved back to new." }, (sb) =>
    sb.rpc("set_contact_message_status", { p_id: id, p_status: status }),
  );
}
