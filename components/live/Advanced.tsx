"use client";

import Link from "next/link";
import { useMemo } from "react";
import { STEPS, STEP_TAGS, useSim } from "@/components/SimProvider";
import { computeTrust } from "@/lib/trust";
import { ARMS, COLORS, FLAG_EXPERIMENT, FLAG_POLICY, inr, lift } from "@/lib/sim";
import { LANES, Lock, chance, count } from "./shared";
import "./phone.css";

const MIN = -10;
const MAX = 45;
const clamp = (v: number) => Math.max(0, Math.min(100, v));
const pos = (x: number) => clamp(((x - MIN) / (MAX - MIN)) * 100);
const fmt = (x: number) => (x >= 0 ? "+" : "−") + "₹" + Math.abs(x).toFixed(1);

/** The likely range of a lane's true gain over doing nothing. */
function LiftRow({ arm }: { arm: 1 | 2 }) {
  const { sim } = useSim();
  const s = lift(sim, arm);
  const col = COLORS[arm];
  const tone = s.lo > 0 ? "ok" : s.hi < 0 ? "bad" : "mid";
  const tag = s.lo > 0 ? "Proven win" : s.hi < 0 ? "Worse than doing nothing" : "Not proven yet";
  const why =
    s.lo > 0
      ? "Even the low end is above zero, so this is not luck."
      : s.hi < 0
        ? "Even the high end is below zero."
        : "The range still crosses zero, so it could be luck. Keep collecting orders.";
  const z = pos(0);
  const l = pos(s.lo);
  const r = pos(s.hi);
  return (
    <div className="cr">
      <div className="ch">
        <b>{LANES[arm].name}</b>
        <span className={"tg " + tone}>{tag}</span>
      </div>
      <div className="cn">
        <span style={{ color: col }}>{fmt(s.netD)}</span> <small>saved per order vs doing nothing</small>
      </div>
      <div
        className="zn"
        style={{
          background: `linear-gradient(90deg,var(--badbg) 0 ${z}%,var(--okbg) ${z}% 100%)`,
        }}
      >
        <div className="zero" style={{ left: `${z}%` }} />
        <div
          className="r"
          style={{
            left: `${l}%`,
            width: `${Math.max(1.5, r - l)}%`,
            background: col,
          }}
        />
        <div className="dot" style={{ left: `${pos(s.netD)}%` }} />
      </div>
      <div className="ax">
        <span>worse</span>
        <span style={{ left: `${z}%` }}>no gain</span>
        <span>better</span>
      </div>
      <div className="why">
        {chance(s.win)} chance to beat doing nothing. Likely between <b>{fmt(s.lo)}</b> and <b>{fmt(s.hi)}</b> per order. {why}
      </div>
    </div>
  );
}

const TOOLS = ["Rollout ladder", "Kill switch", "Outage drill", "Trust checks", "Confidence ranges", "Flagsmith readout"] as const;

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Everything a curious judge might want, kept out of the main story: ladder, kill switch, drills, raw data. */
export function Advanced() {
  const { sim, stage, deployed, flagsmith, advance, say, unlocked, rollOut, kill, broken, outage, toggleOutage, loaded } = useSim();
  const trust = useMemo(() => computeTrust(sim, broken), [sim, broken]);
  return (
    <details className="cu" id="live-advanced">
      <summary>
        <div className="cu-sum">
          <h2>For the curious</h2>
          <p>
            Six tools behind the story: how the flag climbs to everyone and gets switched off, what checkout does if Flagsmith goes down, and how sure the
            numbers are.
          </p>
          <ul className="cu-tools" aria-hidden="true">
            {TOOLS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <span className="cu-tog" aria-hidden="true">
          <span className="o">Show all six</span>
          <span className="x">Hide</span>
          <i />
        </span>
      </summary>
      <div className="cu-grid">
        <div className="cu-col">
          <section className="cu-card cu-lad">
            <h3>
              <Icon d="M7 21V3M17 21V3M7 7h10M7 12h10M7 17h10" />
              Rollout ladder
            </h3>
            <p className="cu-what">A flag climbs from internal-only to everyone, one rung at a time.</p>
            <div className="lad">
              {STEPS.map((s, i) => (
                <button
                  key={s}
                  className={"st" + (i < stage ? " d" : "") + (i === stage ? " n" : "")}
                  onClick={() =>
                    i === stage + 1 && stage < 3
                      ? advance()
                      : say(
                          i === 3 && stage === 3
                            ? "Experiment running. Flag is locked."
                            : i <= stage
                              ? "Already complete"
                              : stage === 3
                                ? "Use Ship it to Flagsmith"
                                : "Step up one stage at a time",
                        )
                  }
                >
                  <i />
                  {s}
                  <span>{STEP_TAGS[i]}</span>
                </button>
              ))}
            </div>
            <div className="flags" aria-label="Flag state">
              <div>
                <code>{FLAG_EXPERIMENT}</code>
                <span>{stage === 0 ? "Do nothing for everyone" : stage === 4 ? "5% holdout on Do nothing" : "34 / 33 / 33"}</span>
              </div>
              <div>
                <code>{FLAG_POLICY}</code>
                <span className={deployed !== null ? "set" : ""}>{deployed !== null ? `= ${deployed}` : "not set"}</span>
              </div>
            </div>
            <div className="ctl cu-act">
              <button className={"btn p" + (unlocked ? "" : " locked")} onClick={rollOut} aria-disabled={!unlocked}>
                {!unlocked && <Lock />}Ship the rule
              </button>
            </div>
            <p className="cu-fine">Click the next rung to climb one step. The Experiment rung starts a fresh Flagsmith experiment.</p>
          </section>
          <section className="cu-card cu-trust">
            <h3>
              <Icon d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5" />
              Trust checks
            </h3>
            <p className="cu-what">Four checks that catch a broken experiment before you believe it.</p>
            <Link className={"trustchip cu-act " + (trust.verdict === "do_not_trust" ? "bad" : "ok")} href="/trust">
              <span aria-hidden="true">{trust.verdict === "do_not_trust" ? "!" : "✓"}</span>
              {trust.verdict === "do_not_trust" ? `Do not trust yet: ${trust.failing} of 4 checks failing` : "All 4 checks pass. Open the trust panel"}
            </Link>
            <p className="cu-fine">
              Lane sizes match the split, each shopper keeps one lane, the nudge is logged before the sale, and cancellations stay under the limit.
            </p>
          </section>
          <section className="cu-card cu-fs">
            <h3>
              <Icon d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
              Flagsmith readout
            </h3>
            <p className="cu-what">The same experiment, as Flagsmith&apos;s own analytics report it.</p>
            {flagsmith ? (
              <>
                <table className="lv-tbl">
                  <thead>
                    <tr>
                      <th>Variant</th>
                      <th>Shoppers exposed</th>
                      <th>net_saved_inr total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {flagsmith.arms.map((a, i) => (
                      <tr key={a.key}>
                        <td>
                          <code>{a.key}</code>
                          <small>{ARMS[i]}</small>
                        </td>
                        <td>{count(a.exposures)}</td>
                        <td>{inr(a.netSavedInr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="cu-fine">
                  Experiment #{flagsmith.experimentId}, status {flagsmith.status}
                  {flagsmith.asOf ? `, as of ${new Date(flagsmith.asOf).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : ""}. Flagsmith
                  recomputes this about every 2 minutes, so it lags the live numbers above.
                </p>
              </>
            ) : (
              <p className="cu-fine">
                {loaded ? "No Flagsmith readout for this run yet. It appears a couple of minutes after orders start." : "Loading…"} The live numbers come from
                the orders this server sent through Flagsmith.
              </p>
            )}
          </section>
        </div>
        <div className="cu-col">
          <section className="cu-card cu-kill">
            <h3>
              <Icon d="M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0" />
              Kill switch
            </h3>
            <p className="cu-what">One click sends every order back to Do nothing.</p>
            <div className="ctl cu-act">
              <button className={"btn d" + (unlocked ? "" : " locked")} onClick={kill} aria-disabled={!unlocked}>
                {!unlocked && <Lock />}Kill switch
              </button>
            </div>
            <p className="cu-fine">It also clears {FLAG_POLICY} in Flagsmith, so no shopper gets a nudge until you turn it back on.</p>
          </section>
          <section className="cu-card cu-out">
            <h3>
              <Icon d="M3 3l18 18M8.5 8.5A5 5 0 0 0 6 18h11M17.7 11.3A5 5 0 0 0 10 6.3" />
              Outage drill
            </h3>
            <p className="cu-what">See what checkout does if Flagsmith can&apos;t be reached.</p>
            <button className="trustchip fault cu-act" onClick={toggleOutage} aria-pressed={outage}>
              {outage ? "Outage on: restore Flagsmith" : "Simulate a Flagsmith outage"}
            </button>
            <p className="cu-fine">New orders fail open: no nudge, checkout keeps working, and those orders stay out of the measurement.</p>
          </section>
          <section className="cu-card cu-ci">
            <h3>
              <Icon d="M3 12h18M7 8v8M17 8v8M12 10v4" />
              Confidence ranges
            </h3>
            <p className="cu-what">How sure we are that each nudge beats doing nothing.</p>
            <div className="ci">
              <LiftRow arm={1} />
              <LiftRow arm={2} />
            </div>
            <p className="cu-fine">Each bar is the likely range (95%) of a nudge&apos;s true gain, in rupees per order. Metric: net_saved_inr.</p>
          </section>
        </div>
      </div>
      <p className="cu-note">
        Simulated orders, never real shoppers. Assumptions, all estimates: a refused COD parcel is an expected loss of about ₹250, a WhatsApp marketing message
        about ₹0.75 (vendor-reported ₹0.70-0.80), an AI voice call ₹5.50. Every converted order is net of the ₹30 prepaid discount. The AI call is assumed to
        convert better on larger carts. The cart-value cut-off is computed by PrepaidPilot from the recorded orders; Flagsmith reports the per-variant totals.
      </p>
    </details>
  );
}
