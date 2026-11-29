"use client";

import { useEffect, useMemo, useRef } from "react";
import { useSim } from "@/components/SimProvider";
import { Advanced } from "@/components/live/Advanced";
import { Hero } from "@/components/live/Hero";
import { LiveBar } from "@/components/live/LiveBar";
import { Story, type StepState } from "@/components/live/Story";
import { useOrderStream } from "@/components/live/useOrderStream";
import type { Mode } from "@/components/live/shared";
import { MIN_ARM_ORDERS, computePolicy } from "@/lib/policy";
import "@/components/live/live.css";

/** Orders after which the story moves from "orders arrive" to "the flag sorts them" to "measuring". */
const STEP1_UNTIL = 100;
const STEP2_UNTIL = 250;

export default function LivePage() {
  const { sim, running, starting, resetting, stage, toggleRun, outage, toggleOutage } = useSim();
  const policy = useMemo(() => computePolicy(sim), [sim]);
  const stream = useOrderStream(sim.feed, sim.nextId, running);
  const total = sim.total;
  const hasData = total > 0;

  const mode: Mode = running
    ? "live"
    : starting && !hasData
      ? "starting"
      : !hasData
        ? "preview"
        : stage === 4
          ? "shipped"
          : stage < 3
            ? "ended"
            : "paused";

  // Which step the story is on. Before a run every step is a preview of what will happen.
  const active = mode !== "live" && mode !== "paused" ? 0 : total < STEP1_UNTIL ? 1 : total < STEP2_UNTIL ? 2 : !policy.ready ? 3 : stage === 3 ? 4 : 0;
  const states = [1, 2, 3, 4].map((n): StepState => {
    if (mode === "preview" || mode === "starting") return "preview";
    if (mode === "shipped") return "done";
    if (mode === "ended") return n <= 3 && (n < 3 || policy.ready) ? "done" : "idle";
    return n === active ? "active" : n < active ? "done" : "idle";
  }) as [StepState, StepState, StepState, StepState];

  const wa = Math.min(sim.arms[1].n, MIN_ARM_ORDERS);
  const ai = Math.min(sim.arms[2].n, MIN_ARM_ORDERS);
  const now =
    mode === "shipped"
      ? { step: 4, text: "Rule shipped to Flagsmith" }
      : active === 1
        ? { step: 1, text: "Orders arriving" }
        : active === 2
          ? { step: 2, text: "Flagsmith sorting shoppers into lanes" }
          : active === 3
            ? { step: 3, text: `Measuring: ${wa + ai} of ${2 * MIN_ARM_ORDERS} orders collected` }
            : active === 4
              ? { step: 4, text: "Rule ready to ship" }
              : null;

  // After the visitor presses Run, bring the story into view once orders start flowing.
  const wantScroll = useRef(false);
  useEffect(() => {
    if (!running || !wantScroll.current) return;
    wantScroll.current = false;
    const el = document.getElementById("live-step-1");
    if (!el || el.getBoundingClientRect().top < window.innerHeight * 0.55) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [running]);

  const run = () => {
    wantScroll.current = true;
    toggleRun();
  };

  return (
    <main className="w app lv" id="main">
      <section className="view">
        <Hero mode={mode} onRun={run} />
        {mode !== "preview" && mode !== "starting" && <LiveBar mode={mode} rate={stream.rate} now={now} />}
        {outage && (
          <div className="failopen" role="alert">
            <b>Flagsmith unreachable (drill). Failing open to Do nothing.</b>
            <span>Every shopper gets the no-nudge experience, so checkout never breaks. These orders are left out of the experiment until the flag service is back.</span>
            <button className="btn" onClick={toggleOutage}>
              Restore Flagsmith
            </button>
          </div>
        )}
        {mode === "ended" && !resetting && (
          <p className="lv-endnote">
            No experiment is running{stage === 0 ? ": the kill switch is on and every order goes to Do nothing" : ""}. The numbers below are from the last experiment. Press Run a fresh experiment to start a new one in Flagsmith.
          </p>
        )}
        {(mode === "preview" || mode === "starting") && <p className="lv-ahead">What happens when you press Run, in four steps:</p>}
        <Story mode={mode} states={states} stream={stream} policy={policy} running={running} />
        <Advanced />
      </section>
    </main>
  );
}
