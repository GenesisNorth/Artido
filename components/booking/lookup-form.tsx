"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { buttonClass } from "@/components/ui/button";
import { Field, FormMessage, inputClass } from "@/components/ui/form";
import { lookupBooking, type LookupState } from "@/app/(site)/my-booking/actions";

export function LookupForm({ defaultRef }: { defaultRef?: string }) {
  const params = useSearchParams();
  const [state, action, pending] = useActionState<LookupState, FormData>(lookupBooking, {});
  return (
    <form action={action} noValidate className="space-y-5 rounded-[var(--radius-card)] bg-white p-6 sm:p-8">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Booking reference" htmlFor="reference" required hint="For example AIDO-7Q4K2. It's in your booking email.">
        <input id="reference" name="reference" autoCapitalize="characters" autoComplete="off"
          defaultValue={state.reference ?? defaultRef ?? params.get("ref") ?? ""}
          className={`${inputClass} font-mono uppercase tracking-wider`} />
      </Field>
      <Field label="Email address" htmlFor="email" required hint="The email you booked with.">
        <input id="email" name="email" type="email" inputMode="email" autoComplete="email" defaultValue={state.email} className={inputClass} />
      </Field>
      <button type="submit" disabled={pending} className={buttonClass("solid", "lg", "w-full")}>{pending ? "Checking…" : "Find my booking"}</button>
    </form>
  );
}
