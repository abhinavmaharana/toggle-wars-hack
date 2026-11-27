"use client";

import { useMemo } from "react";
import { useSim } from "@/components/SimProvider";
import { ARMS, CHI_LIMIT, SPLIT } from "@/lib/sim";
import { CANCEL_LIMIT, computeTrust, type CheckId } from "@/lib/trust";

const ARM_CLASS = ["", "a", "b"] as const;
const GAUGE_MAX = 0.04;

function BreakButton({ id, label }: { id: CheckId; label: string }) {
  const { broken, toggleBroken } = useSim();
  const on = broken.has(id);
  return (
    <button className="brk" onClick={() => toggleBroken(id)} aria-pressed={on}>
      {on ? "Fix it" : label}
    </button>
  );
}

export default function TrustPage() {
  const { sim, broken, fixAll, toggleBroken } = useSim();
  const t = useMemo(() => computeTrust(sim, broken), [sim, broken]);
  const bad = t.verdict === "do_not_trust";

  return (
    <main className="w app" id="main">
      <section className="view">
        <div className="eyebrow">Trust panel</div>
        <h1>Can you believe this result?</h1>
        <p className="lede">Four checks run on every experiment. Break any of them on purpose to see how a failure looks.</p>

        <div className={"verdict " + (bad ? "bad" : "ok")} role="status">
          <span className="ic" aria-hidden="true">{bad ? "!" : "✓"}</span>
          <div>
            <h2>{bad ? "Do not trust this result yet" : "Safe to trust"}</h2>
            <p>
              {bad
                ? `${t.failing} of 4 checks failing, so comparing the arms is not fair yet.`
                : "All four checks pass."}
            </p>
          </div>
          <button className="btn" onClick={() => (bad ? fixAll() : toggleBroken("split"))}>
            {bad ? "Fix everything" : "Break the traffic split"}
          </button>
        </div>

        <div className="chk">
          <div className={"card c" + (t.split.pass ? "" : " fail")}>
            <h3>
              Arm sizes match the split <span className="t">{t.split.pass ? "Pass" : "Fail"}</span>
            </h3>
            <p>If traffic drifts from 34/33/33, something is routing orders wrong. We test it with chi-squared.</p>
            <div className="bars">
              {ARMS.map((n, i) => (
                <div key={n}>
                  <span>{n}</span>
                  <span className="tr">
                    <i style={{ width: `${t.split.observed[i] * 160}%` }} />
                    <u style={{ left: `${SPLIT[i] * 160}%` }} />
                  </span>
                  <b>{(t.split.observed[i] * 100).toFixed(1)}%</b>
                </div>
              ))}
            </div>
            <div className="k" style={{ marginTop: 10 }}>
              Pink tick = expected share. χ² = {t.split.chi.toFixed(1)} (fails above {CHI_LIMIT.toFixed(1)}).
            </div>
            <BreakButton id="split" label="Break this check" />
          </div>

          <div className={"card c" + (t.sticky.pass ? "" : " fail")}>
            <h3>
              Same shopper, same arm <span className="t">{t.sticky.pass ? "Pass" : "Fail"}</span>
            </h3>
            <p>Each pair is one shopper on two different days. Colour is the arm. It must never change.</p>
            <div className="pairs" aria-hidden="true">
              {t.sticky.shoppers.map((s, i) => (
                <span key={i} className="pr2">
                  <i className={ARM_CLASS[s.first]} />
                  <i className={ARM_CLASS[s.second] + (s.first === s.second ? "" : " x")} />
                </span>
              ))}
            </div>
            <div className="k" style={{ marginTop: 10 }}>
              {t.sticky.checked.toLocaleString("en-IN")} repeat orders checked, {t.sticky.violations} got a different arm.
            </div>
            <BreakButton id="sticky" label="Break this check" />
          </div>

          <div className={"card c" + (t.exposure.pass ? "" : " fail")}>
            <h3>
              Exposure before sale <span className="t">{t.exposure.pass ? "Pass" : "Fail"}</span>
            </h3>
            <p>An arm only earns a conversion if the shopper was exposed first.</p>
            <div className="tl" aria-hidden="true">
              <div className="ln" />
              <div className="ev2" style={{ left: "10%" }}>order</div>
              <div className={"ev2" + (t.exposure.pass ? "" : " bd")} style={{ left: t.exposure.pass ? "36%" : "80%" }}>
                exposure<br />logged
              </div>
              <div className="ev2 cv" style={{ left: t.exposure.pass ? "86%" : "46%" }}>paid</div>
            </div>
            <div className="k">
              Order #{t.exposure.example.order}: {t.exposure.pass ? "exposure logged before payment." : "paid before any exposure was logged."}{" "}
              {t.exposure.checked.toLocaleString("en-IN")} conversions checked, {t.exposure.violations} out of order.
            </div>
            <BreakButton id="exposure" label="Break this check" />
          </div>

          <div className={"card c" + (t.guardrail.pass ? "" : " fail")}>
            <h3>
              Cancellations stay in limit <span className="t">{t.guardrail.pass ? "Pass" : "Fail"}</span>
            </h3>
            <p>A nudge that wins but drives cancellations up is not a win. Limit is {(CANCEL_LIMIT * 100).toFixed(1)}%.</p>
            <div className="gauge">
              <i style={{ left: `${Math.min(100, (t.guardrail.rate / GAUGE_MAX) * 100)}%` }} />
              <span style={{ left: `${Math.min(100, (t.guardrail.rate / GAUGE_MAX) * 100)}%` }}>{(t.guardrail.rate * 100).toFixed(1)}%</span>
            </div>
            <div className="k">
              Highest treated arm: {t.guardrail.worst}. Green below 2.0%, amber to {(CANCEL_LIMIT * 100).toFixed(1)}%, red above.
            </div>
            <BreakButton id="guardrail" label="Break this check" />
          </div>
        </div>
        <p className="note">Break buttons inject a fault into the demo so a failure is visible. The checks themselves are computed from the simulated orders.</p>
      </section>
    </main>
  );
}
