import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = { title: "Cancellation Policy" };

export default function Page() {
  return <PolicyPage kind="cancellation" title="Cancellation Policy" />;
}
