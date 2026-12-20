import { SHOW_WHATS_ON } from "@/lib/features";

const ALL_NAV = [
  { href: "/", label: "Home" },
  { href: "/experiences", label: "Experiences" },
  { href: "/locations", label: "Locations" },
  { href: "/whats-on", label: "What's On" },
  { href: "/private-events", label: "Private Events" },
  { href: "/about", label: "About Us" },
  { href: "/contact", label: "Contact" },
] as const;

export const MAIN_NAV = ALL_NAV.filter((item) => SHOW_WHATS_ON || item.href !== "/whats-on");

export const LEGAL_NAV = [
  { href: "/terms", label: "Terms and Conditions" },
  { href: "/cancellation-policy", label: "Cancellation Policy" },
  { href: "/privacy", label: "Privacy Policy" },
] as const;

export const BOOK_HREF = "/book";
export const REGISTER_HREF = "/register";
