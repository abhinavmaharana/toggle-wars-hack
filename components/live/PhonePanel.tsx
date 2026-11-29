"use client";

import { useSim } from "@/components/SimProvider";
import type { DemoStep, DemoStepStatus } from "@/lib/demo-phone-types";

const CALL_STAGES = ["Placing", "Ringing", "In call", "Ended"] as const;
const WA_STAGES = ["Sending", "Sent", "Delivered", "Read"] as const;

const CALL_AT: Partial<Record<DemoStepStatus, number>> = { placing: 0, queued: 0, ringing: 1, in_progress: 2, completed: 3 };
const WA_AT: Partial<Record<DemoStepStatus, number>> = { placing: 0, queued: 0, sent: 1, delivered: 2, read: 3 };
const BAD: ReadonlySet<DemoStepStatus> = new Set(["failed", "no_answer"]);
const DONE: ReadonlySet<DemoStepStatus> = new Set(["completed", "read"]);

/** How far a step got: its own stage, or for a failure the furthest stage in its history. */
function reached(step: DemoStep, at: Partial<Record<DemoStepStatus, number>>): number {
  const own = at[step.status];
  if (own !== undefined) return own;
  return step.history.reduce((m, h) => Math.max(m, at[h.status] ?? -1), -1);
}

function Ticks({ n, read }: { n: number; read?: boolean }) {
  return (
    <span className={"lv-ticks" + (read ? " read" : "")} aria-hidden="true">
      {n >= 2 ? "✓✓" : "✓"}
    </span>
  );
}

function Track({ step, kind }: { step: DemoStep; kind: "call" | "wa" }) {
  const stages = kind === "call" ? CALL_STAGES : WA_STAGES;
  const at = reached(step, kind === "call" ? CALL_AT : WA_AT);
  const bad = BAD.has(step.status);
  const off = step.status === "off";
  const done = DONE.has(step.status);
  return (
    <ol className={"lv-track" + (bad ? " bad" : "") + (off ? " off" : "")}>
      {stages.map((s, i) => {
        const cls = i < at || (i === at && done) ? "on" : i === at && !bad && !off ? "now" : "";
        return (
          <li key={s} className={cls}>
            <i aria-hidden="true" />
            <span>
              {s}
              {kind === "wa" && i >= 1 && i <= at && <Ticks n={i} read={i === 3} />}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The presenter's real phone, alongside the simulated orders: one real AI call and one real WhatsApp
 * message, placed for this run with the script and message stored in Flagsmith. Hidden for public
 * visitors and when the server has no presenter phone configured.
 */
export function PhonePanel({ preview }: { preview: boolean }) {
  const { phone } = useSim();
  if (!phone || !phone.configured.phone || !phone.canCall) return null;
  const run = phone.run;
  if (!run) {
    if (!preview) return null;
    return (
      <div className="lv-phone quiet">
        <div className="lv-ph-h">
          <span className="lv-real">Real</span>
          <b>The presenter&apos;s phone joins in</b>
        </div>
        <p>When the run starts, one real AI call and one real WhatsApp message go to the presenter&apos;s own phone, using the call script and message stored in Flagsmith. The other orders stay simulated.</p>
      </div>
    );
  }
  return (
    <div className="lv-phone" aria-live="polite">
      <div className="lv-ph-h">
        <span className="lv-real">Real</span>
        <b>Meanwhile, on the presenter&apos;s phone</b>
      </div>
      <p>Alongside the simulated orders, this run placed one real AI call and one real WhatsApp message to the presenter&apos;s own phone. Both use words stored in Flagsmith.</p>
      <div className="lv-ph-grid">
        {phone.configured.call && (
          <div className="lv-ph-col">
            <div className="lv-ph-t">
              <span className="ic ic-call" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
                </svg>
              </span>
              <div>
                <b>AI voice call</b>
                <span>{run.call.label}</span>
              </div>
            </div>
            <Track step={run.call} kind="call" />
            {run.call.detail && <small className="lv-ph-d">{run.call.detail}</small>}
            {run.script && (
              <figure className="lv-quote">
                <figcaption>The call opens with</figcaption>
                <blockquote>{run.script}</blockquote>
              </figure>
            )}
          </div>
        )}
        {phone.configured.whatsapp && (
          <div className="lv-ph-col">
            <div className="lv-ph-t">
              <span className="ic ic-wa" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z" />
                </svg>
              </span>
              <div>
                <b>WhatsApp message</b>
                <span>{run.whatsapp.label}</span>
              </div>
            </div>
            <Track step={run.whatsapp} kind="wa" />
            {run.whatsapp.detail && <small className="lv-ph-d">{run.whatsapp.detail}</small>}
            {run.message && (
              <div className="lv-bub">
                {run.message}
                <span className="lv-bub-m">
                  {WA_AT[run.whatsapp.status] !== undefined && (WA_AT[run.whatsapp.status] ?? 0) >= 1 && (
                    <Ticks n={WA_AT[run.whatsapp.status] ?? 1} read={run.whatsapp.status === "read"} />
                  )}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
