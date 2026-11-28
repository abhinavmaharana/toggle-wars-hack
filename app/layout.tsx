import type { Metadata, Viewport } from "next";
import { DM_Mono, Figtree, Noto_Sans_Devanagari, Sora } from "next/font/google";
import { Shell } from "@/components/Shell";
import "./globals.css";

const sora = Sora({ variable: "--font-sora", subsets: ["latin"], weight: ["400", "600", "700", "800"] });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const dmMono = DM_Mono({ variable: "--font-dm-mono", subsets: ["latin"], weight: ["400", "500"] });
const devanagari = Noto_Sans_Devanagari({ variable: "--font-devanagari", subsets: ["devanagari"], weight: ["400", "600"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "PrepaidPilot", template: "%s · PrepaidPilot" },
  description: "Find the cart value where an AI call pays for itself, and deploy it as a Flagsmith flag. The flag decides, the experiment proves, the rollout ships.",
  openGraph: { title: "PrepaidPilot", siteName: "PrepaidPilot", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#fbfaf8" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sora.variable} ${figtree.variable} ${dmMono.variable} ${devanagari.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
