"use client";

import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, MessageCircle, Send } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Field, FormMessage, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/pickers";
import { CONTACT_TOPICS, whatsappHref } from "@/lib/contact";
import { sendMessage, type ContactState } from "./actions";

export function ContactForm({ whatsapp }: { whatsapp: string | null }) {
  const params = useSearchParams();
  const presetTopic = CONTACT_TOPICS.some((t) => t.value === params.get("topic")) ? params.get("topic")! : "";
  const presetRef = params.get("ref") ?? "";
  const [state, action, pending] = useActionState<ContactState, FormData>(sendMessage, { status: "idle" });
  const [cleared, setCleared] = useState<Set<string>>(new Set());
  const [topic, setTopic] = useState(presetTopic);

  if (state.status === "success") {
    return (
      <div className="flex h-full flex-col justify-center gap-5 rounded-[var(--radius-card)] bg-white p-8 text-ink shadow-[8px_8px_0_var(--color-red)] sm:p-10">
        <CheckCircle2 aria-hidden className="size-12 text-turquoise" />
        <h2 className="font-display text-3xl font-extrabold uppercase text-turquoise-ink">
          Message sent{state.name ? `, ${state.name}` : ""}!
        </h2>
        <p className="text-lg text-ink-soft">
          Thanks for getting in touch. We&apos;ll reply by email, usually within one working day.
        </p>
        {whatsapp && (
          <a
            href={whatsappHref(whatsapp, "Hi Art I Do! I've just sent you a message on the website.")}
            target="_blank"
            rel="noopener"
            className={buttonClass("solid", "md", "self-start")}
          >
            <MessageCircle aria-hidden className="size-5" /> Need us sooner? WhatsApp
          </a>
        )}
      </div>
    );
  }

  const err = (k: string) => (state.status === "error" && !cleared.has(k) ? state.fieldErrors?.[k] : undefined);
  const v = (k: string) => (state.status === "error" ? (state.values?.[k] as string | undefined) : undefined);
  const clear = (k: string) => err(k) && setCleared((s) => new Set(s).add(k));
  const inputProps = (k: string) => ({
    id: k,
    name: k,
    defaultValue: v(k),
    "aria-invalid": err(k) ? true : undefined,
    "aria-describedby": `${k}-error`,
    onChange: () => clear(k),
    className: inputClass,
  });
  // The chosen topic survives a failed submit because it lives in state.
  const currentTopic = topic;

  return (
    <form
      action={(fd) => { setCleared(new Set()); action(fd); }}
      noValidate
      className="space-y-5 rounded-[var(--radius-card)] bg-white p-6 text-ink shadow-[8px_8px_0_var(--color-red)] sm:p-8"
    >
      <div>
        <h2 className="font-display text-3xl font-extrabold uppercase text-turquoise-ink">Send us a message</h2>
        <p className="mt-2 text-ink-soft">We read every message and reply by email.</p>
      </div>

      {state.status === "error" && <FormMessage>{state.message}</FormMessage>}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" htmlFor="name" required error={err("name")}>
          <input {...inputProps("name")} autoComplete="name" />
        </Field>
        <Field label="Email" htmlFor="email" required error={err("email")}>
          <input {...inputProps("email")} type="email" autoComplete="email" inputMode="email" />
        </Field>
        <Field label="Phone" htmlFor="phone" error={err("phone")}>
          <input {...inputProps("phone")} type="tel" autoComplete="tel" />
        </Field>
        <Field label="What's it about?" htmlFor="topic" required error={err("topic")}>
          <Select
            id="topic"
            name="topic"
            defaultValue={currentTopic}
            placeholder="Choose one"
            className={inputClass}
            aria-invalid={err("topic") ? true : undefined}
            aria-describedby="topic-error"
            onValueChange={(t) => { setTopic(t); clear("topic"); }}
            options={CONTACT_TOPICS.map((t) => ({ value: t.value, label: t.label }))}
          />
        </Field>
        {currentTopic === "booking" && (
          <Field label="Booking reference" htmlFor="booking_reference" hint="It starts with AIDO-" className="sm:col-span-2">
            <input
              {...inputProps("booking_reference")}
              defaultValue={v("booking_reference") ?? presetRef}
              autoCapitalize="characters"
              placeholder="AIDO-XXXXX"
            />
          </Field>
        )}
        <Field label="Message" htmlFor="message" required error={err("message")} className="sm:col-span-2">
          <textarea {...inputProps("message")} rows={6} placeholder="How can we help?" />
        </Field>
      </div>

      <button type="submit" disabled={pending} className={buttonClass("solid", "lg", "w-full sm:w-auto")}>
        <Send aria-hidden className="size-5" />
        {pending ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
