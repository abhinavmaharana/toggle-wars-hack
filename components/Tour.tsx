"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSim } from "./SimProvider";

type Step = { route: string; tag: string; title: string; body: string; act?: "break" | "fix" };

const STEPS: Step[] = [
  { route: "/", tag: "The problem", title: "Cash on Delivery orders get cancelled.", body: "Indian D2C brands lose money when COD orders return unpaid. PrepaidPilot nudges those shoppers to pay upfront, then proves which nudge works." },
  { route: "/live", tag: "The flag decides", title: "One flag splits shoppers three ways.", body: "cod_rescue_action sends 34% to control, 33% to a WhatsApp link and 33% to a Hindi AI call. A shopper always lands in the same arm." },
  { route: "/live", tag: "The experiment proves", title: "Read the bars, not the guess.", body: "Each bar is the likely range of the true gain. When the whole range sits right of zero, the win is not luck, and the big number is the rupees saved per 100 orders." },
  { route: "/trust", tag: "Can you trust it?", title: "Now we break a check on purpose.", body: "Exposure before sale fails: an order was paid before the shopper was ever exposed. The verdict flips to Do not trust.", act: "break" },
  { route: "/trust", tag: "Fixed", title: "Fix it and the verdict clears.", body: "Four checks run on every experiment: arm sizes, sticky arms, exposure order and the cancellation guardrail.", act: "fix" },
  { route: "/live", tag: "The rollout ships", title: "Roll out the winner, with a kill switch.", body: "The ladder goes from dark launch to winner at 95% with a 5% holdout. Rollout and kill switch are passcode locked in this public demo." },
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
