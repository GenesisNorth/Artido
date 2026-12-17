import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import { siteUrl } from "@/lib/env";
import { OG_IMAGE } from "@/lib/images";
import "./globals.css";

const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["600", "800"],
});

const body = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: "Art I Do · Make. Play. Create. Repeat.",
    template: "%s · Art I Do",
  },
  description:
    "More than an art studio. Come create, connect, paint, personalise, splatter, socialise and make memories at Art I Do, Lagos.",
  openGraph: {
    siteName: "Art I Do",
    locale: "en_NG",
    type: "website",
    images: [{ ...OG_IMAGE, alt: "Art I Do: make, play, create, repeat" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0097b2",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={`${display.variable} ${body.variable}`}>
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
