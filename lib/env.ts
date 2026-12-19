import { z } from "zod";

/**
 * Environment access. Missing integrations return null rather than throwing,
 * so the site can show an honest "not connected" state instead of crashing
 * or pretending things work.
 */

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
});

export function publicSupabaseEnv() {
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  return parsed.success
    ? { url: parsed.data.NEXT_PUBLIC_SUPABASE_URL, anonKey: parsed.data.NEXT_PUBLIC_SUPABASE_ANON_KEY }
    : null;
}

/**
 * The site's public origin, e.g. "https://artidostudio.com". Forgiving about
 * how it was typed into the host's settings: "artidostudio.com",
 * "https://artidostudio.com/" and quoted values all work. Never throws, so a
 * typo can't break the build.
 */
export function siteUrl() {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/^["']|["']$/g, "");
  if (!raw) return "http://localhost:3000";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return "http://localhost:3000";
  }
}
