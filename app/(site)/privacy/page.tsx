import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function Page() {
  return <PolicyPage kind="privacy" title="Privacy Policy" />;
}
