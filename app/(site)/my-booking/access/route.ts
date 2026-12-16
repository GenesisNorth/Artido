import { NextResponse, type NextRequest } from "next/server";
import { serviceClient } from "@/lib/supabase/admin";
import { grantAccess } from "@/lib/server/booking-access";

/** Emailed links: /my-booking/access?ref=AIDO-XXXXX&t=<token> → sets the access cookie. */
export async function GET(req: NextRequest) {
  const ref = (req.nextUrl.searchParams.get("ref") ?? "").toUpperCase();
  const token = req.nextUrl.searchParams.get("t") ?? "";
  if (/^AIDO-[A-Z2-9]{5}$/.test(ref) && token.length >= 32) {
    const { data } = await serviceClient().rpc("resolve_booking_access", { p_reference: ref, p_token: token, p_email: null });
    if (data) {
      await grantAccess(ref, data as string);
      return NextResponse.redirect(new URL(`/my-booking/${ref}`, req.url));
    }
  }
  return NextResponse.redirect(new URL(`/my-booking?ref=${encodeURIComponent(ref)}`, req.url));
}
