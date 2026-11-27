"use client";

import { useSim } from "@/components/SimProvider";
import { ARMS, CHI_LIMIT, SPLIT, chiSquared } from "@/lib/sim";

const DOTS = Array.from({ length: 40 }, (_, i) => i % 3);

export default function TrustPage() {
  const { sim, broken, setBroken } = useSim();
  const counts = sim.arms.map((a) => a.n);
  const tot = counts.reduce((x, y) => x + y, 0) || 1;
  const act = broken ? [0.5, 0.25, 0.25] : counts.map((n) => n / tot);
  const chi = chiSquared(act.map((a) => a * tot));
  const bad = chi > CHI_LIMIT;

  return (
    <main className="w app">
      <section className="view">
        <div className="eyebrow">Trust panel</div>
        <h1>Can you believe this result?</h1>
        <p className="lede">Four checks run on every experiment. Break the split on purpose to see one fail.</p>

        <div className={"verdict " + (bad ? "bad" : "ok")}>
          <span className="ic">{bad ? "!" : "✓"}</span>
          <div>
            <h2>{bad ? "Do not trust this result yet" : "Safe to trust"}</h2>
            <p>{bad ? "Traffic is not splitting as planned, so arm comparisons are unfair." : "All four checks pass."}</p>
          </div>
          <button className="btn" onClick={() => setBroken(!broken)}>
            {bad ? "Fix the split" : "Break the traffic split"}
          </button>
        </div>

        <div className="chk">
          <div className={"card c" + (bad ? " fail" : "")}>
            <h3>
              Arm sizes match the split <span className="t">{bad ? "Fail" : "Pass"}</span>
            </h3>
            <p>If traffic drifts from 34/33/33, something is routing orders wrong. We test it with chi-squared.</p>
            <div className="bars">
              {ARMS.map((n, i) => (
                <div key={n}>
                  <span>{n}</span>
                  <span className="tr">
                    <i style={{ width: `${act[i] * 160}%` }} />
                    <u style={{ left: `${SPLIT[i] * 160}%` }} />
                  </span>
                  <b>{(act[i] * 100).toFixed(1)}%</b>
                </div>
              ))}
            </div>
            <div className="k" style={{ marginTop: 10 }}>
              Pink tick = expected share. χ² = {chi.toFixed(1)} (fails above {CHI_LIMIT.toFixed(1)}).
            </div>
          </div>

          <div className="card c">
            <h3>
              Same shopper, same arm <span className="t">Pass</span>
            </h3>
            <p>Each dot is a shopper seen on two different days. Colour is the arm. It never changes.</p>
            <div className="dots">
              {DOTS.map((r, i) => (
                <i key={i} className={r === 1 ? "a" : r === 2 ? "b" : ""} />
              ))}
            </div>
          </div>

          <div className="card c">
            <h3>
              Exposure before sale <span className="t">Pass</span>
            </h3>
            <p>An arm only earns a conversion if the shopper was exposed first.</p>
            <div className="tl">
              <div className="ln" />
              <div className="ev2" style={{ left: "12%" }}>order</div>
              <div className="ev2" style={{ left: "38%" }}>exposure<br />logged</div>
              <div className="ev2 cv" style={{ left: "84%" }}>paid</div>
            </div>
          </div>

          <div className="card c">
            <h3>
              Cancellations stay in limit <span className="t">Pass</span>
            </h3>
            <p>A nudge that wins but drives cancellations up is not a win. Limit is 3.0%.</p>
            <div className="gauge">
              <i style={{ left: "38%" }} />
              <span style={{ left: "38%" }}>1.9%</span>
            </div>
            <div className="k">Safe below 1.8%, watch to 2.4%, stop above</div>
          </div>
        </div>
      </section>
    </main>
  );
}
