import "server-only";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { createServerClient } from "@supabase/ssr";
import { publicSupabaseEnv } from "@/lib/env";

/**
 * Cookie-aware client for the admin dashboard: acts as the signed-in staff
 * member, so RLS applies. Must not be called inside `"use cache"`.
 */
export async function serverClient() {
  const env = publicSupabaseEnv();
  if (!env) throw new Error("Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  const cookieStore = await cookies();
  // The auth client reads the clock (token expiry); mark this as request-time IO.
  await io();
  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session instead.
        }
      },
    },
  });
}
