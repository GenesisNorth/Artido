import type { Metadata } from "next";
import { BookingStatus } from "@/components/booking/booking-status";
import { LookupForm } from "@/components/booking/lookup-form";
import { accessibleBookingId, loadCustomerBooking } from "@/lib/server/booking-access";
import { getPublicSettings } from "@/lib/data/site";
import { siteUrl } from "@/lib/env";

export const metadata: Metadata = { title: "My booking", robots: { index: false } };

export default async function BookingPage({ params }: PageProps<"/my-booking/[ref]">) {
  const { ref } = await params;
  const reference = decodeURIComponent(ref).toUpperCase();
  const id = await accessibleBookingId(reference);
  const booking = id ? await loadCustomerBooking(id) : null;
  const { settings } = await getPublicSettings();

  return (
    <div className="bg-cream">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:py-14">
        <p className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-red">My booking</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold uppercase text-turquoise-ink sm:text-5xl">{reference}</h1>
        <div className="mt-8">
          {booking ? (
            <BookingStatus b={booking} siteUrl={siteUrl()} teamWhatsapp={settings.whatsapp} />
          ) : (
            <div className="max-w-xl space-y-4">
              <p className="text-lg text-ink-soft">To see this booking, confirm the email address you booked with.</p>
              <LookupForm defaultRef={reference} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
