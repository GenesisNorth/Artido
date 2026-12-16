import { Markdown } from "@/components/ui/markdown";
import { PageHero, Section } from "@/components/ui/section";
import { getPolicy } from "@/lib/data/catalogue";

/** Policy text comes from admin settings (Markdown). */
export async function PolicyPage({ kind, title }: { kind: "terms" | "cancellation" | "privacy"; title: string }) {
  const md = await getPolicy(kind);
  // The stored text starts with its own H1; the page hero already shows the title.
  const body = md.replace(/^#\s+.*\n+/, "");
  return (
    <>
      <PageHero eyebrow="Art I Do" title={title} />
      <Section tone="white" inner="max-w-3xl">
        {body ? <Markdown>{body}</Markdown> : <p className="text-ink-soft">This policy is being updated. Please contact us with any questions.</p>}
      </Section>
    </>
  );
}
