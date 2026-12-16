import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicSupabaseEnv } from "@/lib/env";

/**
 * Service-role client. Bypasses RLS, so use it ONLY in server code that calls
 * the booking functions on behalf of customers, after validating input.
 * The key never reaches the browser (`server-only` fails the build if it would).
 */
export function serviceClient() {
  const env = publicSupabaseEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env || !key) {
    throw new Error("Supabase service role is not configured: set SUPABASE_SERVICE_ROLE_KEY.");
  }
  return createClient(env.url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
