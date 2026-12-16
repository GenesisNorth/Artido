"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/cn";
import { buttonClass } from "@/components/ui/button";

export type ActionResult = { ok: boolean; message: string } | null; // mirrors lib/server/admin.ts
type Action = (prev: ActionResult, form: FormData) => Promise<ActionResult>;

/** A form bound to a server action that shows the result inline. */
export function ActionForm({
  action,
  className,
  children,
  confirm,
}: {
  action: Action;
  className?: string;
  children: React.ReactNode;
  confirm?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className={className}
    >
      {children}
      {state && (
        <p role={state.ok ? "status" : "alert"} className={cn("mt-2 text-sm font-semibold", state.ok ? "text-emerald-700" : "text-red-bright")}>
          {state.message}
        </p>
      )}
    </form>
  );
}

export function SubmitButton({
  children,
  variant = "solid",
  size = "sm",
  className,
  name,
  value,
}: {
  children: React.ReactNode;
  variant?: "solid" | "ghost" | "light" | "danger";
  size?: "sm" | "md";
  className?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  const v = variant === "danger" ? cn(buttonClass("ghost", size), "border-2 border-red-bright text-red-bright hover:bg-red-50") : variant === "ghost" ? cn(buttonClass("ghost", size), "ring-2 ring-inset ring-turquoise") : buttonClass(variant, size);
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={cn(v, "normal-case tracking-normal", className)}>
      {pending ? "Working…" : children}
    </button>
  );
}
