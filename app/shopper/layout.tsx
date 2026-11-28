import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Shopper view",
  description: "What the shopper sees: the policy picks WhatsApp or an AI voice call by cart value.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
