"use client";

import { useActionState, useState } from "react";
import { Upload } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Field, FormMessage, inputClass } from "@/components/ui/form";
import { submitProof, type ProofState } from "@/app/(site)/my-booking/actions";

export function ProofForm({ reference }: { reference: string }) {
  const [state, action, pending] = useActionState<ProofState, FormData>(submitProof.bind(null, reference), {});
  const [fileName, setFileName] = useState<string | null>(null);
  const [cleared, setCleared] = useState<Set<string>>(new Set());
  const err = (k: string) => (!cleared.has(k) ? state.fieldErrors?.[k] : undefined);

  return (
    <form action={(fd) => { setCleared(new Set()); action(fd); }} noValidate className="space-y-5">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Transfer reference" htmlFor="transfer_reference" required error={err("transfer_reference")}
        hint="The reference or session ID on your bank's transfer receipt.">
        <input id="transfer_reference" name="transfer_reference" autoComplete="off" className={inputClass}
          aria-invalid={err("transfer_reference") ? true : undefined}
          onChange={() => setCleared((s) => new Set(s).add("transfer_reference"))} />
      </Field>
      <Field label="Upload your receipt" htmlFor="receipt" required error={err("receipt")} hint="JPG, PNG or PDF, up to 5 MB.">
        <label htmlFor="receipt" className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-turquoise bg-turquoise-tint px-4 py-5 font-semibold text-turquoise-ink hover:bg-white">
          <Upload aria-hidden className="size-6" />
          <span className="truncate">{fileName ?? "Choose a screenshot or PDF"}</span>
        </label>
        <input id="receipt" name="receipt" type="file" accept="image/jpeg,image/png,application/pdf" className="sr-only"
          aria-invalid={err("receipt") ? true : undefined}
          onChange={(e) => { setFileName(e.target.files?.[0]?.name ?? null); setCleared((s) => new Set(s).add("receipt")); }} />
      </Field>
      <button type="submit" disabled={pending} className={buttonClass("solid", "lg", "w-full")}>
        {pending ? "Sending…" : "I've paid: send my proof"}
      </button>
      <p className="text-center text-sm text-ink-soft">Uploading your receipt doesn&apos;t confirm the booking. Our team checks the transfer first.</p>
    </form>
  );
}
