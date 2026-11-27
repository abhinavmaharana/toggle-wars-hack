import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Live experiment",
  description: "Which COD rescue nudge saves the most money, with the range of the result.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
