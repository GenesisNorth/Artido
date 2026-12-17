import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { serviceClient } from "@/lib/supabase/admin";
import { dispatchNotifications } from "@/lib/email/dispatch";

export const maxDuration = 60;

/**
 * Called by Vercel Cron (or any scheduler) with `Authorization: Bearer $CRON_SECRET`.
 * 1. releases expired holds (also done by pg_cron; harmless to repeat),
 * 2. queues due reminders (deduplicated),
 * 3. sends everything queued, including retries.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  const sb = serviceClient();
  const [{ data: expired, error: e1 }, { data: reminders, error: e2 }] = await Promise.all([
    sb.rpc("expire_holds"),
    sb.rpc("queue_reminders"),
  ]);
  if (e1) console.error("[cron] expire_holds failed", e1);
  if (e2) console.error("[cron] queue_reminders failed", e2);

  const sent = await dispatchNotifications({ maxBatches: 8 });
  return NextResponse.json({ expired, reminders_queued: reminders, ...sent }, { headers: { "cache-control": "no-store" } });
}
