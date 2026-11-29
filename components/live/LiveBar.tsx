"use client";

import { useSim } from "@/components/SimProvider";
import { FLAG_POLICY, inr } from "@/lib/sim";
import { Num, count, type Mode } from "./shared";
import "./hero.css";

type BarMode = Exclude<Mode, "preview" | "starting">;

const STATE: Record<BarMode, { cls: string; word: string }> = {
  live: { cls: "on", word: "Live" },
  paused: { cls: "paused", word: "Paused" },
  ended: { cls: "paused", word: "Ended" },
  shipped: { cls: "done", word: "Rule live" },
};

const STEPS = 4;
const rate0 = (x: number) => x.toFixed(0);

/** Sticky status bar once a run exists: is it running, how much has happened, which step, and the controls. */
export function LiveBar({ mode, rate, now }: { mode: BarMode; rate: number; now: { step: number; text: string } | null }) {
  const { experimentId, sim, starting, resetting, toggleRun, reset, deployed, running } = useSim();
  const s = resetting ? { cls: "resetting", word: "Resetting" } : starting ? { cls: "starting", word: "Starting" } : STATE[mode];
  const primary = running ? "Pause" : starting ? "Starting…" : mode === "paused" ? "Resume" : "Run a fresh experiment";
  const shipped = mode === "shipped";

  return (
    <div className={"lb " + s.cls} role="region" aria-label="Experiment status">
      <div className="lb-state" role="status">
        <i className="lb-dot" aria-hidden="true" />
        <span className="lb-word" key={s.word}>
          {s.word}
        </span>
      </div>

      <div className="lb-stat lb-tot">
        <b>
          <Num v={sim.total} fmt={count} />
        </b>
        <span>simulated orders</span>
      </div>

      {!shipped && (
        <div className={"lb-stat lb-rate" + (running ? "" : " off")} aria-hidden={!running}>
          <b>{running && rate ? <Num v={rate} fmt={rate0} /> : "0"}</b>
          <span>orders a second</span>
        </div>
      )}

      <div className="lb-stat lb-exp">
        <b>{shipped ? `${FLAG_POLICY} = ${inr(deployed ?? 0)}` : experimentId ? `#${experimentId}` : "…"}</b>
        <span>{shipped ? "set in Flagsmith" : mode === "ended" ? "last Flagsmith experiment" : "Flagsmith experiment"}</span>
      </div>

      {now && !resetting && (
        <a className="lb-now" href={`#live-step-${now.step}`} aria-label={`Step ${now.step} of ${STEPS}: ${now.text}. Jump to it.`}>
          <span className="lb-segs" aria-hidden="true">
            {Array.from({ length: STEPS }, (_, i) => {
              const n = i + 1;
              const cls = shipped || n < now.step ? "d" : n === now.step ? "a" : "";
              return <i key={n} className={cls} />;
            })}
          </span>
          <span className="lb-txt">
            <em>
              Step {now.step} of {STEPS}
            </em>
            <span key={now.text}>{now.text}</span>
          </span>
        </a>
      )}

      <div className="lb-acts">
        <button className={"lb-btn" + (running ? " ico" : " p")} onClick={toggleRun} disabled={starting || resetting} aria-label={primary} title={primary}>
          {running ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 4.5v15l12.5-7.5z" />
            </svg>
          )}
          <span className="lb-bl">{primary}</span>
        </button>
        <button className="lb-btn ico lb-rs" onClick={reset} disabled={starting || resetting} aria-label="Reset" title="Reset: end the experiment and clear the numbers">
          <svg className="lb-stroke" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />
          </svg>
          <span className="lb-bl">Reset</span>
        </button>
      </div>

      <span className="lb-run" aria-hidden="true" />
    </div>
  );
}
