"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useTween } from "@/components/useTween";
import { STEPS, STEP_TAGS, useSim } from "@/components/SimProvider";
import { computeTrust } from "@/lib/trust";
import { ARMS, COLORS, inr, leader, lift, rate } from "@/lib/sim";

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
const MAX = 30;
const clamp = (v: number) => Math.max(0, Math.min(100, v));
const pos = (x: number) => clamp(((x * 100 - MIN) / (MAX - MIN)) * 100);
const fmt = (x: number) => (x >= 0 ? "+" : "") + (x * 100).toFixed(1);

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
  return (
    <div className="cr">
      <div className="ch">
        <b>{ARMS[arm]}</b>
        <span className={"tg " + tone}>{tag}</span>
      </div>
      <div className="cn">
        <span style={{ color: col }}>{fmt(s.d)}</span> <small>points more shoppers pay upfront</small>
      </div>
      <div className="zn" style={{ background: `linear-gradient(90deg,var(--badbg) 0 ${z}%,var(--okbg) ${z}% 100%)` }}>
        <div className="zero" style={{ left: `${z}%` }} />
        <div className="r" style={{ left: `${l}%`, width: `${Math.max(1.5, r - l)}%`, background: col }} />
        <div className="dot" style={{ left: `${pos(s.d)}%` }} />
      </div>
      <div className="ax">
        <span>worse</span>
        <span style={{ left: `${z}%` }}>0 = same as control</span>
        <span>better</span>
      </div>
      <div className="why">
        Likely between <b>{fmt(s.lo)}</b> and <b>{fmt(s.hi)}</b> points. {why}
      </div>
    </div>
  );
}

export default function LivePage() {
  const { sim, running, stage, toggleRun, autoStart, reset, rollOut, kill, say, unlocked, openDialog, broken, outage, toggleOutage } = useSim();
  const trust = useMemo(() => computeTrust(sim, broken), [sim, broken]);
  const [sel, setSel] = useState(2);
  useEffect(() => {
    autoStart();
  }, [autoStart]);
  const lead = leader(sim);
  const net = Math.max(0, lift(sim, lead).net);
  const shown = useTween(net);
  const total = sim.arms[0].n + sim.arms[1].n + sim.arms[2].n;

  return (
    <main className="w app" id="main">
      <section className="view">
        <div className="top">
          <div>
            <div className="eyebrow">Flag · cod_rescue_action</div>
            <h1>Which nudge saves the most money?</h1>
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
            <button className="btn p" onClick={toggleRun}>
              {running ? "Pause orders" : "Start orders"}
            </button>
            <button className="btn" onClick={reset}>
              Reset
            </button>
          </div>
        </div>

        {outage && (
          <div className="failopen" role="alert">
            <b>Flagsmith unreachable. Failing open to control.</b>
            <span>Every shopper gets the no-nudge experience, so checkout never breaks. These orders are excluded from the experiment until the flag service is back.</span>
            <button className="btn" onClick={toggleOutage}>Restore Flagsmith</button>
          </div>
        )}

        <div className="hero">
          <div>
            <div className="k">Net saved per 100 COD orders</div>
            <div className="big">
              {inr(shown)}
              <small> / 100</small>
            </div>
            <div className="k">
              {total} simulated orders · {ARMS[lead]} leading
            </div>
            <div className="src">Data source: simulator. Flagsmith not connected yet.</div>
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

        <div className="arms">
          {ARMS.map((n, i) => {
            const s = lift(sim, i);
            return (
              <button
                key={n}
                className={"card arm" + (sel === i ? " sel" : "") + (i === lead && sim.arms[i].n > 150 && stage > 0 ? " lead" : "")}
                onClick={() => setSel(i)}
              >
                <span className="badge">Leading</span>
                <div className="k">{n}</div>
                <div className="n">{(rate(sim, i) * 100).toFixed(1)}%</div>
                <div className="s">
                  {i
                    ? `${s.d >= 0 ? "+" : ""}${(s.d * 100).toFixed(1)} pts · ${Math.round(s.win * 100)}% to win`
                    : `Baseline · ${sim.arms[0].n} orders`}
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
              Each bar is the likely range of the true improvement over control, in percentage points of orders that go prepaid.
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
                  onClick={() => say(i === 3 ? "Experiment running. Flag is locked." : i < stage ? "Already complete" : "Use Roll out winner")}
                >
                  <i />
                  {s}
                  <span>{STEP_TAGS[i]}</span>
                </button>
              ))}
            </div>
            <div className="ctl">
              <button className={"btn p" + (unlocked ? "" : " locked")} onClick={rollOut} aria-disabled={!unlocked}>
                {!unlocked && <Lock />}Roll out winner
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
                <b>#{e.id}</b>COD · {e.failOpen ? "Control, failed open" : ARMS[e.arm]}
                <em className={e.converted ? "" : "n"}>{e.failOpen ? "Not counted" : e.converted ? "Paid prepaid" : "Stays COD"}</em>
              </div>
            ))}
          </div>
        </div>
        <p className="note">
          Simulated orders, never real shoppers. ₹113 saved per converted order is (37.5% − 5.3%) × ₹350, an estimate. Nudge cost assumed ₹1 per WhatsApp message and ₹4 per call. Offer discount excluded.
        </p>
      </section>
    </main>
  );
}
