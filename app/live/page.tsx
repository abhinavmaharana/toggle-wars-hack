"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useTween } from "@/components/useTween";
import { STEPS, STEP_TAGS, useSim } from "@/components/SimProvider";
import { PolicyChart } from "@/components/PolicyChart";
import { MIN_ARM_ORDERS, computePolicy } from "@/lib/policy";
import { computeTrust } from "@/lib/trust";
import { ARMS, COLORS, FLAG_EXPERIMENT, FLAG_POLICY, MONTHLY_ORDERS, inr, inr2, leader, lift, netPerOrder } from "@/lib/sim";

function Lock() {
  return (
    <svg className="lk" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" />
    </svg>
  );
}

function Spark({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return null;
  const pts = data
    .map((v, i) => `${((i / (data.length - 1)) * 200).toFixed(1)},${(44 - Math.min(1, v / 0.3) * 40).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox="0 0 200 46" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const MIN = -10;
const MAX = 45;
const clamp = (v: number) => Math.max(0, Math.min(100, v));
const pos = (x: number) => clamp(((x - MIN) / (MAX - MIN)) * 100);
const fmt = (x: number) => (x >= 0 ? "+" : "−") + "₹" + Math.abs(x).toFixed(1);

function LiftRow({ arm }: { arm: 1 | 2 }) {
  const { sim } = useSim();
  const s = lift(sim, arm);
  const col = COLORS[arm];
  const tone = s.lo > 0 ? "ok" : s.hi < 0 ? "bad" : "mid";
  const tag = s.lo > 0 ? "Proven win" : s.hi < 0 ? "Worse than control" : "Not proven yet";
  const why =
    s.lo > 0
      ? "Even the low end is above zero, so this is not luck."
      : s.hi < 0
        ? "Even the high end is below zero."
        : "The range still crosses zero, so it could be luck. Keep collecting orders.";
  const z = pos(0);
  const l = pos(s.lo);
  const r = pos(s.hi);
  const chance = Math.round(s.win * 100);
  return (
    <div className="cr">
      <div className="ch">
        <b>{ARMS[arm]}</b>
        <span className={"tg " + tone}>{tag}</span>
      </div>
      <div className="cn">
        <span style={{ color: col }}>{fmt(s.netD)}</span> <small>net saved per order vs control</small>
      </div>
      <div className="zn" style={{ background: `linear-gradient(90deg,var(--badbg) 0 ${z}%,var(--okbg) ${z}% 100%)` }}>
        <div className="zero" style={{ left: `${z}%` }} />
        <div className="r" style={{ left: `${l}%`, width: `${Math.max(1.5, r - l)}%`, background: col }} />
        <div className="dot" style={{ left: `${pos(s.netD)}%` }} />
      </div>
      <div className="ax">
        <span>worse</span>
        <span style={{ left: `${z}%` }}>0 = same as control</span>
        <span>better</span>
      </div>
      <div className="why">
        {chance}% chance to beat control. Likely between <b>{fmt(s.lo)}</b> and <b>{fmt(s.hi)}</b> per order. {why}
      </div>
    </div>
  );
}

export default function LivePage() {
  const { sim, loaded, running, starting, stage, deployed, flagsmith, canDrive, experimentId, toggleRun, autoStart, advance, reset, rollOut, kill, say, unlocked, openDialog, broken, outage, toggleOutage } = useSim();
  const trust = useMemo(() => computeTrust(sim, broken), [sim, broken]);
  const policy = useMemo(() => computePolicy(sim), [sim]);
  const [sel, setSel] = useState(2);
  useEffect(() => {
    if (loaded) autoStart();
  }, [loaded, autoStart]);
  const lead = leader(sim);
  const shown = useTween(policy.ready ? policy.gainPer100 : 0);
  const total = sim.arms[0].n + sim.arms[1].n + sim.arms[2].n;
  const t = deployed ?? policy.threshold;
  const per = policy.perOrder;
  const rows: [string, number | null, string][] = [
    ["Control, no nudge", per ? per.control : null, ""],
    ["Always WhatsApp", per ? per.whatsapp : null, "o"],
    ["Always AI voice call", per ? per.ai : null, "i"],
    ["Generated policy", per ? per.policy : null, "p"],
  ];
  const top = per ? Math.max(per.control, per.whatsapp, per.ai, per.policy, 1) : 1;
  const run = runState();

  /** One plain-language line on what the console is doing right now, and what to press next. */
  function runState(): { tone: "idle" | "live" | "ready" | "done"; title: string; text: string; progress: number | null } | null {
    if (!loaded) return null;
    if (starting)
      return { tone: "live", title: "Starting a new Flagsmith experiment…", text: "Creating the run in Flagsmith and splitting shoppers 34 / 33 / 33.", progress: null };
    if (stage === 0 && total === 0)
      return {
        tone: "idle",
        title: "Ready for a fresh run",
        text: "Press Start orders: a new Flagsmith experiment starts, simulated orders stream in, and the numbers fill in live.",
        progress: null,
      };
    if (stage < 3)
      return {
        tone: "idle",
        title: stage === 0 ? "No experiment running: the kill switch is on" : `No experiment running: rollout is at ${STEPS[stage]}`,
        text: `Every order goes to control and nothing is measured.${total > 0 ? " The numbers below are from the last experiment." : ""} Press Start orders to begin a new Flagsmith experiment.`,
        progress: null,
      };
    if (stage === 4)
      return {
        tone: "done",
        title: `Policy live in Flagsmith: ${FLAG_POLICY} = ${inr(deployed ?? 0)}`,
        text: `New orders under ${inr(deployed ?? 0)} get WhatsApp, at or above it the AI call, and 5% stay on control. The numbers below are from the finished experiment.`,
        progress: null,
      };
    const wa = Math.min(sim.arms[1].n, MIN_ARM_ORDERS);
    const ai = Math.min(sim.arms[2].n, MIN_ARM_ORDERS);
    const exp = `Experiment${experimentId ? ` #${experimentId}` : ""} running in Flagsmith`;
    if (policy.ready)
      return {
        tone: "ready",
        title: `${exp}: enough data, the policy is ready`,
        text: `${
          policy.mode === "all_ai"
            ? "So far the AI call wins at every cart value."
            : policy.mode === "all_whatsapp"
              ? "So far WhatsApp wins at every cart value."
              : `Under ${inr(policy.threshold ?? 0)} send WhatsApp, at or above it the AI call.`
        } Deploy it to Flagsmith below, or keep streaming to firm it up.`,
        progress: null,
      };
    return {
      tone: running ? "live" : "idle",
      title: exp,
      text: `${running ? "Measuring" : "Paused at"} ${total.toLocaleString("en-IN")} orders. The policy appears once WhatsApp and the AI call each have ${MIN_ARM_ORDERS} orders (now ${wa} and ${ai}).${running ? "" : " Press Start orders to keep measuring."}`,
      progress: (wa + ai) / (2 * MIN_ARM_ORDERS),
    };
  }
  const lakh = (policy.gainMonthly / 100000).toFixed(1);

  return (
    <main className="w app" id="main">
      <section className="view">
        <div className="top">
          <div>
            <div className="eyebrow">Flags · {FLAG_EXPERIMENT} + {FLAG_POLICY}</div>
            <h1>Which nudge pays for itself, at every cart value?</h1>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button className={"lockchip" + (unlocked ? " open" : "")} onClick={unlocked ? undefined : openDialog} disabled={unlocked}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {unlocked ? <path d="M7 11V8a5 5 0 0 1 9.5-2M5 11h14v10H5z" /> : <path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" />}
              </svg>
              {unlocked ? "Controls unlocked" : "Read-only demo · Unlock"}
            </button>
            <span className={"pill" + (running ? " on" : "")}>
              <i />
              <span>{running ? "Streaming simulated orders" : "Paused"}</span>
            </span>
            <button className="btn p" onClick={toggleRun} disabled={starting} title={canDrive ? undefined : "Unlock to send simulated orders through Flagsmith"}>
              {running ? "Pause orders" : starting ? "Starting…" : "Start orders"}
            </button>
            <button className="btn" onClick={reset}>
              Reset
            </button>
          </div>
        </div>

        {run && (
          <div className={"runstate " + run.tone} role="status" aria-live="polite">
            <i aria-hidden="true" />
            <div>
              <b>{run.title}</b>
              <span>{run.text}</span>
              {run.progress !== null && (
                <div className="runbar" aria-hidden="true">
                  <div style={{ width: `${Math.round(run.progress * 100)}%` }} />
                </div>
              )}
            </div>
          </div>
        )}

        {outage && (
          <div className="failopen" role="alert">
            <b>Flagsmith unreachable. Failing open to control.</b>
            <span>Every shopper gets the no-nudge experience, so checkout never breaks. These orders are excluded from the experiment until the flag service is back.</span>
            <button className="btn" onClick={toggleOutage}>Restore Flagsmith</button>
          </div>
        )}

        <div className="hero">
          <div>
            <div className="k">Net saved per 100 COD orders, policy vs doing nothing</div>
            <div className="big">
              {policy.ready ? inr(shown) : "…"}
              <small> / 100</small>
            </div>
            <div className="k">
              {total.toLocaleString("en-IN")} simulated orders · at {MONTHLY_ORDERS.toLocaleString("en-IN")} COD orders a month that is about {policy.ready ? `₹${lakh} lakh` : "…"} a month
            </div>
            <div className="src">
              {flagsmith
                ? `Data source: simulated orders sent through Flagsmith experiment #${flagsmith.experimentId} (${flagsmith.status}). ${
                    flagsmith.arms.some((a) => a.exposures > 0)
                      ? `Flagsmith readout${
                          flagsmith.asOf ? ` at ${new Date(flagsmith.asOf).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : ""
                        }: ${flagsmith.arms.map((a) => `${a.key} ${a.exposures.toLocaleString("en-IN")} exposed, ${inr(a.netSavedInr)}`).join(" · ")}.`
                      : "Flagsmith is computing its readout; it refreshes about every 2 minutes."
                  } Monthly figure is an estimate.`
                : `Data source: simulated orders recorded by this server${loaded ? "" : " (loading)"}. Flagsmith readout not available yet. Monthly figure is an estimate.`}
            </div>
            <div className="chips">
              <Link className={"trustchip " + (trust.verdict === "do_not_trust" ? "bad" : "ok")} href="/trust">
                <span aria-hidden="true">{trust.verdict === "do_not_trust" ? "!" : "✓"}</span>
                {trust.verdict === "do_not_trust" ? `Do not trust yet: ${trust.failing} of 4 checks failing` : "Trust: all 4 checks pass"}
              </Link>
              <button className="trustchip fault" onClick={toggleOutage} aria-pressed={outage}>
                {outage ? "Outage on" : "Simulate Flagsmith outage"}
              </button>
            </div>
          </div>
          <div style={{ maxWidth: 300 }}>
            <div className="k">The flag decides, the experiment proves, the rollout ships.</div>
          </div>
        </div>

        <div className="card policy">
          <div className="k">The policy · generated from the experiment</div>
          <h2 className="pol">
            {!policy.ready || t === null
              ? "Collecting orders to find the threshold…"
              : policy.mode === "all_ai"
                ? "AI voice call at every cart value."
                : policy.mode === "all_whatsapp"
                  ? "WhatsApp message at every cart value."
                  : (
                    <>
                      AI voice call for carts of <b>{inr(t)}</b> and above. WhatsApp below.
                    </>
                  )}
          </h2>
          <p className="polsub">
            An AI call costs {inr2(5.5)} and a WhatsApp marketing message about {inr2(0.75)}. The call converts more as the cart grows, so it only pays for itself above a threshold. Dots are what we observed, lines are the fitted trend.
          </p>
          <div className="polgrid">
            <div>
              <PolicyChart sim={sim} deployed={deployed} />
              <div className="legend">
                <span><i style={{ background: COLORS[1] }} />WhatsApp message</span>
                <span><i style={{ background: COLORS[2] }} />AI voice call</span>
                <span className="mut">Net saved per order, by cart value</span>
              </div>
            </div>
            <div>
              <div className="k">Net saved per 100 orders, by strategy</div>
              <div className="strat">
                {rows.map(([name, v, cls]) => (
                  <div key={name} className={"sr " + cls}>
                    <div className="sn">
                      <span>{name}</span>
                      <b>{v === null ? "…" : inr(v * 100)}</b>
                    </div>
                    <div className="tr">
                      <i style={{ width: `${v === null ? 0 : Math.max(2, (v / top) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <p className="k" style={{ marginTop: 12 }}>
                {policy.ready
                  ? `The policy beats the better single nudge by ${inr(policy.overBestSingle100)} per 100 orders, from ${policy.orders.toLocaleString("en-IN")} orders. The threshold settles as more orders arrive.`
                  : "Needs a few hundred orders in each arm."}
              </p>
            </div>
          </div>
        </div>

        <div className="arms">
          {ARMS.map((n, i) => {
            const s = lift(sim, i);
            return (
              <button
                key={n}
                className={"card arm" + (sel === i ? " sel" : "") + (i === lead && sim.arms[i].n > 150 && stage > 0 ? " lead" : "")}
                onClick={() => setSel(i)}
              >
                <span className="badge">Best single</span>
                <div className="k">{n}</div>
                <div className="n">{inr2(netPerOrder(sim, i))}</div>
                <div className="s">
                  {i
                    ? `${s.netD >= 0 ? "+" : "−"}${inr2(Math.abs(s.netD))} vs control · ${Math.round(s.win * 100)}% to win`
                    : `net saved per order · ${sim.arms[0].n.toLocaleString("en-IN")} orders`}
                </div>
                <Spark data={sim.hist[i]} color={COLORS[i]} />
              </button>
            );
          })}
        </div>

        <div className="two">
          <div className="card">
            <div className="k">Is it really better than doing nothing?</div>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--mut)" }}>
              Metric: net_saved_inr per order. Each bar is the likely range of the true gain over control, in rupees.
            </p>
            <div className="ci">
              <LiftRow arm={1} />
              <LiftRow arm={2} />
            </div>
          </div>
          <div className="card">
            <div className="k">Rollout</div>
            <div className="lad" style={{ marginTop: 12 }}>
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
                                ? "Use Deploy policy"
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
                <span>{stage === 0 ? "control for everyone" : stage === 4 ? "5% holdout on control" : "34 / 33 / 33"}</span>
              </div>
              <div>
                <code>{FLAG_POLICY}</code>
                <span className={deployed !== null ? "set" : ""}>{deployed !== null ? `= ${deployed}` : "not set"}</span>
              </div>
            </div>
            <div className="ctl">
              <button className={"btn p" + (unlocked ? "" : " locked")} onClick={rollOut} aria-disabled={!unlocked}>
                {!unlocked && <Lock />}Deploy policy
              </button>
              <button className={"btn d" + (unlocked ? "" : " locked")} onClick={kill} aria-disabled={!unlocked}>
                {!unlocked && <Lock />}Kill switch
              </button>
            </div>
          </div>
        </div>

        <div className="card" style={{ marginTop: 16 }}>
          <div className="k">Order stream</div>
          <div className="feed">
            {sim.feed.map((e) => (
              <div className="ev" key={e.id}>
                <b>#{e.id}</b>COD {inr(e.cart)} · {e.failOpen ? "Control, failed open" : ARMS[e.arm]}
                <em className={e.converted ? "" : "n"}>{e.failOpen ? "Not counted" : e.converted ? "Paid prepaid" : "Stays COD"}</em>
              </div>
            ))}
          </div>
        </div>
        <p className="note">
          Simulated orders, never real shoppers. Assumptions, all estimates: a returned COD order is an expected loss of about ₹250, a WhatsApp marketing message about ₹0.75 (vendor-reported ₹0.70-0.80), an AI voice call ₹5.50. Every converted order is net of the ₹30 prepaid discount. The AI call is assumed to convert better on larger carts.
        </p>
      </section>
    </main>
  );
}
