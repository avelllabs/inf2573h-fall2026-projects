import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Gaegu, Instrument_Sans } from "next/font/google";
import { BloomProvider } from "@/lib/store";
import { StudySurvey } from "@/components/StudySurvey";
import { Analytics } from "@/components/Analytics";
import { PlantFilters } from "@/components/GardenArt";
import { INTRO_GATE, Intro } from "@/components/Intro";
import { PRE_PAINT } from "@/lib/look";
import "./globals.css";

// Bricolage Grotesque for headings, Instrument Sans for reading, and Gaegu only for a few handwritten notes, in every colour theme.
const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"], axes: ["opsz"] });
const sans = Instrument_Sans({ variable: "--font-sans", subsets: ["latin"] });
const hand = Gaegu({ variable: "--font-hand", subsets: ["latin"], weight: "700" });

export const metadata: Metadata = {
  title: "Bloom",
  description: "Grow one idea at a time.",
};

export const viewport: Viewport = {
  themeColor: "#1E2A5A",
  // Lets the page reach under the iPhone notch and home bar; padding uses env(safe-area-inset-*)
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-look="riso" data-mode="light" suppressHydrationWarning className={`${display.variable} ${sans.variable} ${hand.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRE_PAINT }} />
        <script dangerouslySetInnerHTML={{ __html: INTRO_GATE }} />
      </head>
      <body>
        <PlantFilters />
        <BloomProvider><Analytics />{children}<StudySurvey /><Intro /></BloomProvider>
      </body>
    </html>
  );
}
