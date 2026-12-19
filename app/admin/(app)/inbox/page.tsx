import Link from "next/link";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { serverClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader } from "@/components/admin/ui";
import { buttonClass } from "@/components/ui/button";
import { dateTime } from "@/lib/format";
import { telHref, topicLabel, whatsappHref } from "@/lib/contact";
import { cn } from "@/lib/cn";
import { setMessageStatus } from "./actions";

export const metadata = { title: "Inbox" };

const FILTERS = [
  { value: "new", label: "New" },
  { value: "handled", label: "Handled" },
  { value: "all", label: "All" },
] as const;

type Message = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  topic: string;
  booking_reference: string | null;
  message: string;
  status: "new" | "handled";
  handled_at: string | null;
  created_at: string;
};

/** Nigerian numbers are often typed as 0803…; WhatsApp needs 234803…. */
const waNumber = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return d.length === 11 && d.startsWith("0") ? `234${d.slice(1)}` : d;
};

export default async function InboxPage({ searchParams }: PageProps<"/admin/inbox">) {
  await requireStaff();
  const sp = await searchParams;
  const filter = FILTERS.some((f) => f.value === sp.show) ? (sp.show as (typeof FILTERS)[number]["value"]) : "new";
  const sb = await serverClient();
  let q = sb
    .from("contact_messages")
    .select("id, name, email, phone, topic, booking_reference, message, status, handled_at, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (filter !== "all") q = q.eq("status", filter);
  const { data, error } = await q;
  const rows = (data ?? []) as Message[];

  return (
    <>
      <PageHeader title="Inbox" subtitle="Messages sent from the Contact page. Reply, then mark each one handled." />

      <nav aria-label="Filter messages" className="mb-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={f.value === "new" ? "/admin/inbox" : `/admin/inbox?show=${f.value}`}
            aria-current={filter === f.value ? "page" : undefined}
            className={cn(
              "rounded-full border-2 px-4 py-1.5 text-sm font-semibold",
              filter === f.value ? "border-turquoise bg-turquoise text-white" : "border-stone-300 bg-white text-ink hover:border-turquoise",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {error && <p role="alert" className="mb-4 text-red-bright">Couldn&apos;t load messages.</p>}

      {rows.length === 0 ? (
        <p className="rounded-2xl bg-white p-8 text-center text-ink-soft">
          {filter === "new" ? "No new messages. You're all caught up." : "No messages here yet."}
        </p>
      ) : (
        <ul className="space-y-4">
          {rows.map((m) => {
            const subject = `Re: your message to Art I Do`;
            return (
              <li
                key={m.id}
                className={cn("rounded-2xl bg-white p-5 shadow-sm sm:p-6", m.status === "new" && "border-l-4 border-turquoise")}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-ink">{m.name}</p>
                    <p className="text-sm text-ink-soft">
                      {topicLabel(m.topic)} · {dateTime(m.created_at)}
                      {m.booking_reference && (
                        <>
                          {" · "}
                          <Link href={`/admin/bookings?q=${encodeURIComponent(m.booking_reference)}`} className="font-semibold text-turquoise-deep hover:underline">
                            {m.booking_reference}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide",
                      m.status === "new" ? "bg-turquoise-tint text-turquoise-ink" : "bg-stone-100 text-ink-soft",
                    )}
                  >
                    {m.status === "new" ? "New" : `Handled${m.handled_at ? ` ${dateTime(m.handled_at)}` : ""}`}
                  </span>
                </div>

                <p className="mt-4 whitespace-pre-line text-ink">{m.message}</p>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4">
                  <a href={`mailto:${m.email}?subject=${encodeURIComponent(subject)}`} className={buttonClass("solid", "sm", "normal-case tracking-normal")}>
                    <Mail aria-hidden className="size-4" /> Reply by email
                  </a>
                  {m.phone && (
                    <>
                      <a href={telHref(m.phone)} className={buttonClass("ghost", "sm", "normal-case tracking-normal border-2 border-turquoise")}>
                        <Phone aria-hidden className="size-4" /> Call
                      </a>
                      <a href={whatsappHref(waNumber(m.phone))} target="_blank" rel="noopener" className={buttonClass("ghost", "sm", "normal-case tracking-normal border-2 border-turquoise")}>
                        <MessageCircle aria-hidden className="size-4" /> WhatsApp
                      </a>
                    </>
                  )}
                  <span className="text-sm text-ink-soft">{m.email}{m.phone ? ` · ${m.phone}` : ""}</span>
                  <form action={setMessageStatus} className="ml-auto">
                    <input type="hidden" name="id" value={m.id} />
                    <input type="hidden" name="status" value={m.status === "new" ? "handled" : "new"} />
                    <button className={buttonClass(m.status === "new" ? "solid" : "ghost", "sm", "normal-case tracking-normal")}>
                      {m.status === "new" ? "Mark handled" : "Move back to new"}
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
