import { cacheLife, cacheTag } from "next/cache";
import { publicClient } from "@/lib/supabase/public";
import { FALLBACK_SETTINGS, type PublicSettings } from "@/lib/contact";

/** Cache tags. Admin mutations call revalidateTag() with these. */
export const TAGS = {
  settings: "settings",
  locations: "locations",
  experiences: "experiences",
} as const;

export type FooterLocation = {
  name: string;
  slug: string;
  address: string | null;
  status: "active" | "coming_soon";
};

export async function getPublicSettings(): Promise<{ settings: PublicSettings; connected: boolean }> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.settings);

  const sb = publicClient();
  if (!sb) {
    cacheLife("minutes");
    return { settings: FALLBACK_SETTINGS, connected: false };
  }

  const { data, error } = await sb.rpc("get_public_settings");
  if (error || !data) {
    console.error("get_public_settings failed", error);
    cacheLife("minutes");
    return { settings: FALLBACK_SETTINGS, connected: false };
  }
  // Empty fields in the database fall back to the supplied defaults.
  const saved = Object.fromEntries(Object.entries(data as PublicSettings).filter(([, v]) => v !== null && v !== ""));
  return { settings: { ...FALLBACK_SETTINGS, ...saved } as PublicSettings, connected: true };
}

export async function getFooterLocations(): Promise<FooterLocation[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.locations);

  const sb = publicClient();
  if (!sb) {
    cacheLife("minutes");
    return [];
  }

  const { data, error } = await sb
    .from("locations")
    .select("name, slug, address, status")
    .in("status", ["active", "coming_soon"])
    .order("sort_order");
  if (error) {
    console.error("locations query failed", error);
    cacheLife("minutes");
    return [];
  }
  return data as FooterLocation[];
}
