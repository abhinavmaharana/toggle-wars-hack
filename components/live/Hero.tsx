"use client";

import { COST, OFFER_INR, RTO_SAVED, inr, inr2 } from "@/lib/sim";
import { useSim } from "@/components/SimProvider";
import { useReducedMotion } from "@/components/useTween";
import { LANES, useNow, type Mode } from "./shared";
import "./hero.css";

/** The question, the stakes, and the one button that starts everything. */
export function Hero({ mode, onRun }: { mode: Mode; onRun: () => void }) {
  const { starting, startingAt, loaded } = useSim();
  const now = useNow(starting);
  const waited = starting && startingAt && now ? (now - startingAt) / 1000 : 0;
  const showCta = mode === "preview" || mode === "starting";
  const busy = showCta && starting;

  return (
    <header className={"hx" + (mode === "live" ? " is-live" : "")} id="live-hero">
      <div className="hx-main">
        <p className="hx-tag">
          <i aria-hidden="true" />
          {mode === "live" ? "Running now on Flagsmith, simulated shoppers" : "Real Flagsmith experiment, simulated shoppers"}
        </p>
        <h1>When is a ₹5.50 AI call worth it, and when is a ₹0.75 WhatsApp enough?</h1>
        <p className="hx-lede">
          Every Cash-on-Delivery parcel refused at the door costs a shop about {inr(RTO_SAVED)}. A {inr(OFFER_INR)} discount for paying upfront prevents it, if someone tells the shopper. This page runs the experiment that finds the cheapest reminder that works, at every cart value.
        </p>

        <div className={"hx-cta" + (showCta ? "" : " gone")} inert={!showCta}>
          <div className="hx-cta-in">
            <button className={"hx-run" + (busy ? " busy" : "")} onClick={onRun} disabled={starting || !showCta} aria-describedby="hx-run-sub">
              <span className="hx-disc" aria-hidden="true">
                <svg className="hx-play" viewBox="0 0 24 24">
                  <path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z" />
                </svg>
                <span className="hx-spin" />
              </span>
              <span className="hx-label">
                <span className="hx-l1" aria-hidden={busy}>
                  Run the experiment
                </span>
                <span className="hx-l2" aria-hidden={!busy}>
                  Starting in Flagsmith…
                </span>
              </span>
              <span className="hx-time" aria-hidden="true">
                about 1 min
              </span>
              <span className="hx-fill" aria-hidden="true" />
            </button>
            <p className="hx-sub" id="hx-run-sub" role="status" aria-live="polite">
              {busy
                ? waited > 4
                  ? "The server may be waking up after a quiet spell. The first start can take up to 30 seconds."
                  : "Creating the experiment in Flagsmith and splitting shoppers 34 / 33 / 33."
                : loaded
                  ? "Sends simulated orders through the real Flagsmith flag. No real customers are contacted, and you can pause any time."
                  : "Connecting to the server…"}
            </p>
          </div>
        </div>
      </div>

      <aside className="hx-map" aria-labelledby="hx-map-h">
        <h2 id="hx-map-h">What happens to every order</h2>
        <Flow />
        <p className="hx-cap">Each order carries its cart value. Flagsmith&apos;s flag puts the shopper in one of three lanes, and the run measures what each lane saves after paying for itself.</p>
        <dl className="hx-money">
          <div>
            <dt>Refused COD parcel</dt>
            <dd>{inr(RTO_SAVED)} lost</dd>
          </div>
          <div>
            <dt>Discount for paying upfront</dt>
            <dd>{inr(OFFER_INR)}</dd>
          </div>
        </dl>
        <p className="hx-est">All money figures are estimates.</p>
      </aside>
    </header>
  );
}

/* ---------- the flow diagram: orders → the flag → three lanes ---------- */

const W = 360;
const LANE_X = [62, 180, 298];
const LANE_Y = 214;
const NODE_Y = 124;
/** Cart values and lanes for the pills that loop through the diagram. Lanes are 0 nothing, 1 WhatsApp, 2 AI call. */
const PILLS: { v: string; lane: number }[] = [
  { v: "₹640", lane: 1 },
  { v: "₹1,820", lane: 2 },
  { v: "₹980", lane: 0 },
  { v: "₹2,450", lane: 2 },
  { v: "₹420", lane: 0 },
  { v: "₹1,150", lane: 1 },
];
const GAP = 1.5;
const DUR = GAP * PILLS.length;
const INK = "#0d1226";

function wire(lane: number) {
  const x = LANE_X[lane];
  return `M180 30 V${NODE_Y} C180 ${NODE_Y + 50} ${x} ${LANE_Y - 50} ${x} ${LANE_Y - 4}`;
}

/** A small animated diagram. Plain SVG with SMIL, so it costs nothing to load; still when the visitor prefers reduced motion. */
function Flow() {
  const reduced = useReducedMotion();
  const costs = ["free", inr2(COST[1]), inr2(COST[2])];
  // Share of the trip spent before reaching the flag node, per lane (straight drop vs. curved branch).
  const atNode = (lane: number) => (lane === 1 ? 0.5 : 0.38);

  return (
    <svg className="hx-flow" viewBox={`0 0 ${W} 286`} role="img" aria-label="Simulated orders go into the Flagsmith flag cod_intervention, which sends each shopper to one of three lanes: do nothing (free), a WhatsApp message (₹0.75) or an AI voice call (₹5.50).">
      <text className="hx-f-src" x="180" y="14" textAnchor="middle">
        Simulated COD orders
      </text>

      {[0, 1, 2].map((l) => (
        <path key={l} className="hx-f-wire" d={wire(l)} style={{ stroke: LANES[l].color }} />
      ))}
      <path className="hx-f-trunk" d={`M180 22 V${NODE_Y}`} />

      {!reduced &&
        PILLS.map((p, i) => {
          const k = atNode(p.lane);
          const begin = `${-(DUR - i * GAP)}s`;
          const t = `0;0.1;${0.1 + 0.5 * k};${0.2 + 0.5 * k};0.82;1`;
          return (
            <g key={i} className="hx-f-pill" opacity="0">
              <rect x="-29" y="-11" width="58" height="22" rx="11" fill={INK}>
                <animate attributeName="fill" values={`${INK};${LANES[p.lane].color}`} keyTimes={`0;${0.15 + 0.5 * k}`} calcMode="discrete" dur={`${DUR}s`} begin={begin} repeatCount="indefinite" />
              </rect>
              <text y="4" textAnchor="middle">
                {p.v}
              </text>
              <animateMotion path={wire(p.lane)} keyPoints={`0;0;${k};${k};1;1`} keyTimes={t} calcMode="linear" dur={`${DUR}s`} begin={begin} repeatCount="indefinite" />
              <animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;0.06;0.8;0.86;1" dur={`${DUR}s`} begin={begin} repeatCount="indefinite" />
            </g>
          );
        })}

      <g className="hx-f-node">
        <rect x="88" y={NODE_Y - 26} width="184" height="52" rx="16" />
        <text className="hx-f-n1" x="180" y={NODE_Y - 5} textAnchor="middle">
          Flagsmith flag
        </text>
        <text className="hx-f-n2" x="180" y={NODE_Y + 13} textAnchor="middle">
          cod_intervention
        </text>
      </g>

      {[0, 1, 2].map((l) => (
        <g key={l} className="hx-f-lane">
          <rect x={LANE_X[l] - 56} y={LANE_Y} width="112" height="64" rx="14" style={{ stroke: LANES[l].color }} />
          {!reduced &&
            PILLS.map((p, i) =>
              p.lane === l ? (
                <rect key={i} className="hx-f-hit" x={LANE_X[l] - 56} y={LANE_Y} width="112" height="64" rx="14" opacity="0" style={{ fill: LANES[l].color }}>
                  <animate attributeName="opacity" values="0;0;.16;0" keyTimes="0;0.78;0.84;1" dur={`${DUR}s`} begin={`${-(DUR - i * GAP)}s`} repeatCount="indefinite" />
                </rect>
              ) : null,
            )}
          <circle cx={LANE_X[l] - 38} cy={LANE_Y + 22} r="4.5" style={{ fill: LANES[l].color }} />
          <text className="hx-f-l1" x={LANE_X[l] - 28} y={LANE_Y + 26}>
            {["Do nothing", "WhatsApp", "AI call"][l]}
          </text>
          <text className="hx-f-l2" x={LANE_X[l] - 42} y={LANE_Y + 48}>
            {costs[l]}
            {l > 0 ? " each" : ""}
          </text>
        </g>
      ))}
    </svg>
  );
}
