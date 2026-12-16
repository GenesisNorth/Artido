import { adminInput, Label } from "@/components/admin/ui";
import { useId } from "react";
import { cn } from "@/lib/cn";

type Base = { name: string; label: string; className?: string; hint?: string; id?: string };

export function TextField({ name, label, className, hint, id, ...rest }: Base & React.InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={className}>
      <Label htmlFor={fid}>{label}</Label>
      <input id={fid} name={name} className={adminInput} {...rest} />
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

export function SelectField({ name, label, className, options, hint, id, ...rest }: Base & { options: { value: string; label: string }[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={className}>
      <Label htmlFor={fid}>{label}</Label>
      <select id={fid} name={name} className={adminInput} {...rest}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}

export function Check({ name, label, defaultChecked, className }: { name: string; label: string; defaultChecked?: boolean; className?: string }) {
  return <label className={cn("flex items-center gap-2 text-sm", className)}><input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4 accent-turquoise" /> {label}</label>;
}

/** Existing photo URLs (one per line) plus a file picker for new ones. */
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
        <Label>Upload photos (max 5 MB each)</Label>
        <input type="file" name="upload" aria-label="Upload photos" multiple accept={accept} className="block text-sm file:mr-3 file:rounded-full file:border-0 file:bg-turquoise-tint file:px-4 file:py-2 file:font-semibold" />
      </div>
    </div>
  );
}

export const STATUS_OPTIONS = [
  { value: "active", label: "Active (bookable)" },
  { value: "coming_soon", label: "Coming soon (shown, not bookable)" },
  { value: "inactive", label: "Hidden" },
];
