import Link from "next/link";
import { requireStaff } from "@/lib/server/staff";
import { PageHeader } from "@/components/admin/ui";
import { render, TEMPLATES } from "@/lib/email/templates";
import { SAMPLE_BOOKING, SAMPLE_ENQUIRY, SAMPLE_PAYLOAD, SAMPLE_SITE } from "@/lib/email/samples";
import { cn } from "@/lib/cn";

export const metadata = { title: "Email previews" };

export default async function PreviewPage({ searchParams }: PageProps<"/admin/notifications/preview">) {
  await requireStaff();
  const sp = await searchParams;
  const t = typeof sp.t === "string" && TEMPLATES.includes(sp.t) ? sp.t : TEMPLATES[0];
  const msg = render({ template: t, payload: SAMPLE_PAYLOAD[t] ?? {}, site: SAMPLE_SITE, booking: SAMPLE_BOOKING, enquiry: SAMPLE_ENQUIRY });
  return (
    <>
      <PageHeader back={{ href: "/admin/notifications", label: "Messages" }} title="Email previews" subtitle="Sample data only. Real emails use the booking's details." />
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Templates" className="space-y-1">
          {TEMPLATES.map((name) => (
            <Link key={name} href={`/admin/notifications/preview?t=${name}`} aria-current={name === t ? "page" : undefined}
              className={cn("block rounded-lg px-3 py-1.5 text-sm hover:bg-turquoise-tint", name === t && "bg-white font-bold ring-1 ring-stone-200")}>
              {name.replace(/_/g, " ")}
            </Link>
          ))}
        </nav>
        <div className="min-w-0">
          <p className="mb-2 text-sm"><span className="text-ink-soft">Subject:</span> <strong>{msg.subject}</strong></p>
          <iframe title={`Preview of ${t}`} srcDoc={msg.html} sandbox="" className="h-[80vh] w-full rounded-2xl bg-white ring-1 ring-stone-200" />
        </div>
      </div>
    </>
  );
}
