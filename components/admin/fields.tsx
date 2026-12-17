import { adminInput, Label } from "@/components/admin/ui";
import { useId } from "react";
import { cn } from "@/lib/cn";
import { DatePicker, FileDrop, NumberInput, Select, TimeSelect, type Option } from "@/components/ui/pickers";

type Base = { name: string; label: string; className?: string; hint?: string; id?: string };

/** Text input. type="date" | "time" | "number" get the modern pickers. */
export function TextField({ name, label, className, hint, id, ...rest }: Base & React.InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const fid = id ?? auto;
  const dv = rest.defaultValue == null ? undefined : String(rest.defaultValue);
  let control: React.ReactNode;
  if (rest.type === "date") {
    control = <DatePicker id={fid} name={name} defaultValue={dv} min={rest.min as string} max={rest.max as string} required={rest.required} disabled={rest.disabled} className={adminInput} />;
  } else if (rest.type === "time") {
    control = <TimeSelect id={fid} name={name} defaultValue={dv} required={rest.required} disabled={rest.disabled} className={adminInput} />;
  } else if (rest.type === "number") {
    const { type: _t, size: _s, ...num } = rest;
    void _t; void _s;
    control = <NumberInput id={fid} name={name} {...num} className={adminInput} />;
  } else {
    control = <input id={fid} name={name} className={adminInput} {...rest} />;
  }
  return (
    <div className={className}>
      <Label htmlFor={fid}>{label}</Label>
      {control}
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}

export function AreaField({ name, label, className, hint, id, ...rest }: Base & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={className}>
      <Label htmlFor={fid}>{label}</Label>
      <textarea id={fid} name={name} rows={rest.rows ?? 3} className={adminInput} {...rest} />
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}

export function SelectField({ name, label, className, options, hint, id, defaultValue, required, disabled, placeholder }: Base & {
  options: readonly Option[];
  defaultValue?: string | null;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={className}>
      <Label htmlFor={fid}>{label}</Label>
      <Select id={fid} name={name} options={options} defaultValue={defaultValue} required={required} disabled={disabled} placeholder={placeholder} className={adminInput} />
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}

/** An on/off switch (a native checkbox underneath, so forms submit "on" as before). */
export function Check({ name, label, defaultChecked, className }: { name: string; label: string; defaultChecked?: boolean; className?: string }) {
  return (
    <label className={cn("inline-flex cursor-pointer select-none items-center gap-2.5 text-sm font-semibold", className)}>
      <input type="checkbox" role="switch" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full bg-stone-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-turquoise peer-checked:after:translate-x-5 peer-focus-visible:ring-4 peer-focus-visible:ring-turquoise/25"
      />
      {label}
    </label>
  );
}

/** Existing photo URLs (one per line) plus a drop zone for new ones. */
export function PhotosField({ photos, className, accept = "image/jpeg,image/png,image/webp,image/avif" }: { photos?: string[]; className?: string; accept?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      {photos && photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={p} alt="" className="size-16 rounded-lg object-cover ring-1 ring-stone-200" />
          ))}
        </div>
      )}
      <AreaField name="photos" label="Photo links (one per line, first is the cover)" defaultValue={(photos ?? []).join("\n")} rows={2} />
      <div>
        <Label>Upload photos</Label>
        <FileDrop name="upload" aria-label="Upload photos" multiple accept={accept} label="Drop photos here or click to choose" hint="JPG, PNG, WebP or AVIF, max 5 MB each" />
      </div>
    </div>
  );
}

export const STATUS_OPTIONS = [
  { value: "active", label: "Active (bookable)" },
  { value: "coming_soon", label: "Coming soon (shown, not bookable)" },
  { value: "inactive", label: "Hidden" },
];
