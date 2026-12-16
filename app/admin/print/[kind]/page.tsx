import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/server/staff";
import { loadSessionSheet, slotFromParams } from "@/lib/server/session-sheet";
import { AGE_RANGES, ALLERGIES, DIETARY, dateLong, labelFor } from "@/lib/format";
import { PrintButton } from "./print-button";

export const metadata = { title: "Print", robots: { index: false } };

const KINDS = ["attendance", "characters", "numbers"] as const;

export default function PrintPage(props: PageProps<"/admin/print/[kind]">) {
  return (
    <Suspense fallback={<p className="p-8">Preparing…</p>}>
      <PrintBody {...props} />
    </Suspense>
  );
}

async function PrintBody({ params, searchParams }: PageProps<"/admin/print/[kind]">) {
  await requireStaff();
  const { kind } = await params;
  if (!KINDS.includes(kind as (typeof KINDS)[number])) notFound();
  const slot = slotFromParams(await searchParams);
  if (!slot) notFound();
  const s = await loadSessionSheet(slot);
  if (!s.location || !s.template) notFound();
  const title = `${s.location.name} · ${dateLong(slot.date)} · ${s.template.label}`;

  return (
    <div className="min-h-dvh bg-white text-black">
      <style>{`@page { size: A4; margin: 12mm; } @media print { .no-print { display: none !important; } body { background: white; } }`}</style>
      <div className="no-print sticky top-0 flex items-center justify-between gap-4 border-b bg-turquoise-tint px-6 py-3">
        <p className="text-sm font-semibold">{kind === "attendance" ? "Attendance list" : kind === "characters" ? "Character cards (8 per A4, cut along the dashed lines)" : "Number cards"} · {title}</p>
        <PrintButton />
      </div>
      {kind === "attendance" && <Attendance s={s} title={title} />}
      {kind === "characters" && <Characters s={s} />}
      {kind === "numbers" && <Numbers s={s} />}
    </div>
  );
}

type Sheet = Awaited<ReturnType<typeof loadSessionSheet>>;

function Attendance({ s, title }: { s: Sheet; title: string }) {
  const confirmed = s.bookings.filter((b) => ["confirmed", "rescheduled"].includes(b.status));
  return (
    <div className="mx-auto max-w-[190mm] p-6 text-[11pt] print:p-0">
      <h1 className="text-xl font-bold">Attendance · {title}</h1>
      <p className="mb-4 text-sm">{confirmed.reduce((n, b) => n + b.guests, 0)} confirmed guests across {confirmed.length} booking(s). Tick each guest on arrival.</p>
      {confirmed.length === 0 && <p>No confirmed bookings.</p>}
      {confirmed.map((b) => {
        const empty = Math.max(b.guests - b.guestsList.length, 0);
        return (
          <section key={b.id} className="mb-5 break-inside-avoid">
            <h2 className="border-b-2 border-black pb-1 font-bold">{b.reference} · {b.organiser_name} · {b.package_name} ({b.guests}){b.group_code && ` · ${b.group_code}`}</h2>
            {b.addons.length > 0 && <p className="text-sm">Add-ons: {b.addons.map((a) => `${a.name}${a.quantity > 1 ? ` ×${a.quantity}` : ""}`).join(", ")}</p>}
            {b.extra && (b.extra.group_allergies.length > 0 || b.extra.allergy_notes) && (
              <p className="text-sm font-bold">⚠ Group allergies: {b.extra.group_allergies.map((a: string) => labelFor(ALLERGIES, a)).join(", ")} {b.extra.allergy_notes}</p>
            )}
            <table className="mt-1 w-full border-collapse text-sm">
              <thead><tr className="text-left"><th className="w-8 border p-1">✓</th><th className="border p-1">Guest</th><th className="w-20 border p-1">Age</th><th className="border p-1">Allergies / dietary</th></tr></thead>
              <tbody>
                {b.guestsList.map((g) => (
                  <tr key={g.id}>
                    <td className="border p-1" />
                    <td className="border p-1">{g.full_name}{g.nickname && ` (${g.nickname})`}{g.is_organiser && " · organiser"}</td>
                    <td className="border p-1">{labelFor(AGE_RANGES, g.age_range)}</td>
                    <td className={`border p-1 ${g.allergies.length || g.allergy_notes ? "font-bold" : ""}`}>
                      {[...g.allergies.map((a: string) => "⚠ " + labelFor(ALLERGIES, a)), ...g.dietary.map((d: string) => labelFor(DIETARY, d))].join(", ")} {g.allergy_notes}
                    </td>
                  </tr>
                ))}
                {Array.from({ length: empty }, (_, i) => (
                  <tr key={`e${i}`}><td className="border p-1" /><td className="border p-1 text-gray-500">Not registered</td><td className="border p-1" /><td className="border p-1" /></tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

function Characters({ s }: { s: Sheet }) {
  if (s.dealt.length === 0) return <p className="p-8">No characters dealt yet. Deal cards on the session sheet first.</p>;
  const pages = chunk(s.dealt, 8);
  return (
    <>
      {pages.map((page, i) => (
        <div key={i} className="mx-auto grid h-[273mm] w-[186mm] grid-cols-2 grid-rows-4 [break-after:page] last:[break-after:auto]">
          {page.map((d) => (
            <div key={d.id} className="flex flex-col border border-dashed border-gray-400 p-[5mm]">
              <div className="flex items-baseline justify-between">
                <span className="text-[9pt] font-bold uppercase tracking-widest text-turquoise-deep">Art I Do Universe</span>
                <span className="text-[16pt] font-black">#{d.number}</span>
              </div>
              <p className="mt-1 font-display text-[18pt] font-extrabold leading-tight">{d.character.name}</p>
              <p className="text-[10pt] italic">{d.character.profession}</p>
              <p className="mt-2 text-[9.5pt]"><strong>Personality:</strong> {d.character.personality}</p>
              <p className="mt-1 text-[9.5pt]"><strong>Your mission:</strong> {d.character.mission}</p>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

function Numbers({ s }: { s: Sheet }) {
  const confirmedGuests = s.bookings.filter((b) => ["confirmed", "rescheduled"].includes(b.status)).reduce((n, b) => n + b.guests, 0);
  const n = s.dealt.length || confirmedGuests;
  if (n === 0) return <p className="p-8">No confirmed guests yet.</p>;
  const pages = chunk(Array.from({ length: n }, (_, i) => i + 1), 8);
  return (
    <>
      {pages.map((page, i) => (
        <div key={i} className="mx-auto grid h-[273mm] w-[186mm] grid-cols-2 grid-rows-4 [break-after:page] last:[break-after:auto]">
          {page.map((num) => (
            <div key={num} className="grid place-items-center border border-dashed border-gray-400">
              <span className="font-display text-[72pt] font-black text-turquoise-deep">{num}</span>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

function chunk<T>(arr: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
