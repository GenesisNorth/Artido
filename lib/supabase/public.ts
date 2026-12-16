import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicSupabaseEnv } from "@/lib/env";

/**
 * Anonymous, cookie-free client for public catalogue reads. Safe to use inside
 * `"use cache"` functions (it never touches request data). RLS limits it to
 * active, published rows. Returns null when Supabase is not configured yet.
 */
export function publicClient(): SupabaseClient | null {
  const env = publicSupabaseEnv();
  if (!env) return null;
  return createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
