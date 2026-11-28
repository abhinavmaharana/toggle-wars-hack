import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Live experiment",
  description: "Which COD nudge pays for itself at every cart value, with the generated policy.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
