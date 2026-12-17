"use client";

/**
 * Modern pickers. Each one still submits through a normal form field
 * (a named input), so server actions and GET filter forms work unchanged,
 * and each restores its default when the form is reset.
 */

import { useEffect, useRef, useState } from "react";
import { Popover, Select as RSelect } from "radix-ui";
import { DayPicker } from "react-day-picker";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ImagePlus, Minus, Plus, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Aria = {
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
};

/** The trigger look. Pass the page's input class (adminInput / inputClass) as className. */
const trigger =
  "flex items-center justify-between gap-2 text-left data-[state=open]:border-turquoise data-[state=open]:ring-4 data-[state=open]:ring-turquoise/15 disabled:cursor-not-allowed disabled:opacity-60";
const popover =
  "animate-pop z-50 rounded-2xl bg-white p-1.5 text-ink shadow-xl shadow-turquoise-ink/10 ring-1 ring-stone-200";

/**
 * Value state that follows a changing defaultValue prop, and goes back to the
 * *current* default when the form is reset (React resets forms after an action,
 * often in the same commit that brings new defaults, so the reset only bumps a
 * counter and the next render applies the default it has then).
 */
function useFormValue<T>(defaultValue: T, ref: React.RefObject<HTMLInputElement | null>) {
  const [value, setValue] = useState(defaultValue);
  const [prev, setPrev] = useState(defaultValue);
  const [resets, setResets] = useState(0);
  const [seen, setSeen] = useState(0);
  if (prev !== defaultValue || seen !== resets) {
    setPrev(defaultValue);
    setSeen(resets);
    setValue(defaultValue);
  }
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const h = () => setResets((n) => n + 1);
    form.addEventListener("reset", h);
    return () => form.removeEventListener("reset", h);
  }, [ref]);
  return [value, setValue] as const;
}

/** A hidden-but-real input that carries the value, the name and `required` validation. */
function Carrier({ inputRef, name, value, required, focus }: { inputRef: React.RefObject<HTMLInputElement | null>; name?: string; value: string; required?: boolean; focus: () => void }) {
  return (
    <input
      ref={inputRef}
      name={name}
      value={value}
      required={required}
      onChange={() => {}}
      onInvalid={focus}
      tabIndex={-1}
      aria-hidden
      className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
    />
  );
}

/* ------------------------------------------------------------------ Select */

export type Option = { value: string; label: React.ReactNode; disabled?: boolean };
const EMPTY = "__empty__";

export function Select({
  name,
  options,
  defaultValue,
  placeholder,
  required,
  disabled,
  className,
  onValueChange,
  ...aria
}: Aria & {
  name?: string;
  options: readonly Option[];
  defaultValue?: string | null;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  onValueChange?: (value: string) => void;
}) {
  // Like a native <select>: with no default and no placeholder, the first option is chosen.
  const initial = defaultValue ?? (placeholder ? "" : options.find((o) => !o.disabled)?.value ?? "");
  const ref = useRef<HTMLInputElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useFormValue(initial, ref);

  const enc = (v: string) => (v === "" ? EMPTY : v);
  const hasEmptyOption = options.some((o) => o.value === "");
  const shown = value === "" && !hasEmptyOption ? undefined : enc(value);

  return (
    <div className="relative">
      <RSelect.Root
        value={shown ?? ""}
        onValueChange={(v) => { const d = v === EMPTY ? "" : v; setValue(d); onValueChange?.(d); }}
        disabled={disabled}
      >
        <RSelect.Trigger ref={btn} className={cn(className, trigger)} {...aria}>
          <span className={cn("truncate", shown === undefined && "text-stone-400")}>
            <RSelect.Value placeholder={placeholder ?? "Choose…"} />
          </span>
          <RSelect.Icon><ChevronDown aria-hidden className="size-4 shrink-0 text-ink-soft" /></RSelect.Icon>
        </RSelect.Trigger>
        <RSelect.Portal>
          <RSelect.Content
            position="popper"
            sideOffset={6}
            className={cn(popover, "max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden")}
          >
            <RSelect.ScrollUpButton className="flex justify-center py-1 text-ink-soft"><ChevronDown className="size-4 rotate-180" /></RSelect.ScrollUpButton>
            <RSelect.Viewport>
              {options.map((o) => (
                <RSelect.Item
                  key={o.value}
                  value={enc(o.value)}
                  disabled={o.disabled}
                  className="relative flex cursor-pointer select-none items-center rounded-xl py-2 pl-8 pr-3 text-sm outline-none data-[disabled]:cursor-default data-[disabled]:opacity-40 data-[highlighted]:bg-turquoise-tint data-[highlighted]:text-turquoise-ink data-[state=checked]:font-semibold data-[state=checked]:text-turquoise-ink"
                >
                  <RSelect.ItemIndicator className="absolute left-2.5"><Check aria-hidden className="size-4 text-turquoise" /></RSelect.ItemIndicator>
                  <RSelect.ItemText>{o.label}</RSelect.ItemText>
                </RSelect.Item>
              ))}
            </RSelect.Viewport>
            <RSelect.ScrollDownButton className="flex justify-center py-1 text-ink-soft"><ChevronDown className="size-4" /></RSelect.ScrollDownButton>
          </RSelect.Content>
        </RSelect.Portal>
      </RSelect.Root>
      <Carrier inputRef={ref} name={name} value={value} required={required} focus={() => btn.current?.focus()} />
    </div>
  );
}

/* -------------------------------------------------------------- TimeSelect */

function timeLabel(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Times in 15-minute steps, shown as "3:00 PM", submitted as "15:00". */
export function TimeSelect({ defaultValue, from = 6, to = 23, ...rest }: Omit<React.ComponentProps<typeof Select>, "options"> & { from?: number; to?: number }) {
  const times: string[] = [];
  for (let h = from; h <= to; h++) for (const m of [0, 15, 30, 45]) times.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
  const d = defaultValue?.slice(0, 5);
  if (d && !times.includes(d)) {
    times.push(d);
    times.sort();
  }
  return <Select {...rest} defaultValue={d} placeholder={rest.placeholder ?? "Choose a time"} options={times.map((t) => ({ value: t, label: timeLabel(t) }))} />;
}

/* -------------------------------------------------------------- DatePicker */

const toDate = (s?: string | null) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return undefined;
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const pretty = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const dayClasses = {
  root: "relative p-2 text-sm",
  months: "relative",
  month_caption: "flex h-9 items-center justify-center",
  caption_label: "font-display text-base font-extrabold text-turquoise-ink",
  nav: "absolute inset-x-0 top-0 flex h-9 items-center justify-between px-0.5",
  button_previous: "grid size-8 place-items-center rounded-full text-turquoise-ink hover:bg-turquoise-tint disabled:opacity-30 disabled:hover:bg-transparent",
  button_next: "grid size-8 place-items-center rounded-full text-turquoise-ink hover:bg-turquoise-tint disabled:opacity-30 disabled:hover:bg-transparent",
  month_grid: "mt-2 border-collapse",
  weekdays: "",
  weekday: "size-9 text-xs font-bold uppercase text-ink-soft",
  week: "",
  day: "group size-9 p-0 text-center",
  day_button:
    "mx-auto grid size-9 place-items-center rounded-full text-sm transition-colors hover:bg-turquoise-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-turquoise disabled:pointer-events-none",
  selected: "[&>button]:bg-turquoise [&>button]:font-bold [&>button]:text-white [&>button:hover]:bg-turquoise-deep",
  today: "[&>button]:font-bold [&>button]:text-red-bright [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-red-bright/40",
  outside: "[&>button]:text-stone-300",
  disabled: "[&>button]:text-stone-300 [&>button]:line-through",
  hidden: "invisible",
};

export function DatePicker({
  name,
  defaultValue,
  min,
  max,
  required,
  disabled,
  className,
  placeholder = "Pick a date",
  onValueChange,
  ...aria
}: Aria & {
  name?: string;
  defaultValue?: string | null;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  onValueChange?: (value: string) => void;
}) {
  const initial = defaultValue?.slice(0, 10) ?? "";
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useFormValue(initial, ref);

  const selected = toDate(value);
  const minD = toDate(min);
  const maxD = toDate(max);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayOk = (!minD || today >= minD) && (!maxD || today <= maxD);
  const pick = (v: string) => { setValue(v); onValueChange?.(v); setOpen(false); btn.current?.focus(); };

  return (
    <div className="relative">
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger ref={btn} disabled={disabled} className={cn(className, trigger)} {...aria}>
          <span className={cn("truncate", !selected && "text-stone-400")}>{selected ? pretty(selected) : placeholder}</span>
          <CalendarDays aria-hidden className="size-4 shrink-0 text-turquoise" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="start" sideOffset={6} collisionPadding={8} className={popover}>
            <DayPicker
              mode="single"
              selected={selected}
              onSelect={(d) => d && pick(toIso(d))}
              defaultMonth={selected ?? (minD && minD > today ? minD : maxD && maxD < today ? maxD : today)}
              startMonth={minD}
              endMonth={maxD}
              disabled={[...(minD ? [{ before: minD }] : []), ...(maxD ? [{ after: maxD }] : [])]}
              weekStartsOn={1}
              showOutsideDays
              autoFocus
              classNames={dayClasses}
              components={{
                Chevron: ({ orientation }) => (orientation === "left" ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />),
              }}
            />
            <div className="flex items-center justify-between gap-2 border-t border-stone-100 px-2 pb-1 pt-2">
              <button type="button" disabled={!todayOk} onClick={() => pick(toIso(today))} className="rounded-full px-3 py-1 text-sm font-semibold text-turquoise-deep hover:bg-turquoise-tint disabled:opacity-40">
                Today
              </button>
              {!required && value && (
                <button type="button" onClick={() => pick("")} className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold text-ink-soft hover:bg-stone-100">
                  <X aria-hidden className="size-3.5" /> Clear
                </button>
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Carrier inputRef={ref} name={name} value={value} required={required} focus={() => btn.current?.focus()} />
    </div>
  );
}

/* ------------------------------------------------------------ NumberInput */

/** A number field with − / + buttons. All other props go to the <input>. */
export function NumberInput({ className, onChange, size = "sm", ...rest }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> & { size?: "sm" | "lg" }) {
  const ref = useRef<HTMLInputElement>(null);
  const step = (up: boolean) => {
    const el = ref.current;
    if (!el || el.disabled) return;
    try { if (up) el.stepUp(); else el.stepDown(); } catch { /* empty value with no min */ }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
  };
  const btnCls = "grid w-10 shrink-0 place-items-center text-ink-soft transition-colors hover:bg-turquoise-tint hover:text-turquoise-ink disabled:opacity-40";
  return (
    <div className={cn(className, "flex items-stretch overflow-hidden px-0 py-0 focus-within:border-turquoise focus-within:ring-4 focus-within:ring-turquoise/15")}>
      <button type="button" tabIndex={-1} aria-label="Decrease" onClick={() => step(false)} disabled={rest.disabled} className={btnCls}><Minus aria-hidden className="size-3.5" /></button>
      <input ref={ref} type="number" inputMode="numeric" onChange={onChange} {...rest} className={cn("no-spin w-full min-w-0 border-x border-stone-200 bg-transparent text-center tabular-nums outline-none", size === "lg" ? "py-3" : "py-2")} />
      <button type="button" tabIndex={-1} aria-label="Increase" onClick={() => step(true)} disabled={rest.disabled} className={btnCls}><Plus aria-hidden className="size-3.5" /></button>
    </div>
  );
}

/* --------------------------------------------------------------- FileDrop */

const NO_FILES: { name: string; size: number; url?: string }[] = [];

export function FileDrop({ name, accept, multiple, id, label = "Drop files here or click to choose", hint, required, className, "aria-label": ariaLabel }: {
  name: string;
  accept?: string;
  multiple?: boolean;
  id?: string;
  label?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useFormValue<{ name: string; size: number; url?: string }[]>(NO_FILES, ref);
  const [over, setOver] = useState(false);
  useEffect(() => () => files.forEach((f) => f.url && URL.revokeObjectURL(f.url)), [files]);

  return (
    <div className={className}>
      <div
        className={cn(
          "relative flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:border-turquoise focus-within:ring-4 focus-within:ring-turquoise/15",
          over ? "border-turquoise bg-turquoise-tint" : "border-stone-300 bg-stone-50 hover:border-turquoise hover:bg-turquoise-tint/50",
        )}
      >
        <ImagePlus aria-hidden className="size-6 text-turquoise" />
        <p className="text-sm font-semibold text-turquoise-ink">{label}</p>
        {hint && <p className="text-xs text-ink-soft">{hint}</p>}
        <input
          ref={ref}
          id={id}
          type="file"
          name={name}
          accept={accept}
          multiple={multiple}
          required={required}
          aria-label={ariaLabel ?? label}
          onDragEnter={() => setOver(true)}
          onDragLeave={() => setOver(false)}
          onDrop={() => setOver(false)}
          onChange={(e) => setFiles(Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: f.size, url: f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined })))}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </div>
      {files.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {files.map((f) => (
            <li key={f.name} className="flex items-center gap-2 rounded-xl bg-white py-1 pl-1 pr-3 text-xs ring-1 ring-stone-200">
              {f.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.url} alt="" className="size-8 rounded-lg object-cover" />
              ) : (
                <span className="grid size-8 place-items-center rounded-lg bg-turquoise-tint text-[10px] font-bold uppercase text-turquoise-ink">{f.name.split(".").pop()}</span>
              )}
              <span className="max-w-40 truncate font-semibold">{f.name}</span>
              <span className="text-ink-soft">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

