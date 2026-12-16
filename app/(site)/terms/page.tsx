import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = { title: "Terms and Conditions" };

export default function Page() {
  return <PolicyPage kind="terms" title="Booking Terms" />;
}
