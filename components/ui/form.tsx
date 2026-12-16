import { cn } from "@/lib/cn";

/**
 * Form primitives. Errors are announced (aria-live) and tied to inputs with
 * aria-describedby. Large touch targets for phones.
 */

export const inputClass =
  "block w-full rounded-2xl border-2 border-stone-300 bg-white px-4 py-3 text-base text-ink placeholder:text-stone-400 " +
  "focus:border-turquoise focus:outline-none aria-invalid:border-red-bright aria-invalid:bg-red-50";

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  error?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block font-semibold text-ink">
        {label}
        {required ? <span className="text-red-bright"> *</span> : <span className="font-normal text-ink-soft"> (optional)</span>}
      </label>
      {hint && <p id={htmlFor ? `${htmlFor}-hint` : undefined} className="text-sm text-ink-soft">{hint}</p>}
      {children}
      <FieldError id={htmlFor ? `${htmlFor}-error` : undefined} error={error} />
    </div>
  );
}

export function FieldError({ error, id }: { error?: string; id?: string }) {
  return (
    <p id={id} aria-live="polite" className={cn("text-sm font-semibold text-red-bright", !error && "sr-only")}>
      {error ?? ""}
    </p>
  );
}

export function FormMessage({ tone = "error", children }: { tone?: "error" | "info" | "success"; children: React.ReactNode }) {
  const styles = {
    error: "border-red-bright bg-red-50 text-red",
    info: "border-turquoise bg-turquoise-tint text-turquoise-ink",
    success: "border-emerald-600 bg-emerald-50 text-emerald-900",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-2xl border-2 px-4 py-3 font-medium", styles)}>
      {children}
    </div>
  );
}

export function CheckboxPill({
  name,
  value,
  label,
  checked,
  onChange,
  defaultChecked,
}: {
  name: string;
  value: string;
  label: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <label className="relative inline-flex cursor-pointer select-none">
      <input
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        defaultChecked={defaultChecked}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        className="peer sr-only"
      />
      <span className="rounded-full border-2 border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-ink transition-colors peer-checked:border-turquoise peer-checked:bg-turquoise peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-red-bright">
        {label}
      </span>
    </label>
  );
}
