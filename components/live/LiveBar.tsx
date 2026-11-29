"use client";

import { useSim } from "@/components/SimProvider";
import { FLAG_POLICY, inr } from "@/lib/sim";
import { count, type Mode } from "./shared";

const STATE: Record<Exclude<Mode, "preview" | "starting">, { cls: string; word: string }> = {
  live: { cls: "on", word: "Live" },
  paused: { cls: "paused", word: "Paused" },
  ended: { cls: "paused", word: "Ended" },
  shipped: { cls: "done", word: "Rule live" },
};

/** Sticky status bar once a run exists: what is happening, how much, and the controls. */
export function LiveBar({ mode, rate, now }: { mode: Exclude<Mode, "preview" | "starting">; rate: number; now: { step: number; text: string } | null }) {
  const { experimentId, sim, starting, resetting, toggleRun, reset, deployed, running } = useSim();
  const s = resetting ? { cls: "paused", word: "Resetting…" } : STATE[mode];
  const primary = running ? "Pause" : starting ? "Starting…" : mode === "paused" ? "Resume" : "Run a fresh experiment";
  return (
    <div className={"lv-bar " + s.cls} role="region" aria-label="Experiment status">
      <div className="lv-live">
        <i aria-hidden="true" />
        <span>{s.word}</span>
      </div>
      <div className="lv-stat lv-exp">
        <b>{mode === "shipped" ? `${FLAG_POLICY} = ${inr(deployed ?? 0)}` : experimentId ? `#${experimentId}` : "Starting"}</b>
        <span>
          {mode === "shipped" ? "set in Flagsmith" : mode === "ended" ? <><span className="lv-long">last </span>Flagsmith<span className="lv-long"> experiment</span></> : <>Flagsmith<span className="lv-long"> experiment</span></>}
        </span>
      </div>
      <div className="lv-stat lv-tot">
        <b>{count(sim.total)}</b>
        <span>
          <span className="lv-long">simulated </span>orders measured
        </span>
      </div>
      {running && (
        <div className="lv-stat lv-rate">
          <b>{rate ? rate.toFixed(0) : "…"}</b>
          <span>orders a second</span>
        </div>
      )}
      {now && !resetting && (
        <a className="lv-now" href={`#live-step-${now.step}`}>
          <em>Step {now.step}</em>
          {now.text}
        </a>
      )}
      <div className="lv-acts">
        <button className={"btn" + (running ? " lv-ico" : " p")} onClick={toggleRun} disabled={starting || resetting} aria-label={primary} title={primary}>
          {running ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 4.5v15l12.5-7.5z" />
            </svg>
          )}
          <span className="lv-bl">{primary}</span>
        </button>
        <button className="btn lv-ico" onClick={reset} disabled={starting || resetting} aria-label="Reset" title="Reset: end the experiment and clear the numbers">
          <svg className="lv-stroke" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />
          </svg>
          <span className="lv-bl">Reset</span>
        </button>
      </div>
    </div>
  );
}
