"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { buttonClass } from "@/components/ui/button";
import { Field, FormMessage, inputClass } from "@/components/ui/form";
import { signIn } from "./actions";

export function LoginForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState(signIn, {});
  const notStaff = params.get("error") === "not_staff";
  return (
    <form action={action} className="space-y-5">
      {(state.error || notStaff) && <FormMessage>{state.error ?? "This account doesn't have dashboard access."}</FormMessage>}
      <input type="hidden" name="next" value={params.get("next") ?? "/admin"} />
      <Field label="Email" htmlFor="email" required>
        <input id="email" name="email" type="email" autoComplete="username" className={inputClass} />
      </Field>
      <Field label="Password" htmlFor="password" required>
        <input id="password" name="password" type="password" autoComplete="current-password" className={inputClass} />
      </Field>
      <button type="submit" disabled={pending} className={buttonClass("solid", "lg", "w-full")}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
