import "server-only";
import { headers } from "next/headers";
import { serviceClient } from "@/lib/supabase/admin";

export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/**
 * Fixed-window rate limit stored in Postgres. Returns true when allowed.
 * Fails open if the database is unreachable, so a limiter outage never blocks bookings.
 */
export async function allow(bucket: string, max: number, windowSeconds: number) {
  const ip = await clientIp();
  const { data, error } = await serviceClient().rpc("check_rate_limit", {
    p_key: `${bucket}:${ip}`,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("[rate-limit] check failed", error);
    return true;
  }
  return data === true;
}
