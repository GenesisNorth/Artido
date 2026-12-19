"use client";

import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { CheckboxPill, Field, FormMessage, inputClass } from "@/components/ui/form";
import { whatsappHref } from "@/lib/contact";
import { lagosToday } from "@/lib/format";
import { DatePicker, NumberInput, Select } from "@/components/ui/pickers";
import { submitEnquiry, type EnquiryState } from "./actions";

const EVENT_TYPES = [
  "Corporate team bonding", "Birthday", "Bridal shower or hen party", "Private party", "Networking event",
  "Brand activation", "Influencer event", "Family celebration", "University or student event", "Something else",
];
const ACTIVITIES = ["Figurine Painting", "Art I Do Universe icebreaker", "Pass the figurine", "Splatter Room (up to 5 guests)", "Custom creative activity"];
const BUDGETS = ["Under ₦250,000", "₦250,000 – ₦500,000", "₦500,000 – ₦1,000,000", "₦1,000,000 – ₦2,500,000", "Over ₦2,500,000", "Not sure yet"];
const TIMES = ["Morning", "Afternoon", "Evening", "Flexible"];

export function EnquiryForm({
  locations,
  whatsapp,
}: {
  locations: { id: string; slug: string; name: string }[];
  whatsapp: string | null;
}) {
  const params = useSearchParams();
  const preset = locations.find((l) => l.slug === params.get("location"))?.id ?? "";
  const presetGuests = params.get("guests") ?? "";
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, { status: "idle" });
  const [cleared, setCleared] = useState<Set<string>>(new Set());

  if (state.status === "success") {
    return (
      <div className="space-y-6 rounded-[var(--radius-card)] bg-white p-8 text-ink">
        <h2 className="font-display text-3xl font-extrabold uppercase text-turquoise-ink">Thank you{state.name ? `, ${state.name}` : ""}!</h2>
        <p className="text-lg">
          We&apos;ve received your enquiry and emailed you a copy. The Art I Do team will review it and come back
          to you with a quotation. Private events are never charged at an automatic price.
        </p>
        {whatsapp ? (
          <a href={whatsappHref(whatsapp, state.summary)} target="_blank" rel="noopener" className={buttonClass("solid", "lg")}>
            <MessageCircle aria-hidden className="size-5" /> Chat with us on WhatsApp
          </a>
        ) : (
          <p className="rounded-2xl bg-cream px-4 py-3 text-sm text-ink-soft">WhatsApp chat will be available once our number is live.</p>
        )}
      </div>
    );
  }

  const err = (k: string) => (state.status === "error" && !cleared.has(k) ? state.fieldErrors?.[k] : undefined);
  const v = (k: string) => (state.status === "error" ? (state.values?.[k] as string | undefined) : undefined);
  const clear = (k: string) => err(k) && setCleared((s) => new Set(s).add(k));
  const inputProps = (k: string) => ({
    id: k, name: k, defaultValue: v(k),
    "aria-invalid": err(k) ? true : undefined,
    "aria-describedby": `${k}-error`,
    onChange: () => clear(k),
    className: inputClass,
  });
  /** The same wiring for the custom pickers (they report changes through onValueChange). */
  const pick = (k: string) => {
    const { onChange: _c, defaultValue: _d, ...p } = inputProps(k);
    void _c; void _d;
    return { ...p, onValueChange: () => clear(k) };
  };

  return (
    <form
      action={(fd) => { setCleared(new Set()); action(fd); }}
      noValidate
      className="space-y-8 rounded-[var(--radius-card)] bg-white p-6 text-ink sm:p-8"
    >
      {state.status === "error" && <FormMessage>{state.message}</FormMessage>}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-4 font-display text-xl font-extrabold uppercase text-turquoise-ink">About you</legend>
        <Field label="Name" htmlFor="name" required error={err("name")}><input {...inputProps("name")} autoComplete="name" /></Field>
        <Field label="Company or organisation" htmlFor="company"><input {...inputProps("company")} autoComplete="organization" /></Field>
        <Field label="Email" htmlFor="email" required error={err("email")}><input {...inputProps("email")} type="email" autoComplete="email" inputMode="email" /></Field>
        <Field label="Telephone" htmlFor="phone" required error={err("phone")}><input {...inputProps("phone")} type="tel" autoComplete="tel" /></Field>
        <Field label="WhatsApp (if different)" htmlFor="whatsapp"><input {...inputProps("whatsapp")} type="tel" /></Field>
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-4 font-display text-xl font-extrabold uppercase text-turquoise-ink">Your event</legend>
        <Field label="Preferred location" htmlFor="preferred_location_id">
          <Select {...pick("preferred_location_id")} defaultValue={v("preferred_location_id") ?? preset}
            options={[{ value: "", label: "No preference" }, ...locations.map((l) => ({ value: l.id, label: l.name }))]} />
        </Field>
        <Field label="Type of event" htmlFor="event_type" required error={err("event_type")}>
          <Select {...pick("event_type")} defaultValue={v("event_type") ?? ""} placeholder="Choose one"
            options={EVENT_TYPES.map((t) => ({ value: t, label: t }))} />
        </Field>
        <Field label="Number of guests" htmlFor="guests" required error={err("guests")}>
          <NumberInput {...inputProps("guests")} size="lg" min={2} defaultValue={v("guests") ?? presetGuests} />
        </Field>
        <Field label="Preferred date" htmlFor="preferred_date"><DatePicker {...pick("preferred_date")} defaultValue={v("preferred_date")} min={lagosToday()} placeholder="Choose a date" /></Field>
        <Field label="Preferred time" htmlFor="preferred_time">
          <Select {...pick("preferred_time")} defaultValue={v("preferred_time") ?? ""}
            options={[{ value: "", label: "Any time" }, ...TIMES.map((t) => ({ value: t, label: t }))]} />
        </Field>
        <Field label="Event duration" htmlFor="duration" hint="For example: 2 hours, half day"><input {...inputProps("duration")} /></Field>
        <Field label="Budget range" htmlFor="budget_band" className="sm:col-span-2">
          <Select {...pick("budget_band")} defaultValue={v("budget_band") ?? ""} placeholder="Choose a range"
            options={BUDGETS.map((b) => ({ value: b, label: b }))} />
        </Field>
        <div className="space-y-2 sm:col-span-2">
          <p className="font-semibold">Preferred activities <span className="font-normal text-ink-soft">(optional)</span></p>
          <div className="flex flex-wrap gap-2">
            {ACTIVITIES.map((a) => <CheckboxPill key={a} name="activities" value={a} label={a} />)}
          </div>
        </div>
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="mb-4 font-display text-xl font-extrabold uppercase text-turquoise-ink">Details</legend>
        <Field label="Food and drink requirements, including allergies" htmlFor="food_requirements">
          <textarea {...inputProps("food_requirements")} rows={3} />
        </Field>
        <Field label="Additional information" htmlFor="additional_info" hint="Ages of guests, the occasion, your ideas">
          <textarea {...inputProps("additional_info")} rows={4} />
        </Field>
      </fieldset>

      <button type="submit" disabled={pending} className={buttonClass("solid", "lg", "w-full sm:w-auto")}>
        {pending ? "Sending…" : "Plan your private event"}
      </button>
    </form>
  );
}
