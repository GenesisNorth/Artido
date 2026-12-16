"use client";

import { useActionState } from "react";
import { buttonClass } from "@/components/ui/button";
import { Field, FormMessage, inputClass } from "@/components/ui/form";
import { enterCode, type CodeFormState } from "@/app/(site)/register/actions";

export function CodeForm() {
  const [state, action, pending] = useActionState<CodeFormState, FormData>(enterCode, {});
  return (
    <form action={action} noValidate className="space-y-5 rounded-[var(--radius-card)] bg-white p-6 sm:p-8">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Group code" htmlFor="code" required hint="Your organiser shared it with you, for example ART-7K92XQ.">
        <input id="code" name="code" defaultValue={state.code} autoCapitalize="characters" autoComplete="off" placeholder="ART-"
          className={`${inputClass} text-center font-mono text-2xl uppercase tracking-[0.2em]`} />
      </Field>
      <button type="submit" disabled={pending} className={buttonClass("solid", "lg", "w-full")}>{pending ? "Checking…" : "Continue"}</button>
    </form>
  );
}
