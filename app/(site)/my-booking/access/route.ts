import { NextResponse, type NextRequest } from "next/server";
import { serviceClient } from "@/lib/supabase/admin";
import { grantAccess, verifyEmailLinkToken } from "@/lib/server/booking-access";

/** Emailed links: /my-booking/access?ref=AIDO-XXXXX&t=<token> → sets the access cookie. */
export async function GET(req: NextRequest) {
  const ref = (req.nextUrl.searchParams.get("ref") ?? "").toUpperCase();
  const token = req.nextUrl.searchParams.get("t") ?? "";
  if (/^AIDO-[A-Z2-9]{5}$/.test(ref) && token.length >= 32) {
    const sb = serviceClient();
    // 1. The one-time token from booking creation, or 2. a signed email link.
    const { data } = await sb.rpc("resolve_booking_access", { p_reference: ref, p_token: token, p_email: null });
    let id = (data as string | null) ?? null;
    if (!id) {
      const { data: row } = await sb.from("bookings").select("id").eq("reference", ref).maybeSingle();
      if (row && verifyEmailLinkToken(row.id, token)) id = row.id;
    }
    if (id) {
      await grantAccess(ref, id);
      return NextResponse.redirect(new URL(`/my-booking/${ref}`, req.url));
    }
  }
  return NextResponse.redirect(new URL(`/my-booking?ref=${encodeURIComponent(ref)}`, req.url));
}
