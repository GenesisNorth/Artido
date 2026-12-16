"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PartyPopper } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { CheckboxPill, Field, FormMessage, inputClass } from "@/components/ui/form";
import { AGE_RANGES, ALLERGIES, DIETARY } from "@/lib/format";
import { registerGuest, type RegisterState } from "@/app/(site)/register/actions";
import { cn } from "@/lib/cn";

export function RegisterForm({ code, deadlinePassed, teamWhatsappHref }: { code: string; deadlinePassed: boolean; teamWhatsappHref: string | null }) {
  const params = useSearchParams();
  const [state, action, pending] = useActionState<RegisterState, FormData>(registerGuest.bind(null, code), { status: "idle" });
  const [cleared, setCleared] = useState<Set<string>>(new Set());
  const [age, setAge] = useState<string>("");

  if (state.status === "done") {
    return (
      <div className="space-y-5 rounded-[var(--radius-card)] bg-white p-8 text-center">
        <PartyPopper aria-hidden className="mx-auto size-14 text-turquoise" />
        <h2 className="font-display text-4xl font-extrabold uppercase text-turquoise-ink">You&apos;re on the list{state.name ? `, ${state.name}` : ""}!</h2>
        <p className="mx-auto max-w-md text-lg">
          Your number and your character will be revealed at the studio. Arrive 10 minutes early.
        </p>
        <p className="text-ink-soft">{state.registered} of {state.guests} guests registered. We&apos;ve emailed you a confirmation.</p>
        {state.afterDeadline && (
          <FormMessage tone="info">
            The registration deadline has passed, so please also message the team about any allergies.
            {teamWhatsappHref && <> <a href={teamWhatsappHref} target="_blank" rel="noopener" className="font-bold underline">WhatsApp us</a>.</>}
          </FormMessage>
        )}
        <Link href="/" className={buttonClass("ghost", "md")}>Back to Art I Do</Link>
      </div>
    );
  }

  const err = (k: string) => (state.status === "error" && !cleared.has(k) ? state.fieldErrors?.[k] : undefined);
  const val = (k: string) => (state.status === "error" ? (state.values?.[k] as string | undefined) : undefined);
  const prevList = (k: string) => (state.status === "error" ? ((state.values?.[k] as string[]) ?? []) : []);
  const clear = (k: string) => () => setCleared((s) => new Set(s).add(k));

  return (
    <form action={(fd) => { setCleared(new Set()); action(fd); }} noValidate className="space-y-6 rounded-[var(--radius-card)] bg-white p-6 sm:p-8">
      {deadlinePassed && (
        <FormMessage tone="info">
          The registration deadline has passed. You can still register, but please also message the team about any allergies.
        </FormMessage>
      )}
      {state.status === "error" && <FormMessage>{state.message}</FormMessage>}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Your real name" htmlFor="full_name" required error={err("full_name")}>
          <input id="full_name" name="full_name" autoComplete="name" defaultValue={val("full_name") ?? params.get("name") ?? ""}
            aria-invalid={err("full_name") ? true : undefined} onChange={clear("full_name")} className={inputClass} />
        </Field>
        <Field label="Nickname" htmlFor="nickname" hint="What should we call you?">
          <input id="nickname" name="nickname" defaultValue={val("nickname")} className={inputClass} />
        </Field>
        <Field label="Email address" htmlFor="email" required error={err("email")} className="sm:col-span-2">
          <input id="email" name="email" type="email" inputMode="email" autoComplete="email" defaultValue={val("email") ?? params.get("email") ?? ""}
            aria-invalid={err("email") ? true : undefined} onChange={clear("email")} className={inputClass} />
        </Field>
      </div>

      <fieldset>
        <legend className="font-semibold">Age range <span className="text-red-bright">*</span></legend>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup">
          {AGE_RANGES.map((a) => (
            <label key={a.value} className="cursor-pointer">
              <input type="radio" name="age_range" value={a.value} className="peer sr-only"
                defaultChecked={val("age_range") === a.value} onChange={() => { setAge(a.value); clear("age_range")(); }} />
              <span className={cn("block rounded-full border-2 px-5 py-2.5 font-semibold peer-checked:border-turquoise peer-checked:bg-turquoise peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-red-bright", "border-stone-300")}>
                {a.label}
              </span>
            </label>
          ))}
        </div>
        {err("age_range") && <p className="mt-1.5 text-sm font-semibold text-red-bright" aria-live="polite">{err("age_range")}</p>}
        {age && age !== "18_plus" && <p className="mt-2 text-sm text-ink-soft">Under-18s are welcome at daytime sessions.</p>}
      </fieldset>

      <div className="space-y-4">
        <div>
          <p className="mb-2 font-semibold">Food allergies</p>
          <div className="flex flex-wrap gap-2">
            {ALLERGIES.map((a) => <CheckboxPill key={a.value} name="allergies" value={a.value} label={a.label} defaultChecked={prevList("allergies").includes(a.value)} />)}
          </div>
        </div>
        <div>
          <p className="mb-2 font-semibold">Dietary requirements</p>
          <div className="flex flex-wrap gap-2">
            {DIETARY.map((a) => <CheckboxPill key={a.value} name="dietary" value={a.value} label={a.label} defaultChecked={prevList("dietary").includes(a.value)} />)}
          </div>
        </div>
        <Field label="Anything else about allergies or diet?" htmlFor="allergy_notes">
          <textarea id="allergy_notes" name="allergy_notes" rows={2} defaultValue={val("allergy_notes")} className={inputClass} />
        </Field>
      </div>

      <button type="submit" disabled={pending} className={buttonClass("solid", "lg", "w-full")}>{pending ? "Registering…" : "Register me"}</button>
      <p className="text-center text-sm text-ink-soft">No payment needed: your organiser has already paid. You&apos;ll meet your character at the studio.</p>
    </form>
  );
}
