import type { Metadata, Viewport } from "next";
import { DM_Mono, Figtree, Noto_Sans_Devanagari, Sora } from "next/font/google";
import { Shell } from "@/components/Shell";
import "./globals.css";

const sora = Sora({ variable: "--font-sora", subsets: ["latin"], weight: ["400", "600", "700", "800"] });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const dmMono = DM_Mono({ variable: "--font-dm-mono", subsets: ["latin"], weight: ["400", "500"] });
const devanagari = Noto_Sans_Devanagari({ variable: "--font-devanagari", subsets: ["devanagari"], weight: ["400", "600"] });

export const metadata: Metadata = {
  title: "PrepaidPilot",
  description: "Turn Cash on Delivery into prepaid, and prove it in rupees. The flag decides, the experiment proves, the rollout ships.",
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
