"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Tour } from "./Tour";
import { SimProvider, useSim } from "./SimProvider";
import { UnlockDialog } from "./UnlockDialog";

const TABS = [
  { href: "/", label: "Home" },
  { href: "/live", label: "Live" },
  { href: "/shopper", label: "Shopper" },
  { href: "/trust", label: "Trust" },
] as const;

const ICONS: Record<string, React.ReactNode> = {
  "/": <path d="M4 11l8-7 8 7v9H4z" />,
  "/live": <path d="M4 19V9m6 10V5m6 14v-8m4 8H2" />,
  "/shopper": (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </>
  ),
  "/trust": (
    <>
      <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z" />
      <path d="M8.5 12l2.5 2.5 4.5-5" />
    </>
  ),
};

function Toast() {
  const { toast } = useSim();
  return (
    <div className={"toast" + (toast ? " on" : "")} role="status" aria-live="polite">
      {toast}
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [tour, setTour] = useState(false);
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <SimProvider>
      <a className="skip" href="#main">Skip to content</a>
      <nav>
        <div className="w">
          <Link className="logo" href="/">
            <i />
            PrepaidPilot
          </Link>
          <div className="dt">
            {TABS.map((t) => (
              <Link key={t.href} href={t.href} className={"tab" + (on(t.href) ? " on" : "")}>
                {t.label}
              </Link>
            ))}
          </div>
          <button className="tourbtn" onClick={() => setTour(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            Demo tour
          </button>
          <span className="sim">simulated</span>
        </div>
      </nav>
      <div className="bar" role="navigation" aria-label="Screens">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className={"tab" + (on(t.href) ? " on" : "")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {ICONS[t.href]}
            </svg>
            {t.label}
          </Link>
        ))}
      </div>
      {children}
      <Tour open={tour} onClose={() => setTour(false)} />
      <Toast />
      <UnlockDialog />
    </SimProvider>
  );
}
