"use client";

import { useSim } from "@/components/SimProvider";
import type { DemoPhoneRun, DemoStep, DemoStepStatus } from "@/lib/demo-phone-types";
import { FLAG_EXPERIMENT } from "@/lib/sim";
import { useNow } from "./shared";
import "./phone.css";

// The presenter's real phone, alongside the simulated orders. Sarvam cannot report "ringing" live:
// a call goes placing -> queued ("should ring now") and only reports its outcome about a minute
// after hang-up, so the copy here never claims the phone "is ringing".

const clock = (t: number | undefined) => (t ? new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).toLowerCase() : null);

/** When a step first reached any of these statuses. */
function firstAt(step: DemoStep, statuses: DemoStepStatus[]): number | undefined {
  return step.history.find((h) => statuses.includes(h.status))?.at;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function Handset() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
    </svg>
  );
}

function Bubble() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z" />
    </svg>
  );
}

// ---------- the AI call ----------

type CallLook = "dial" | "ring" | "talk" | "done" | "miss" | "fail" | "off";

function callLook(s: DemoStepStatus): CallLook {
  switch (s) {
    case "placing":
      return "dial";
    case "queued":
    case "ringing":
      return "ring";
    case "in_progress":
      return "talk";
    case "completed":
      return "done";
    case "no_answer":
      return "miss";
    case "off":
      return "off";
    default:
      return "fail";
  }
}

function CallCard({ run, live }: { run: DemoPhoneRun; live: boolean }) {
  const step = run.call;
  const look = callLook(step.status);
  const now = useNow(live && (look === "ring" || look === "talk"), 1000);
  const placedAt = firstAt(step, ["queued", "ringing", "in_progress", "completed", "no_answer"]);
  const endedAt = firstAt(step, ["completed", "no_answer", "failed"]);
  const final = look === "done" || look === "miss" || look === "fail";
  const outcome = look === "done" ? "Call ended" : look === "miss" ? "No answer" : look === "fail" ? "Did not connect" : "Outcome";

  const rows: {
    key: string;
    label: string;
    at: number | null | undefined;
    state: "on" | "now" | "wait" | "bad";
  }[] = [
    {
      key: "dial",
      label: "Dialled through Sarvam AI",
      at: firstAt(step, ["placing"]) ?? run.startedAt,
      state: look === "dial" ? "now" : look === "fail" && !placedAt ? "bad" : "on",
    },
    {
      key: "ring",
      label: look === "talk" ? "Picked up, the agent is talking" : "Your phone should ring now",
      at: placedAt,
      state: look === "ring" || look === "talk" ? "now" : placedAt ? "on" : "wait",
    },
    {
      key: "end",
      label: outcome,
      at: endedAt,
      state: final ? (look === "done" ? "on" : "bad") : "wait",
    },
  ];

  if (look === "off") {
    return (
      <article className="pp-col pp-off">
        <div className="pp-colh">
          <span className="pp-ic pp-ic-call" aria-hidden="true">
            <Handset />
          </span>
          <div>
            <b>AI voice call</b>
            <span>Not part of this run</span>
          </div>
        </div>
        <p className="pp-msg">
          <b>{step.label}</b>
          {step.detail && <span>{step.detail}</span>}
        </p>
      </article>
    );
  }

  return (
    <article className={"pp-col pp-call is-" + look}>
      <div className="pp-colh">
        <span className="pp-ic pp-ic-call" aria-hidden="true">
          <Handset />
        </span>
        <div>
          <b>AI voice call</b>
          <span>From the PrepaidPilot agent, by Sarvam AI</span>
        </div>
      </div>

      <div className="pp-stage">
        <div className="pp-orb" aria-hidden="true">
          <i className="r1" />
          <i className="r2" />
          <i className="r3" />
          <span className="pp-dev">
            {look === "done" ? (
              <svg viewBox="0 0 24 24" className="pp-ck">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            ) : look === "fail" || look === "miss" ? (
              <span className="pp-bang">{look === "miss" ? "–" : "!"}</span>
            ) : look === "talk" ? (
              <span className="pp-eq">
                <i />
                <i />
                <i />
                <i />
              </span>
            ) : (
              <Handset />
            )}
          </span>
        </div>
        <div className="pp-now" key={step.status}>
          <b>{step.label}</b>
          {step.detail && <span>{step.detail}</span>}
          {(look === "ring" || look === "talk") && placedAt && now > 0 && (
            <small>Placed {mmss(now - placedAt)} ago.</small>
          )}
          {look === "miss" && !step.detail && <span>Nobody picked up this time. The WhatsApp still went out.</span>}
        </div>
      </div>

      <ol className="pp-steps">
        {rows.map((r) => (
          <li key={r.key} className={r.state}>
            <i aria-hidden="true" />
            <span>{r.label}</span>
            <time>{r.at ? clock(r.at) : r.state === "now" ? "now" : ""}</time>
          </li>
        ))}
      </ol>

      {run.script && (
        <figure className="pp-quote">
          <figcaption>The AI agent opens with:</figcaption>
          <blockquote>{run.script}</blockquote>
        </figure>
      )}
    </article>
  );
}

// ---------- the WhatsApp message ----------

/** WhatsApp's own marks: clock while pending, one grey tick sent, two grey delivered, two blue read. */
function Ticks({ status }: { status: DemoStepStatus }) {
  if (status === "placing" || status === "queued") {
    return (
      <svg className="pp-tk pend" viewBox="0 0 16 16" role="img" aria-label="Sending">
        <circle cx="8" cy="8" r="5.5" />
        <path d="M8 5v3.2l2 1.3" />
      </svg>
    );
  }
  if (status === "failed") {
    return (
      <span className="pp-tk-fail" role="img" aria-label="Not delivered">
        !
      </span>
    );
  }
  const two = status === "delivered" || status === "read";
  const label = status === "read" ? "Read" : two ? "Delivered" : "Sent";
  return (
    <svg className={"pp-tk" + (status === "read" ? " read" : "")} viewBox="0 0 20 12" role="img" aria-label={label}>
      <path className="t1" d="M1.5 6.6l3.2 3.2L11.2 2.4" />
      {two && <path className="t2" d="M7.6 9.2l.6.6L14.7 2.4" />}
    </svg>
  );
}

function WhatsAppCard({ run }: { run: DemoPhoneRun }) {
  const step = run.whatsapp;
  const s = step.status;

  if (s === "off") {
    return (
      <article className="pp-col pp-off">
        <div className="pp-colh">
          <span className="pp-ic pp-ic-wa" aria-hidden="true">
            <Bubble />
          </span>
          <div>
            <b>WhatsApp message</b>
            <span>Not part of this run</span>
          </div>
        </div>
        <p className="pp-msg">
          <b>{step.label}</b>
          {step.detail && <span>{step.detail}</span>}
        </p>
      </article>
    );
  }

  const sentAt = firstAt(step, ["sent", "delivered", "read"]);
  const deliveredAt = firstAt(step, ["delivered", "read"]);
  const readAt = firstAt(step, ["read"]);
  const failed = s === "failed";
  const receipts = [
    { key: "sent", label: "Sent", at: sentAt, blue: false },
    { key: "delivered", label: "Delivered", at: deliveredAt, blue: false },
    { key: "read", label: "Read", at: readAt, blue: true },
  ];

  return (
    <article className={"pp-col pp-wa" + (failed ? " is-fail" : "")}>
      <div className="pp-colh">
        <span className="pp-ic pp-ic-wa" aria-hidden="true">
          <Bubble />
        </span>
        <div>
          <b>WhatsApp message</b>
          <span>{step.label}</span>
        </div>
      </div>

      <div className="pp-chat">
        <div className="pp-chat-h">
          <span className="pp-av" aria-hidden="true">
            PP
          </span>
          <div>
            <b>PrepaidPilot</b>
            <span>to {run.phoneMasked}</span>
          </div>
        </div>
        <div className="pp-wall">
          {run.message ? (
            <div className="pp-bub">
              <p>{run.message}</p>
              <span className="pp-meta">
                <time>{clock(step.history[0]?.at ?? run.startedAt)}</time>
                <Ticks status={s} />
              </span>
            </div>
          ) : (
            <div className="pp-bub pp-bub-empty">Writing the message…</div>
          )}
          {failed && (
            <p className="pp-nd">
              <b>Not delivered.</b> {step.detail ?? "The message did not reach the phone."}
            </p>
          )}
        </div>
      </div>

      {!failed && (
        <dl className="pp-info" aria-label="Message info">
          {receipts.map((r) => (
            <div key={r.key} className={r.at ? "on" : ""}>
              <dt>
                <svg className={"pp-tk" + (r.blue ? " read" : "")} viewBox="0 0 20 12" aria-hidden="true">
                  <path className="t1" d="M1.5 6.6l3.2 3.2L11.2 2.4" />
                  {r.key !== "sent" && <path className="t2" d="M7.6 9.2l.6.6L14.7 2.4" />}
                </svg>
                {r.label}
              </dt>
              <dd>{r.at ? clock(r.at) : "waiting"}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}

function FlagNote() {
  return (
    <p className="pp-flag">
      <span className="pp-chip">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
        </svg>
        <code>{FLAG_EXPERIMENT}</code>
      </span>
      <span>The WhatsApp text and the call&apos;s offer come from this flag&apos;s variants in Flagsmith. Change the flag, they change; no redeploy.</span>
    </p>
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
      <section className="pp pp-quiet" aria-labelledby="pp-title">
        <div className="pp-head">
          <span className="pp-real">
            <i aria-hidden="true" />
            Real, not simulated
          </span>
          <h3 id="pp-title">When you press Run, the presenter&apos;s phone joins in</h3>
          <p>
            The orders are simulated, but for the demo the presenter&apos;s own number is added to the list. It gets a real AI voice call and a real WhatsApp,
            worded by the Flagsmith flag.
          </p>
        </div>
        <FlagNote />
      </section>
    );
  }

  const live = !["completed", "no_answer", "failed", "off"].includes(run.call.status);
  const sending = run.call.status === "placing" || run.whatsapp.status === "placing";
  return (
    <section className="pp" aria-labelledby="pp-title" aria-live="polite">
      <div className="pp-head">
        <span className="pp-real">
          <i aria-hidden="true" />
          Real, not simulated
        </span>
        <h3 id="pp-title">
          {sending ? "A real call and a real WhatsApp are on their way to the presenter\u2019s phone" : "A real call and a real WhatsApp just went to the presenter\u2019s phone"}
        </h3>
        <p className="pp-to">
          <span className="pp-num">{run.phoneMasked}</span>
          <span>One of the shoppers in this run. The nudges run on all your shoppers; for the demo, the presenter&apos;s own number is on the list.</span>
        </p>
      </div>
      <div className="pp-grid">
        <CallCard run={run} live={live} />
        <WhatsAppCard run={run} />
      </div>
      <FlagNote />
    </section>
  );
}
