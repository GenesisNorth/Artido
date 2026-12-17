import "server-only";
import { dispatchSoon } from "@/lib/email/dispatch";
import { refresh, updateTag } from "next/cache";
import { serverClient } from "@/lib/supabase/server";
import { toAppError } from "@/lib/server/db-errors";
import { requireOwner, requireStaff, type StaffMember } from "@/lib/server/staff";
import { CATALOGUE_TAGS } from "@/lib/data/catalogue";
import { TAGS } from "@/lib/data/site";

export type ActionResult = { ok: boolean; message: string } | null;
type Sb = Awaited<ReturnType<typeof serverClient>>;

/**
 * Runs an admin mutation as the signed-in staff member (RLS applies),
 * maps database errors to friendly text, and refreshes the dashboard.
 * `tags` are public cache tags to expire, so the site shows the change.
 */
export async function adminAction(
  opts: { owner?: boolean; tags?: string[]; success: string },
  fn: (sb: Sb, me: StaffMember) => PromiseLike<{ error: unknown } | void | string>,
): Promise<ActionResult> {
  const me = opts.owner ? await requireOwner() : await requireStaff();
  const sb = await serverClient();
  try {
    const res = await fn(sb, me);
    if (typeof res === "string") return { ok: false, message: res };
    if (res && res.error) {
      const err = res.error as { code?: string; message?: string };
      if (err.code === "42501") return { ok: false, message: "You don't have permission to do that. Ask the owner." };
      if (err.code === "23505") return { ok: false, message: "That clashes with an existing record (it must be unique)." };
      if (err.code === "23503") return { ok: false, message: "That is still used elsewhere, so it can't be removed. Mark it inactive instead." };
      if (err.code === "23514") return { ok: false, message: "One of the values isn't allowed. Check the numbers and try again." };
      return { ok: false, message: toAppError(res.error).message };
    }
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect / notFound
    return { ok: false, message: toAppError(e).message };
  }
  for (const t of opts.tags ?? []) updateTag(t);
  dispatchSoon(); // staff actions often queue customer emails
  refresh();
  return { ok: true, message: opts.success };
}

export const ALL_CATALOGUE_TAGS = [...new Set([...Object.values(CATALOGUE_TAGS), ...Object.values(TAGS)])];

/* ------- FormData readers ------- */
export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const opt = (f: FormData, k: string) => str(f, k) || null;
export const int = (f: FormData, k: string) => {
  const v = str(f, k);
  if (v === "") return null;
  const n = Number(v.replace(/[,\s₦]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : NaN;
};
export const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
export const lines = (f: FormData, k: string) => str(f, k).split("\n").map((s) => s.trim()).filter(Boolean);
export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/* ------- Media uploads (public "media" bucket) ------- */
const MEDIA_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "video/mp4": "mp4", "video/webm": "webm" };
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;

/** Uploads every file in `field` and returns their public URLs, or an error message. */
export async function uploadMedia(sb: Sb, f: FormData, field: string, folder: string): Promise<string[] | string> {
  const files = f.getAll(field).filter((x): x is File => x instanceof File && x.size > 0);
  const urls: string[] = [];
  for (const file of files) {
    const ext = MEDIA_TYPES[file.type];
    if (!ext) return `${file.name}: use JPG, PNG, WebP, AVIF, MP4 or WebM.`;
    if (file.size > MEDIA_MAX_BYTES) return `${file.name} is over 5 MB. Compress it, or upload it to Supabase Storage directly and paste the link.`;
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from("media").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    if (error) return `Upload failed for ${file.name}. Try again.`;
    urls.push(sb.storage.from("media").getPublicUrl(path).data.publicUrl);
  }
  return urls;
}

/** Photo list from a textarea of URLs plus any newly uploaded files. */
export async function collectPhotos(sb: Sb, f: FormData, folder: string): Promise<string[] | string> {
  const uploaded = await uploadMedia(sb, f, "upload", folder);
  if (typeof uploaded === "string") return uploaded;
  return [...lines(f, "photos"), ...uploaded];
}
