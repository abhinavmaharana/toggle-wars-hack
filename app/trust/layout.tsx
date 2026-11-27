import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Trust panel",
  description: "Four checks that say whether the experiment result can be believed.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
