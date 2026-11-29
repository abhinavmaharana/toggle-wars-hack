"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSim } from "./SimProvider";

type Step = { route: string; tag: string; title: string; body: string; act?: "break" | "fix"; anchor?: string };

const STEPS: Step[] = [
  { route: "/", tag: "The problem", title: "AI calls are not the product. Knowing when they pay is.", body: "A refused COD parcel is an expected loss of about ₹250 for a shop. An AI call costs ₹5.50 and a WhatsApp marketing message about ₹0.75, so the right nudge depends on the cart." },
  { route: "/live", tag: "Run it", title: "Press Run the experiment.", body: "Simulated COD orders go through the real Flagsmith flag. The page then walks through what happens, one numbered step at a time.", anchor: "live-hero" },
  { route: "/live", tag: "The flag decides", title: "One flag splits shoppers three ways.", body: "Step 2: cod_intervention sends 34% to Do nothing, 33% to WhatsApp and 33% to an AI voice call. A shopper always lands in the same lane, and cart value travels with every order.", anchor: "live-step-2" },
  { route: "/live", tag: "The experiment proves", title: "Each lane shows what it earns.", body: "Step 3: the share of shoppers who paid upfront and the rupees saved per order, against doing nothing. We wait for 150 orders a lane before trusting it.", anchor: "live-step-3" },
  { route: "/live", tag: "The policy", title: "The experiment writes the rule.", body: "Step 4: the fitted lines cross at a cart value. Below it WhatsApp earns more, above it the AI call does. That cut-off is the rule.", anchor: "live-step-4" },
  { route: "/trust", tag: "Can you trust it?", title: "Now we break a check on purpose.", body: "Exposure before sale fails: an order was paid before the shopper was ever exposed. The verdict flips to Do not trust.", act: "break" },
  { route: "/trust", tag: "Fixed", title: "Fix it and the verdict clears.", body: "Four checks run on every experiment: arm sizes, sticky arms, exposure order and the cancellation guardrail.", act: "fix" },
  { route: "/live", tag: "The rollout ships", title: "Ship the cut-off as a second flag.", body: "Ship it to Flagsmith writes prepaid_policy_threshold, and production reads it per order. No redeploy, a 5% holdout, and a kill switch under For the curious. Both need the passcode in this public demo.", anchor: "live-step-4" },
];

export function Tour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { toggleBroken, fixAll, broken } = useSim();
  const [i, setI] = useState(0);
  const refs = useRef({ toggleBroken, fixAll, broken });
  useEffect(() => {
    refs.current = { toggleBroken, fixAll, broken };
  });

  useEffect(() => {
    if (!open) return;
    const s = STEPS[i];
    router.push(s.route);
    const r = refs.current;
    if (s.act === "break" && !r.broken.has("exposure")) r.toggleBroken("exposure");
    if (s.act === "fix") r.fixAll();
    if (!s.anchor) return;
    // Wait for the page to render, then bring the step being described into view.
    const id = s.anchor;
    let tries = 0;
    const t = setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++tries > 20) {
        clearInterval(t);
        const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
        el?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      }
    }, 100);
    return () => clearInterval(t);
  }, [open, i, router]);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);

  if (!open) return null;
  const s = STEPS[i];
  const last = i === STEPS.length - 1;
  return (
    <aside className="tour" role="dialog" aria-label="Guided demo">
      <div className="tg2">
        <span>{s.tag}</span>
        <em>
          {i + 1} / {STEPS.length}
        </em>
      </div>
      <h2>{s.title}</h2>
      <p>{s.body}</p>
      <div className="dots" aria-hidden="true">
        {STEPS.map((_, n) => (
          <i key={n} className={n === i ? "on" : n < i ? "done" : ""} />
        ))}
      </div>
      <div className="tb">
        <button className="btn" onClick={onClose}>
          Exit
        </button>
        <button className="btn" onClick={() => setI((n) => Math.max(0, n - 1))} disabled={i === 0}>
          Back
        </button>
        <button
          className="btn p"
          onClick={() => {
            if (last) {
              setI(0);
              onClose();
            } else setI((n) => n + 1);
          }}
        >
          {last ? "Finish" : "Next"}
        </button>
      </div>
    </aside>
  );
}
