"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, ChevronUp, Landmark, Minus, Plus, Users } from "lucide-react";
import { cn } from "@/lib/cn";
import { buttonClass } from "@/components/ui/button";
import { CheckboxPill, Field, FieldError, FormMessage, inputClass } from "@/components/ui/form";
import { ALLERGIES, DIETARY, addDays, dateLong, dateShort, naira } from "@/lib/format";
import { createBooking, fetchAvailability, type Slot } from "@/app/(site)/book/actions";
import { Calendar, dayStates } from "./calendar";
import { IdentityCard } from "@/components/site/identity-card";
import { EMPTY_STATE, bookableHere, packageFits, pricePerGuest, type FlowCatalogue, type FlowState } from "./types";

type StepKey = "studio" | "experience" | "group" | "date" | "details";
const STEP_LABEL: Record<StepKey, string> = {
  studio: "Studio",
  experience: "Experience",
  group: "Your group",
  date: "Date and session",
  details: "Details and payment",
};
const STORAGE_KEY = "aido-booking-v1";

export function BookingFlow({ catalogue }: { catalogue: FlowCatalogue }) {
  const router = useRouter();
  const params = useSearchParams();
  // Rendered only in the browser (useSearchParams inside Suspense on a static
  // page), so the initial state can read the URL and the saved draft directly.
  const [initial] = useState(() => initialState(catalogue, params));
  const [s, setS] = useState<FlowState>(initial.state);
  const [stepIndex, setStepIndex] = useState(initial.stepIndex);
  const [notice, setNotice] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const set = useCallback((patch: Partial<FlowState>) => setS((prev) => ({ ...prev, ...patch })), []);

  const location = catalogue.locations.find((l) => l.id === s.locationId) ?? null;
  const locExperiences = useMemo(
    () => bookableHere(catalogue.experiences, location),
    [location, catalogue.experiences],
  );
  const experience = catalogue.experiences.find((e) => e.id === s.experienceId) ?? null;
  const pkg = catalogue.packages.find((p) => p.id === s.packageId && packageFits(p, s.experienceId)) ?? null;
  const event = catalogue.events.find((e) => e.id === s.eventId) ?? null;

  const steps: StepKey[] = useMemo(
    () => ["studio", ...(locExperiences.length > 1 ? (["experience"] as const) : []), "group", "date", "details"],
    [locExperiences.length],
  );
  const step = steps[Math.min(stepIndex, steps.length - 1)];

  useEffect(() => {
    const { terms: _t, ...draft } = s;
    void _t;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  }, [s]);

  const goTo = (key: StepKey) => {
    setStepIndex(steps.indexOf(key));
    requestAnimationFrame(() => {
      headingRef.current?.focus();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  };
  const next = () => goTo(steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)]);
  const back = () => goTo(steps[Math.max(steps.indexOf(step) - 1, 0)]);

  // ---- pricing (display only; the server recomputes) ------------------------
  const offer = location && experience ? location.offers[experience.id] ?? null : null;
  const unit = event?.price_per_person ?? offer?.price ?? null;
  const ppg = unit != null && pkg ? pricePerGuest(unit, pkg.adjustment_percent) : unit;
  const guests = pkg ? (pkg.min_guests === pkg.max_guests ? pkg.min_guests : s.guests) : s.guests;
  const addonLines = catalogue.addons
    .filter((a) => s.addonIds.includes(a.id))
    .map((a) => ({ ...a, qty: a.charged_per === "guest" ? guests : 1, total: a.price * (a.charged_per === "guest" ? guests : 1) }));
  const subtotal = ppg != null ? ppg * guests : null;
  const addonTotal = addonLines.reduce((n, a) => n + a.total, 0);
  const total = subtotal != null ? subtotal + addonTotal : null;

  const summary = (
    <Summary
      catalogue={catalogue}
      s={s}
      guests={guests}
      ppg={ppg}
      subtotal={subtotal}
      addonLines={addonLines}
      total={total}
      eventTitle={event?.title ?? null}
    />
  );

  return (
    <div className="grid gap-8 pb-28 lg:grid-cols-[1fr_22rem] lg:pb-0">
      <div className="min-w-0">
        <Progress steps={steps} current={steps.indexOf(step)} onJump={(i) => i < steps.indexOf(step) && goTo(steps[i])} />

        <div className="mt-8">
          {steps.indexOf(step) > 0 && (
            <button type="button" onClick={back} className="mb-4 inline-flex items-center gap-1 font-semibold text-turquoise-deep hover:underline">
              <ArrowLeft aria-hidden className="size-4" /> Back
            </button>
          )}
          <h2 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-extrabold uppercase text-turquoise-ink outline-none sm:text-4xl">
            {stepTitle(step)}
          </h2>

          <div className="mt-6">
            {notice && step === "date" && <div className="mb-6"><FormMessage>{notice}</FormMessage></div>}
            {step === "studio" && (
              <StudioStep
                catalogue={catalogue}
                selected={s.locationId}
                onSelect={(id) => {
                  const loc = catalogue.locations.find((l) => l.id === id)!;
                  const offers = bookableHere(catalogue.experiences, loc);
                  set({
                    locationId: id,
                    experienceId: offers.length === 1 ? offers[0].id : null,
                    date: null, templateId: null, sessionLabel: null,
                    eventId: s.eventId && catalogue.events.find((e) => e.id === s.eventId)?.location_id === id ? s.eventId : null,
                  });
                  setStepIndex(1);
                  requestAnimationFrame(() => headingRef.current?.focus());
                }}
              />
            )}
            {step === "experience" && (
              <div className="grid gap-4 sm:grid-cols-2">
                {locExperiences.map((e) => (
                  <ChoiceCard key={e.id} selected={s.experienceId === e.id} onClick={() => { set({ experienceId: e.id }); next(); }}>
                    <span className="font-display text-2xl font-extrabold uppercase">{e.name}</span>
                    <span className="mt-2 block text-ink-soft">{e.short_desc}</span>
                    <span className="mt-3 block font-bold">{naira(location!.offers[e.id].price)} per person</span>
                    {location!.offers[e.id].maxCapacity != null && (
                      <span className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft"><Users aria-hidden className="size-4" /> Up to {location!.offers[e.id].maxCapacity} guests per session</span>
                    )}
                  </ChoiceCard>
                ))}
              </div>
            )}
            {step === "group" && (
              <GroupStep catalogue={catalogue} s={s} set={set} maxCapacity={offer?.maxCapacity ?? location?.maxCapacity ?? null} ppgFor={(adj) => (unit != null ? pricePerGuest(unit, adj) : null)} onNext={next} locationSlug={location?.slug ?? ""} adultsOnly={!!location?.adultsOnly} locationName={location?.name ?? ""} />
            )}
            {step === "date" && location && (
              <DateStep catalogue={catalogue} s={s} set={set} locationId={location.id} guests={guests} onNext={next} />
            )}
            {step === "details" && (
              <DetailsStep
                catalogue={catalogue}
                s={s}
                set={set}
                guests={guests}
                summary={summary}
                total={total}
                onChangeGroup={() => goTo("group")}
                onSlotProblem={(msg) => { setNotice(msg); set({ date: null, templateId: null, sessionLabel: null }); goTo("date"); }}
                onBooked={(ref) => {
                  sessionStorage.removeItem(STORAGE_KEY);
                  router.push(`/my-booking/${ref}`);
                }}
              />
            )}
          </div>
        </div>
      </div>

      <aside className="hidden lg:block">
        <div className="sticky top-28">{summary}</div>
      </aside>
      <MobileSummary total={total} guests={guests} s={s} catalogue={catalogue}>{summary}</MobileSummary>
    </div>
  );
}

function initialState(catalogue: FlowCatalogue, params: URLSearchParams): { state: FlowState; stepIndex: number } {
  if (typeof window === "undefined") return { state: EMPTY_STATE, stepIndex: 0 };
  const locSlug = params.get("location");
  const expSlug = params.get("experience");
  const evSlug = params.get("event");
  let next: FlowState = EMPTY_STATE;
  let startAt: StepKey = "studio";

  if (locSlug || expSlug || evSlug) {
    const ev = catalogue.events.find((e) => e.slug === evSlug);
    const wantedExp = catalogue.experiences.find((e) => e.slug === expSlug);
    const loc =
      catalogue.locations.find((l) => l.bookable && (l.slug === locSlug || l.id === ev?.location_id)) ??
      (wantedExp ? catalogue.locations.find((l) => l.bookable && l.offers[wantedExp.id] != null) : undefined);
    const exp = wantedExp ?? catalogue.experiences.find((e) => e.id === ev?.experience_id);
    if (loc) {
      const offers = bookableHere(catalogue.experiences, loc);
      next = {
        ...next,
        locationId: loc.id,
        experienceId: exp && loc.offers[exp.id] ? exp.id : offers.length === 1 ? offers[0].id : null,
        eventId: ev?.location_id === loc.id ? ev.id : null,
      };
      startAt = next.experienceId ? "group" : "experience";
    }
  } else {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) next = { ...EMPTY_STATE, ...JSON.parse(saved), terms: false };
    } catch {
      /* ignore corrupt drafts */
    }
  }
  const loc = catalogue.locations.find((l) => l.id === next.locationId && l.bookable);
  if (!loc) next = { ...next, locationId: null, experienceId: null };
  if (loc && next.experienceId && !loc.offers[next.experienceId]) next = { ...next, experienceId: null };
  const multi = bookableHere(catalogue.experiences, loc).length > 1;
  const order: StepKey[] = ["studio", ...(multi ? (["experience"] as const) : []), "group", "date", "details"];
  return { state: next, stepIndex: Math.max(0, order.indexOf(startAt)) };
}

function stepTitle(step: StepKey) {
  return {
    studio: "Choose your studio",
    experience: "Choose your experience",
    group: "Who's coming?",
    date: "Pick a date and session",
    details: "Your details and payment",
  }[step];
}

// ---------------------------------------------------------------------------
function Progress({ steps, current, onJump }: { steps: StepKey[]; current: number; onJump: (i: number) => void }) {
  return (
    <nav aria-label="Booking progress">
      <p className="mb-3 text-sm font-semibold text-ink-soft">Step {current + 1} of {steps.length}</p>
      <ol className="flex gap-1.5">
        {steps.map((k, i) => (
          <li key={k} className="flex-1">
            <button
              type="button"
              onClick={() => onJump(i)}
              disabled={i >= current}
              aria-current={i === current ? "step" : undefined}
              aria-label={`${i < current ? "Back to" : "Step"} ${i + 1}: ${STEP_LABEL[k]}`}
              className="group w-full text-left disabled:cursor-default"
            >
              <span className={cn("block h-2 rounded-full", i < current ? "bg-turquoise" : i === current ? "bg-red" : "bg-stone-200")} />
              <span className={cn("mt-2 hidden text-xs font-semibold md:block", i === current ? "text-ink" : "text-ink-soft", i < current && "group-hover:underline")}>
                {STEP_LABEL[k]}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function ChoiceCard({ selected, onClick, disabled, children }: { selected?: boolean; onClick?: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "relative w-full rounded-[var(--radius-card)] border-4 bg-white p-6 text-left text-ink transition-[border-color,transform]",
        selected ? "border-turquoise shadow-[6px_6px_0_var(--color-red)]" : "border-transparent hover:border-turquoise/40",
        disabled && "cursor-not-allowed opacity-60 hover:border-transparent",
      )}
    >
      {selected && <Check aria-hidden className="absolute right-5 top-5 size-6 rounded-full bg-turquoise p-1 text-white" />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
function StudioStep({ catalogue, selected, onSelect }: { catalogue: FlowCatalogue; selected: string | null; onSelect: (id: string) => void }) {
  const bookable = catalogue.locations.filter((l) => l.bookable);
  const soon = catalogue.locations.filter((l) => !l.bookable);
  if (bookable.length === 0) {
    return <FormMessage tone="info">Bookings open soon. In the meantime, message us on WhatsApp or send a private event enquiry.</FormMessage>;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {bookable.map((l) => (
        <ChoiceCard key={l.id} selected={selected === l.id} onClick={() => onSelect(l.id)}>
          <span className="font-display text-2xl font-extrabold uppercase leading-tight">{l.name}</span>
          <span className="mt-1 block text-sm text-ink-soft">{l.address}</span>
          <span className="mt-4 block text-sm">
            <strong>{bookableHere(catalogue.experiences, l).map((e) => e.name).join(", ")}</strong>
          </span>
          {l.maxCapacity && <span className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft"><Users aria-hidden className="size-4" /> Up to {l.maxCapacity} guests per session</span>}
        </ChoiceCard>
      ))}
      {soon.map((l) => (
        <ChoiceCard key={l.id} disabled>
          <span className="mb-2 inline-block rounded-full bg-red px-3 py-1 text-xs font-bold uppercase text-white">Coming soon</span>
          <span className="block font-display text-2xl font-extrabold uppercase leading-tight">{l.name}</span>
          <span className="mt-2 block text-sm text-ink-soft">
            {catalogue.experiences.filter((e) => l.experienceIds.includes(e.id)).map((e) => e.name).join(", ") || "Opening soon"}
          </span>
        </ChoiceCard>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
function GroupStep({
  catalogue, s, set, maxCapacity, ppgFor, onNext, locationSlug, adultsOnly, locationName,
}: {
  catalogue: FlowCatalogue;
  s: FlowState;
  set: (p: Partial<FlowState>) => void;
  maxCapacity: number | null;
  ppgFor: (adj: number) => number | null;
  onNext: () => void;
  locationSlug: string;
  adultsOnly: boolean;
  locationName: string;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Only the booking types this experience takes (e.g. The Squad is Splatter Room only).
  const packages = catalogue.packages.filter((p) => packageFits(p, s.experienceId));
  const pkg = packages.find((p) => p.id === s.packageId);
  // An 18+ venue: nobody under 18, so the question is answered already.
  useEffect(() => {
    if (adultsOnly && s.hasUnder18 !== false) set({ hasUnder18: false });
  }, [adultsOnly, s.hasUnder18, set]);
  const crewMax = (p: { max_guests: number }) => Math.min(p.max_guests, maxCapacity ?? p.max_guests);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!pkg) e.package = "Choose who's coming.";
    if (s.hasUnder18 === null) e.u18 = "Please tell us whether anyone is under 18.";
    if (s.hasUnder18) {
      const max = pkg ? (pkg.min_guests === pkg.max_guests ? pkg.min_guests : s.guests) : s.guests;
      if (s.under18Count < 1 || s.under18Count > max) e.u18count = `Enter a number from 1 to ${max}.`;
      if (!s.under18Ages.trim()) e.u18ages = "Please tell us their ages, for example 6, 9 and 14.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  return (
    <div className="space-y-8">
      <div className={cn("grid gap-4", packages.length > 2 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {packages.map((p) => {
          const exact = p.min_guests === p.max_guests;
          const ppg = ppgFor(p.adjustment_percent);
          const tooBig = !exact && maxCapacity != null && maxCapacity < p.min_guests;
          return (
            <ChoiceCard
              key={p.id}
              selected={s.packageId === p.id}
              disabled={tooBig}
              onClick={() => {
                set({ packageId: p.id, guests: exact ? p.min_guests : Math.min(Math.max(s.guests, p.min_guests), crewMax(p)) });
                setErrors((x) => ({ ...x, package: "" }));
              }}
            >
              <span className="font-display text-3xl font-extrabold uppercase">{p.name}</span>
              <span className="mt-1 block text-ink-soft">{p.tagline}</span>
              <span className="mt-4 block font-bold">
                {exact ? `Exactly ${p.min_guests} guests` : `${p.min_guests} to ${tooBig ? p.max_guests : crewMax(p)} guests`}
              </span>
              {ppg != null && (
                <span className="mt-1 block text-sm text-ink-soft">
                  {naira(ppg)} per guest{p.adjustment_percent < 0 ? ` (${-p.adjustment_percent}% group saving)` : ""}
                </span>
              )}
              {tooBig && <span className="mt-2 block text-sm font-semibold text-red">Sessions here take up to {maxCapacity} guests, too few for {p.name}. For a bigger group, send a private event enquiry.</span>}
            </ChoiceCard>
          );
        })}
      </div>
      <FieldError error={errors.package} />

      {pkg && pkg.min_guests !== pkg.max_guests && (
        <div className="rounded-[var(--radius-card)] bg-white p-6">
          <p id="guest-label" className="font-semibold">How many guests, including you?</p>
          <div className="mt-4 flex items-center gap-4" role="group" aria-labelledby="guest-label">
            <button type="button" aria-label="One fewer guest" disabled={s.guests <= pkg.min_guests}
              onClick={() => set({ guests: s.guests - 1 })}
              className="grid size-14 place-items-center rounded-full border-2 border-turquoise text-turquoise disabled:opacity-30">
              <Minus aria-hidden />
            </button>
            <output aria-live="polite" className="w-16 text-center font-display text-5xl font-extrabold text-turquoise-ink">{s.guests}</output>
            <button type="button" aria-label="One more guest" disabled={s.guests >= crewMax(pkg)}
              onClick={() => set({ guests: s.guests + 1 })}
              className="grid size-14 place-items-center rounded-full border-2 border-turquoise text-turquoise disabled:opacity-30">
              <Plus aria-hidden />
            </button>
          </div>
          <p className="mt-4 text-sm text-ink-soft">
            Minimum {pkg.min_guests}, maximum {crewMax(pkg)}.{" "}
            <Link href={`/private-events?location=${locationSlug}#enquire`} className="font-semibold text-turquoise-deep underline">
              More than {pkg.max_guests}? Plan a private event
            </Link>
          </p>
        </div>
      )}

      {adultsOnly ? (
        <p className="rounded-[var(--radius-card)] bg-white p-6">
          <span className="font-semibold">{locationName} is 18+ at every session.</span>{" "}
          <span className="text-ink-soft">Bringing under-18s? Book the Art I Do Studio, where daytime sessions welcome them.</span>
        </p>
      ) : (
      <fieldset className="rounded-[var(--radius-card)] bg-white p-6">
        <legend className="sr-only">Under-18s</legend>
        <p className="font-semibold">Is anyone in your group under 18?</p>
        <div className="mt-4 flex flex-wrap gap-3">
          {[{ v: false, l: "No, all adults" }, { v: true, l: "Yes, some under 18" }].map((o) => (
            <button key={o.l} type="button" aria-pressed={s.hasUnder18 === o.v}
              onClick={() => { set({ hasUnder18: o.v, ...(o.v ? {} : { date: null, templateId: null, sessionLabel: null }) }); setErrors((x) => ({ ...x, u18: "" })); }}
              className={cn("rounded-full border-2 px-5 py-3 font-semibold", s.hasUnder18 === o.v ? "border-turquoise bg-turquoise text-white" : "border-stone-300 hover:border-turquoise")}>
              {o.l}
            </button>
          ))}
        </div>
        <FieldError error={errors.u18} />
        {s.hasUnder18 && (
          <div className="mt-6 grid gap-5 sm:grid-cols-[10rem_1fr]">
            <Field label="How many?" htmlFor="u18count" required error={errors.u18count}>
              <input id="u18count" type="number" inputMode="numeric" min={1} value={s.under18Count}
                aria-invalid={errors.u18count ? true : undefined}
                onChange={(e) => { set({ under18Count: Number(e.target.value) }); setErrors((x) => ({ ...x, u18count: "" })); }}
                className={inputClass} />
            </Field>
            <Field label="Their ages" htmlFor="u18ages" required error={errors.u18ages}>
              <input id="u18ages" placeholder="For example: 6, 9 and 14" value={s.under18Ages}
                aria-invalid={errors.u18ages ? true : undefined}
                onChange={(e) => { set({ under18Ages: e.target.value }); setErrors((x) => ({ ...x, u18ages: "" })); }}
                className={inputClass} />
            </Field>
            <p className="text-sm text-ink-soft sm:col-span-2">
              This lets the studio prep the right figurines, food and setup. Groups with under-18s can book the
              daytime sessions (12:00 PM and 3:00 PM); evening sessions are 18+.
            </p>
          </div>
        )}
      </fieldset>
      )}

      <button type="button" onClick={() => validate() && onNext()} className={buttonClass("solid", "lg", "w-full sm:w-auto")}>
        Choose a date
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
function DateStep({
  catalogue, s, set, locationId, guests, onNext,
}: {
  catalogue: FlowCatalogue;
  s: FlowState;
  set: (p: Partial<FlowState>) => void;
  locationId: string;
  guests: number;
  onNext: () => void;
}) {
  const firstMonth = catalogue.today.slice(0, 7);
  const lastMonth = addDays(catalogue.today, catalogue.windowDays).slice(0, 7);
  const [month, setMonth] = useState((s.date ?? catalogue.today).slice(0, 7));
  const [slots, setSlots] = useState<Slot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [chosenDate, setChosenDate] = useState<string | null>(s.date);
  const [noSlotError, setNoSlotError] = useState<string | null>(null);

  const load = useCallback(() => {
    const [y, m] = month.split("-").map(Number);
    const from = `${month}-01`;
    const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    startLoading(async () => {
      const r = await fetchAvailability({ locationId, experienceId: s.experienceId, from, to, guests, hasUnder18: !!s.hasUnder18 });
      if (r.ok) { setSlots(r.slots); setError(null); } else setError(r.message);
    });
  }, [month, locationId, s.experienceId, guests, s.hasUnder18]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const states = useMemo(() => dayStates(slots), [slots]);
  const daySlots = slots.filter((x) => x.session_date === chosenDate);
  const shift = (delta: number) => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(d.toISOString().slice(0, 7));
  };

  const badge = (x: Slot) => {
    switch (x.state) {
      case "available": return { text: `${x.remaining} spots left`, cls: "bg-turquoise-tint text-turquoise-ink" };
      case "limited": return { text: `${x.remaining} spots left`, cls: "bg-amber-100 text-amber-900" };
      case "too_small": return { text: `Only ${x.remaining} left`, cls: "bg-stone-200 text-stone-700" };
      case "adults_only": return { text: "18+ session", cls: "bg-stone-800 text-white" };
      case "sold_out": return { text: "Sold out", cls: "bg-stone-200 text-stone-600" };
      default: return { text: "Closed", cls: "bg-stone-200 text-stone-600" };
    }
  };

  return (
    <div className="space-y-6">
      <p className="rounded-2xl bg-turquoise-tint px-5 py-4 text-turquoise-ink">
        Every session is 2½ hours and starts with the 30-minute Art I Do Universe icebreaker. Please arrive at least
        10 minutes early. Aprons are provided, though paint can occasionally find sneakers: dress for fun!
      </p>
      {error && <FormMessage>{error}</FormMessage>}

      <div className="grid gap-6 xl:grid-cols-2">
        <Calendar
          month={month}
          onMonth={shift}
          canPrev={month > firstMonth}
          canNext={month < lastMonth}
          states={states}
          selected={chosenDate}
          onSelect={(d) => { setChosenDate(d); setNoSlotError(null); }}
          loading={loading}
        />

        <div>
          {!chosenDate ? (
            <p className="rounded-[var(--radius-card)] bg-white p-6 text-ink-soft">Choose a highlighted date to see its sessions for {guests} guests.</p>
          ) : (
            <div className="space-y-3">
              <h3 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">{dateLong(chosenDate)}</h3>
              {daySlots.map((x) => {
                const ok = x.state === "available" || x.state === "limited";
                const b = badge(x);
                const sel = s.date === x.session_date && s.templateId === x.session_template_id;
                return (
                  <button
                    key={x.session_template_id}
                    type="button"
                    disabled={!ok}
                    aria-pressed={sel}
                    onClick={() => {
                      set({ date: x.session_date, templateId: x.session_template_id, sessionLabel: x.label, eventId: x.event_id });
                      if (x.event_id) {
                        const ev = catalogue.events.find((e) => e.id === x.event_id);
                        if (ev) set({ experienceId: ev.experience_id });
                      }
                      setNoSlotError(null);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-2xl border-4 bg-white px-5 py-4 text-left",
                      sel ? "border-turquoise" : "border-transparent",
                      ok ? "hover:border-turquoise/40" : "cursor-not-allowed opacity-60",
                    )}
                  >
                    <span>
                      <span className="block text-lg font-bold">{x.label}</span>
                      {x.event_title && <span className="mt-1 inline-block rounded-full bg-red px-2.5 py-0.5 text-xs font-bold text-white">{x.event_title}</span>}
                      {!x.open_to_under_18 && x.state !== "adults_only" && <span className="mt-1 block text-xs font-semibold text-ink-soft">18+ session</span>}
                    </span>
                    <span className={cn("shrink-0 rounded-full px-3 py-1 text-xs font-bold", b.cls)}>{b.text}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {s.date && s.templateId && daySlots.some((x) => x.session_template_id === s.templateId) && (
        <div className="grid items-center gap-6 rounded-[var(--radius-card)] bg-turquoise p-6 text-white sm:grid-cols-[1fr_auto] sm:p-8">
          <div>
            <p className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-white/80">{s.sessionLabel}</p>
            <h3 className="mt-2 font-display text-3xl font-extrabold uppercase">Who are you today?</h3>
            <p className="mt-3 max-w-md">
              Your session opens with the 30-minute icebreaker. Everyone picks a mystery number and becomes someone
              new for the day. Your character is waiting at the studio.
            </p>
          </div>
          <IdentityCard compact />
        </div>
      )}

      <FieldError error={noSlotError ?? undefined} />
      <button
        type="button"
        onClick={() => (s.date && s.templateId ? onNext() : setNoSlotError("Please choose a session."))}
        className={buttonClass("solid", "lg", "w-full sm:w-auto")}
      >
        Continue to details
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
function DetailsStep({
  catalogue, s, set, guests, summary, total, onChangeGroup, onSlotProblem, onBooked,
}: {
  catalogue: FlowCatalogue;
  s: FlowState;
  set: (p: Partial<FlowState>) => void;
  guests: number;
  summary: React.ReactNode;
  total: number | null;
  onChangeGroup: () => void;
  onSlotProblem: (message: string) => void;
  onBooked: (ref: string) => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const clear = (k: string) => errors[k] && setErrors((e) => ({ ...e, [k]: "" }));

  const toggle = (list: string[], v: string, on: boolean) => (on ? [...new Set([...list, v])] : list.filter((x) => x !== v));

  const submit = () => {
    const e: Record<string, string> = {};
    if (s.name.trim().length < 2) e.organiser_name = "Please enter your full name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email.trim())) e.organiser_email = "Please enter a valid email address.";
    if (s.whatsapp && !/^[+\d\s()-]{7,30}$/.test(s.whatsapp)) e.organiser_whatsapp = "Use digits only, for example +234 801 234 5678.";
    if (!s.terms) e.terms_accepted = "Please accept the booking terms to continue.";
    setErrors(e);
    if (Object.keys(e).length) {
      setFormError("Please check the highlighted fields.");
      return;
    }
    setFormError(null);
    startTransition(async () => {
      const r = await createBooking({
        location_id: s.locationId,
        experience_id: s.experienceId,
        package_id: s.packageId,
        session_date: s.date,
        session_template_id: s.templateId,
        guests,
        has_under_18: !!s.hasUnder18,
        under_18_count: s.hasUnder18 ? s.under18Count : null,
        under_18_ages: s.hasUnder18 ? s.under18Ages : null,
        organiser_name: s.name,
        organiser_email: s.email,
        organiser_whatsapp: s.whatsapp || undefined,
        allergies: s.allergies,
        dietary: s.dietary,
        allergy_notes: s.allergyNotes || undefined,
        addons: s.addonIds.map((id) => ({ addon_id: id })),
        terms_accepted: s.terms,
      });
      if (r.ok) return onBooked(r.reference);
      if (r.fieldErrors) setErrors(r.fieldErrors);
      setFormError(r.message);
      if (["SLOT_FULL", "SLOT_CLOSED", "ADULTS_ONLY"].includes(r.code)) {
        onSlotProblem(r.message);
      }
    });
  };

  return (
    <div className="space-y-8">
      {formError && <FormMessage>{formError}</FormMessage>}

      <section className="grid gap-5 rounded-[var(--radius-card)] bg-white p-6 sm:grid-cols-2">
        <h3 className="font-display text-xl font-extrabold uppercase text-turquoise-ink sm:col-span-2">You, the organiser</h3>
        <Field label="Full name" htmlFor="organiser_name" required error={errors.organiser_name}>
          <input id="organiser_name" autoComplete="name" value={s.name} aria-invalid={errors.organiser_name ? true : undefined}
            onChange={(e) => { set({ name: e.target.value }); clear("organiser_name"); }} className={inputClass} />
        </Field>
        <Field label="Email address" htmlFor="organiser_email" required error={errors.organiser_email} hint="Your confirmation and group code go here.">
          <input id="organiser_email" type="email" inputMode="email" autoComplete="email" value={s.email} aria-invalid={errors.organiser_email ? true : undefined}
            onChange={(e) => { set({ email: e.target.value }); clear("organiser_email"); }} className={inputClass} />
        </Field>
        <Field label="WhatsApp number" htmlFor="organiser_whatsapp" error={errors.organiser_whatsapp} hint="For WhatsApp confirmations." className="sm:col-span-2">
          <input id="organiser_whatsapp" type="tel" autoComplete="tel" placeholder="+234 …" value={s.whatsapp} aria-invalid={errors.organiser_whatsapp ? true : undefined}
            onChange={(e) => { set({ whatsapp: e.target.value }); clear("organiser_whatsapp"); }} className={inputClass} />
        </Field>
      </section>

      <section className="space-y-4 rounded-[var(--radius-card)] bg-white p-6">
        <h3 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">Allergies and dietary needs</h3>
        <p className="text-sm text-ink-soft">For the group as you know it now. Each guest can add their own when they register with your group code.</p>
        <div>
          <p className="mb-2 font-semibold">Allergies</p>
          <div className="flex flex-wrap gap-2">
            {ALLERGIES.map((a) => <CheckboxPill key={a.value} name="allergies" value={a.value} label={a.label} checked={s.allergies.includes(a.value)} onChange={(on) => set({ allergies: toggle(s.allergies, a.value, on) })} />)}
          </div>
        </div>
        <div>
          <p className="mb-2 font-semibold">Dietary</p>
          <div className="flex flex-wrap gap-2">
            {DIETARY.map((a) => <CheckboxPill key={a.value} name="dietary" value={a.value} label={a.label} checked={s.dietary.includes(a.value)} onChange={(on) => set({ dietary: toggle(s.dietary, a.value, on) })} />)}
          </div>
        </div>
        <Field label="Anything else we should know?" htmlFor="allergy_notes">
          <textarea id="allergy_notes" rows={2} value={s.allergyNotes} onChange={(e) => set({ allergyNotes: e.target.value })} className={inputClass} />
        </Field>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] bg-white p-6">
        <div>
          <h3 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">Ages</h3>
          <p className="mt-1">
            {s.hasUnder18 ? `${s.under18Count} under 18 (ages ${s.under18Ages}). Daytime session.` : "All adults."}
          </p>
        </div>
        <button type="button" onClick={onChangeGroup} className="font-semibold text-turquoise-deep underline">Change</button>
      </section>

      {catalogue.addons.length > 0 && (
        <section className="space-y-3 rounded-[var(--radius-card)] bg-white p-6">
          <h3 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">Make it extra <span className="text-base font-normal normal-case text-ink-soft">(optional)</span></h3>
          {catalogue.addons.map((a) => {
            const on = s.addonIds.includes(a.id);
            return (
              <label key={a.id} className={cn("flex cursor-pointer items-start gap-4 rounded-2xl border-2 p-4", on ? "border-turquoise bg-turquoise-tint" : "border-stone-200 hover:border-turquoise/50")}>
                <input type="checkbox" checked={on} onChange={(e) => set({ addonIds: toggle(s.addonIds, a.id, e.target.checked) })} className="mt-1 size-5 accent-[var(--color-turquoise)]" />
                <span className="flex-1">
                  <span className="block font-bold">{a.name}</span>
                  {a.description && <span className="block text-sm text-ink-soft">{a.description}</span>}
                </span>
                <span className="text-right text-sm font-bold">
                  {naira(a.price)}<span className="block font-normal text-ink-soft">{a.charged_per === "guest" ? "per guest" : "per booking"}</span>
                </span>
              </label>
            );
          })}
        </section>
      )}

      <section className="space-y-3 rounded-[var(--radius-card)] bg-white p-6">
        <h3 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">Payment method</h3>
        <div className="flex items-center gap-4 rounded-2xl border-2 border-turquoise bg-turquoise-tint p-4">
          <span className="grid size-6 place-items-center rounded-full border-2 border-turquoise bg-white"><span className="size-3 rounded-full bg-turquoise" /></span>
          <Landmark aria-hidden className="size-6 text-turquoise-ink" />
          <span>
            <span className="block font-bold">Bank transfer</span>
            <span className="block text-sm text-ink-soft">One transfer for the whole group. You&apos;ll see our account details next.</span>
          </span>
        </div>
      </section>

      <div className="lg:hidden">{summary}</div>

      <div className="space-y-4 rounded-[var(--radius-card)] bg-white p-6">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={s.terms} aria-invalid={errors.terms_accepted ? true : undefined} aria-describedby="terms-error"
            onChange={(e) => { set({ terms: e.target.checked }); clear("terms_accepted"); }}
            className="mt-1 size-5 shrink-0 accent-[var(--color-turquoise)]" />
          <span>
            I accept the <Link href="/terms" target="_blank" className="font-semibold text-turquoise-deep underline">booking terms</Link>, including:
            bank transfers are non-refundable, rescheduling needs 48 hours&apos; notice, and sessions end on time even if I arrive late.
          </span>
        </label>
        <FieldError id="terms-error" error={errors.terms_accepted} />
        <button type="button" onClick={submit} disabled={pending || total == null} className={buttonClass("solid", "lg", "w-full")}>
          {pending ? "Holding your spots…" : `Book and pay by transfer${total != null ? ` · ${naira(total)}` : ""}`}
        </button>
        <p className="text-center text-sm text-ink-soft">
          We&apos;ll hold your spots for {catalogue.holdMinutes} minutes while you make the transfer.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function Summary({
  catalogue, s, guests, ppg, subtotal, addonLines, total, eventTitle,
}: {
  catalogue: FlowCatalogue;
  s: FlowState;
  guests: number;
  ppg: number | null;
  subtotal: number | null;
  addonLines: { id: string; name: string; qty: number; total: number; charged_per: string }[];
  total: number | null;
  eventTitle: string | null;
}) {
  const loc = catalogue.locations.find((l) => l.id === s.locationId);
  const exp = catalogue.experiences.find((e) => e.id === s.experienceId);
  const pkg = catalogue.packages.find((p) => p.id === s.packageId && packageFits(p, s.experienceId));
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="text-right font-semibold">{value ?? <span className="font-normal text-stone-400">Not chosen</span>}</dd>
    </div>
  );
  return (
    <div className="rounded-[var(--radius-card)] bg-white p-6 text-ink shadow-[6px_6px_0_var(--color-turquoise)]">
      <h3 className="font-display text-xl font-extrabold uppercase text-turquoise-ink">Your booking</h3>
      <dl className="mt-3 divide-y divide-stone-200 text-sm">
        {row("Studio", loc?.name)}
        {row("Experience", exp ? `${exp.name}${eventTitle ? ` · ${eventTitle}` : ""}` : null)}
        {row("Booking type", pkg?.name)}
        {row("Guests", pkg ? guests : null)}
        {row("Date", s.date ? dateShort(s.date) : null)}
        {row("Time", s.sessionLabel)}
      </dl>
      <dl className="mt-4 space-y-1 border-t-2 border-dashed border-stone-300 pt-4 text-sm">
        {ppg != null && pkg && (
          <div className="flex justify-between"><dt>{guests} × {naira(ppg)}</dt><dd>{naira(subtotal)}</dd></div>
        )}
        {addonLines.map((a) => (
          <div key={a.id} className="flex justify-between gap-3"><dt>{a.name}{a.qty > 1 ? ` × ${a.qty}` : ""}</dt><dd>{naira(a.total)}</dd></div>
        ))}
        <div className="flex items-baseline justify-between pt-3">
          <dt className="font-bold">Total payable</dt>
          <dd className="font-display text-2xl font-extrabold text-turquoise-ink">{total != null && pkg ? naira(total) : "—"}</dd>
        </div>
      </dl>
      <p className="mt-4 text-xs text-ink-soft">2½-hour session · icebreaker, materials, aprons, food platters and drinks included.</p>
    </div>
  );
}

function MobileSummary({ total, guests, s, catalogue, children }: { total: number | null; guests: number; s: FlowState; catalogue: FlowCatalogue; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pkg = catalogue.packages.find((p) => p.id === s.packageId && packageFits(p, s.experienceId));
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
      {open && (
        <div className="max-h-[70vh] overflow-y-auto bg-cream p-4 shadow-[0_-8px_24px_rgb(0_0_0/0.15)]">{children}</div>
      )}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between bg-turquoise px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 text-left text-white"
      >
        <span>
          <span className="block text-xs font-semibold uppercase tracking-wide text-white/80">{pkg ? `${pkg.name} · ${guests} guests` : "Your booking"}</span>
          <span className="font-display text-2xl font-extrabold">{total != null && pkg ? naira(total) : "Summary"}</span>
        </span>
        <ChevronUp aria-hidden className={cn("size-6 transition-transform", open && "rotate-180")} />
      </button>
    </div>
  );
}
