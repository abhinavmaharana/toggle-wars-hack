import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Shopper view",
  description: "What the shopper sees in each arm: nothing, a WhatsApp link, or a Hindi AI call.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
