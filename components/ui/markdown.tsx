import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/cn";

/** Renders admin-edited Markdown (policies, FAQ answers). Raw HTML is not rendered. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div
      className={cn(
        "space-y-4 text-ink [&_a]:font-semibold [&_a]:text-turquoise-deep [&_a]:underline",
        "[&_h1]:font-display [&_h1]:text-4xl [&_h1]:font-extrabold [&_h1]:uppercase [&_h1]:text-turquoise-ink",
        "[&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:uppercase [&_h2]:text-turquoise-ink",
        "[&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 [&_strong]:font-bold",
        className,
      )}
    >
      <ReactMarkdown>{children}</ReactMarkdown>
    </div>
  );
}
