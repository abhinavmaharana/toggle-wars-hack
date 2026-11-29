"use client";

import { PolicyChart } from "@/components/PolicyChart";
import { useSim } from "@/components/SimProvider";
import { MIN_ARM_ORDERS, type Policy } from "@/lib/policy";
import { ARMS, COLORS, FLAG_EXPERIMENT, FLAG_POLICY, MONTHLY_ORDERS, SPLIT, inr, lift, netPerOrder, rate, type OrderEvent } from "@/lib/sim";
import { PhonePanel } from "./PhonePanel";
import { LANES, Lock, Num, chance, count, pct, signed, type Mode } from "./shared";

/** Placeholder for a number that will arrive once orders do. */
function Skel({ big }: { big?: boolean }) {
  return <span className={"lv-skel" + (big ? " big" : "")} aria-label="not measured yet" />;
}

export type StepState = "preview" | "active" | "done" | "idle";

function Step({
  n,
  title,
  intro,
  state,
  live,
  children,
}: {
  n: number;
  title: string;
  intro: React.ReactNode;
  state: StepState;
  live?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={"lv-step " + state} id={`live-step-${n}`} aria-labelledby={`live-step-${n}-t`} aria-current={state === "active" ? "step" : undefined}>
      <div className="lv-num" aria-hidden="true">
        {state === "done" ? (
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        ) : (
          n
        )}
      </div>
      <div className="lv-body">
        <div className="lv-head">
          <h2 id={`live-step-${n}-t`}>
            <span className="lv-sr">Step {n}: </span>
            {title}
            {live ? (
              <span className="lv-tag live">
                <i aria-hidden="true" />
                Happening now
              </span>
            ) : state === "active" ? (
              <span className="lv-tag now">Now</span>
            ) : state === "done" ? (
              <span className="lv-tag done">Done</span>
            ) : null}
          </h2>
          <p>{intro}</p>
        </div>
        {children}
      </div>
    </section>
  );
}

/* ---------- Step 1: orders arrive ---------- */

function Orders({ orders, rateNow, state, running }: { orders: OrderEvent[]; rateNow: number; state: StepState; running: boolean }) {
  const { sim } = useSim();
  const preview = state === "preview";
  return (
    <Step
      n={1}
      title="A shopper places a COD order"
      state={state}
      live={running}
      intro="Simulated shoppers check out choosing Cash on Delivery, about 25 at a time. Each order sends its cart value to Flagsmith, because the right nudge may depend on how big the cart is."
    >
      <div className="lv-panel lv-p1">
        <div className="lv-feedhead">
          <div>
            <b>{preview ? "0" : <Num v={sim.total} fmt={count} />}</b>
            <span>orders in this experiment</span>
          </div>
          <div>
            <b>{running && rateNow ? rateNow.toFixed(0) : "–"}</b>
            <span>orders a second</span>
          </div>
          <em className="lv-simtag">Simulated shoppers, never real people</em>
        </div>
        <ol className={"lv-feed" + (preview || orders.length === 0 ? " empty" : "")} aria-live="off">
          {preview || orders.length === 0
            ? [0, 1, 2].map((i) => (
                <li key={i} className="lv-ord ghost">
                  <span className="ic" aria-hidden="true" />
                  <span>
                    <b>COD order</b>
                    <small>cart value · anonymous shopper</small>
                  </span>
                </li>
              ))
            : orders.map((e) => (
                <li key={e.id} className="lv-ord">
                  <span className="ic" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2M9 20.5h.01M17 20.5h.01" />
                    </svg>
                  </span>
                  <span>
                    <b>{inr(e.cart)} cart</b>
                    <small>COD order #{e.id}, anonymous shopper</small>
                  </span>
                  <em>{e.failOpen ? "Flagsmith down" : "Cash on Delivery"}</em>
                </li>
              ))}
        </ol>
      </div>
    </Step>
  );
}

/* ---------- Step 2: Flagsmith sorts into lanes ---------- */

function Lanes({ lanes, state, running }: { lanes: OrderEvent[][]; state: StepState; running: boolean }) {
  const { sim, stage, outage } = useSim();
  const preview = state === "preview";
  const tot = sim.arms[0].n + sim.arms[1].n + sim.arms[2].n || 1;
  const split = preview ? "34% / 33% / 33%" : stage === 0 ? "everyone to Do nothing (kill switch)" : stage === 4 ? "the shipped rule, with 5% held back on Do nothing" : "34% / 33% / 33%";
  return (
    <Step
      n={2}
      title="Flagsmith picks a nudge"
      state={state}
      live={running}
      intro={
        <>
          The Flagsmith flag <code>{FLAG_EXPERIMENT}</code> puts each shopper in one of three lanes. Our code doesn&apos;t choose: the flag does. The same shopper always lands in the same lane, so nobody gets both nudges.
        </>
      }
    >
      <div className="lv-panel lv-p2">
        <div className="lv-flag">
          <code>{FLAG_EXPERIMENT}</code>
          <span>is splitting shoppers {split}</span>
        </div>
        <div className="lv-split" aria-hidden="true">
          {SPLIT.map((s, i) => (
            <i key={i} style={{ flexGrow: s, background: COLORS[i] }} />
          ))}
        </div>
        {outage && <p className="lv-warn">Flagsmith outage drill is on: new orders fail open to Do nothing and are left out of the measurement.</p>}
        <div className="lv-lanes">
          {LANES.map((l, i) => {
            const a = sim.arms[i];
            return (
              <div key={l.name} className="lv-lane" style={{ "--lc": l.color } as React.CSSProperties}>
                {lanes[i][0] && <i className="lv-flash" key={lanes[i][0].id} aria-hidden="true" />}
                <div className="lv-lh">
                  <b>{l.name}</b>
                  <span>{l.cost}</span>
                </div>
                <div className="lv-cnt">
                  <strong>{preview ? "0" : <Num v={a.n} fmt={count} />}</strong>
                  <span>shoppers{preview ? "" : `, ${pct(a.n / tot)} of all`}</span>
                </div>
                <ul className="lv-chips">
                  {(preview ? [] : lanes[i]).map((e) => (
                    <li key={e.id} className={"lv-chip" + (e.failOpen ? " fo" : e.converted ? " is-paid" : "")}>
                      <span>{inr(e.cart)}</span>
                      <em>{e.failOpen ? "not counted" : e.converted ? "paid upfront ✓" : "still COD"}</em>
                    </li>
                  ))}
                  {(preview || lanes[i].length === 0) && <li className="lv-chip ghost">{i === 0 ? "gets no message" : i === 1 ? "gets a WhatsApp" : "gets a phone call"}</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
      <PhonePanel preview={preview} />
    </Step>
  );
}

/* ---------- Step 3: what each lane earns ---------- */

function Measure({ state }: { state: StepState }) {
  const { sim } = useSim();
  const preview = state === "preview";
  const wa = Math.min(sim.arms[1].n, MIN_ARM_ORDERS);
  const ai = Math.min(sim.arms[2].n, MIN_ARM_ORDERS);
  const enough = wa >= MIN_ARM_ORDERS && ai >= MIN_ARM_ORDERS;
  const best = enough ? (netPerOrder(sim, 2) > netPerOrder(sim, 1) ? 2 : 1) : null;
  return (
    <Step
      n={3}
      title="We measure what each nudge earns"
      state={state}
      intro={
        <>
          A shopper who switches to paying upfront saves the shop the likely ₹250 loss of a refused parcel. From that we take off the ₹30 discount and the cost of the nudge. What&apos;s left is the money each lane saves per order, compared with doing nothing.
        </>
      }
    >
      <div className="lv-panel lv-p3">
        <div className="lv-meas">
          {LANES.map((l, i) => {
            const a = sim.arms[i];
            const s = lift(sim, i);
            const has = !preview && a.n > 0;
            const tone = s.lo > 0 ? "ok" : s.hi < 0 ? "bad" : "mid";
            const verdict = s.lo > 0 ? "Proven better than doing nothing" : s.hi < 0 ? "Worse than doing nothing" : "Too early to call";
            return (
              <div key={l.name} className={"lv-res" + (best === i ? " best" : "")} style={{ "--lc": l.color } as React.CSSProperties}>
                {best === i && <span className="lv-best">Earns the most per order</span>}
                <h3>{l.name}</h3>
                <div className="lv-metric">
                  <b>{has ? <Num v={rate(sim, i) * 100} fmt={(x) => `${x.toFixed(1)}%`} /> : <Skel />}</b>
                  <span>of shoppers paid upfront{i === 0 ? ", with no nudge at all" : ""}</span>
                </div>
                <div className="lv-metric">
                  <b>{has ? <Num v={netPerOrder(sim, i)} fmt={(x) => "₹" + x.toFixed(2)} /> : <Skel />}</b>
                  <span>saved per order, after the discount{i ? " and the nudge" : ""}</span>
                </div>
                {i === 0 ? (
                  <p className="lv-vs base">Some shoppers pay upfront on their own. This is the number each nudge has to beat.</p>
                ) : (
                  <p className={"lv-vs " + (has ? tone : "")}>
                    {has ? (
                      <>
                        <b>{signed(s.netD)} per order</b> compared with doing nothing.
                        <span className={"tg " + tone}>{verdict}</span>
                        <small>{chance(s.win)} chance it really beats doing nothing.</small>
                      </>
                    ) : (
                      "Compared with doing nothing once orders arrive."
                    )}
                  </p>
                )}
                <small className="lv-n">{has ? `From ${count(a.n)} orders` : "No orders yet"}</small>
              </div>
            );
          })}
        </div>
        <div className="lv-enough">
          <div className="lv-eh">
            <b>{enough ? "Enough orders to be sure" : "Collecting enough orders to be sure"}</b>
            <span>
              A handful of lucky orders could make either nudge look great. So we wait until each nudge lane has {MIN_ARM_ORDERS} orders before drawing the rule.
            </span>
          </div>
          {[1, 2].map((i) => {
            const n = i === 1 ? wa : ai;
            return (
              <div key={i} className="lv-prog" style={{ "--lc": COLORS[i] } as React.CSSProperties}>
                <span>{LANES[i].short}</span>
                <span className="tr" role="progressbar" aria-label={`${ARMS[i]} orders`} aria-valuemin={0} aria-valuemax={MIN_ARM_ORDERS} aria-valuenow={n}>
                  <i style={{ width: `${(n / MIN_ARM_ORDERS) * 100}%` }} />
                </span>
                <b>
                  {n} / {MIN_ARM_ORDERS}
                </b>
              </div>
            );
          })}
        </div>
      </div>
    </Step>
  );
}

/* ---------- Step 4: the rule ---------- */

function Rule({ state, policy, mode }: { state: StepState; policy: Policy; mode: Mode }) {
  const { sim, deployed, stage, unlocked, rollOut, toggleRun, starting, running } = useSim();
  const t = deployed ?? policy.threshold;
  const lakh = (policy.gainMonthly / 100000).toFixed(1);
  const per = policy.perOrder;
  const rows: [string, number | null, string][] = [
    ["Always do nothing", per ? per.control : null, ""],
    ["Always send WhatsApp", per ? per.whatsapp : null, "o"],
    ["Always place an AI call", per ? per.ai : null, "i"],
    ["Follow the rule", per ? per.policy : null, "p"],
  ];
  const top = per ? Math.max(per.control, per.whatsapp, per.ai, per.policy, 1) : 1;
  const left = Math.max(0, MIN_ARM_ORDERS - sim.arms[1].n) + Math.max(0, MIN_ARM_ORDERS - sim.arms[2].n);

  const sentence =
    !policy.ready || t === null ? null : policy.mode === "all_ai" ? (
      <>
        Place an <span className="ai">AI call</span> at every cart value.
      </>
    ) : policy.mode === "all_whatsapp" ? (
      <>
        Send a <span className="wa">WhatsApp</span> at every cart value.
      </>
    ) : (
      <>
        <span className="ai">AI call</span> for carts of {inr(t)} and up. <span className="wa">WhatsApp</span> below.
      </>
    );

  return (
    <Step
      n={4}
      title="The rule"
      state={state}
      intro={
        <>
          The AI call costs more but persuades more shoppers as the cart grows. Where its line crosses WhatsApp&apos;s is the cart value where the call starts paying for itself. That cut-off becomes the rule, shipped to Flagsmith as a second flag, <code>{FLAG_POLICY}</code>.
        </>
      }
    >
      <div className="lv-panel lv-p4">
        <p className={"lv-rule" + (sentence ? " in" : "")} key={sentence ? `r-${policy.mode}-${t}` : "wait"}>
          {sentence ?? (state === "preview" ? "Your rule will appear here." : `Drawing the rule… ${left} more orders needed in the nudge lanes.`)}
        </p>
        {sentence && running && mode !== "shipped" && (
          <p className="lv-settle">Still settling: the cut-off firms up as more orders arrive. Let it run, or ship it now.</p>
        )}
        <div className="lv-rulegrid">
          <div className="lv-chartbox">
            <PolicyChart sim={sim} deployed={deployed} />
            <div className="legend">
              <span>
                <i style={{ background: COLORS[1] }} />
                WhatsApp message
              </span>
              <span>
                <i style={{ background: COLORS[2] }} />
                AI voice call
              </span>
              <span className="mut">Money saved per order (up) by cart value (across). Dots are measured, lines are the trend.</span>
            </div>
          </div>
          <div className="lv-money">
            <div className="lv-mbig">
              {policy.ready ? <b>₹{lakh} lakh</b> : <Skel big />}
              <span>
                a month saved by following the rule instead of doing nothing, for a shop with {count(MONTHLY_ORDERS)} COD orders a month. An estimate from simulated orders.
              </span>
            </div>
            <div className="k">Saved per 100 COD orders if you…</div>
            <div className="strat">
              {rows.map(([name, v, cls]) => (
                <div key={name} className={"sr " + cls}>
                  <div className="sn">
                    <span>{name}</span>
                    <b>{v === null ? <Skel /> : inr(v * 100)}</b>
                  </div>
                  <div className="tr">
                    <i style={{ width: `${v === null ? 0 : Math.max(2, (v / top) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
            {policy.ready && policy.overBestSingle100 > 0 && (
              <p className="lv-more">
                The rule beats always using the better single nudge by {inr(policy.overBestSingle100)} per 100 orders.
              </p>
            )}
          </div>
        </div>

        {mode === "shipped" && deployed !== null ? (
          <div className="lv-shipped" role="status">
            <div className="lv-sh-top">
              <span className="ck" aria-hidden="true">
                ✓
              </span>
              <div>
                <b>
                  Shipped. <code>{FLAG_POLICY}</code> = {deployed} in Flagsmith.
                </b>
                <span>Every new order now reads this flag: no redeploy. The experiment has ended.</span>
              </div>
            </div>
            <div className="lv-hold" aria-label="95% follow the rule, 5% held back">
              <i style={{ flexGrow: 95 }}>95% follow the rule</i>
              <i style={{ flexGrow: 5 }} />
            </div>
            <p>
              5% of shoppers stay on Do nothing as a holdout, so the gain keeps being measured. To undo, use the kill switch under &ldquo;For the curious&rdquo; below.
            </p>
            <button className="btn" onClick={toggleRun} disabled={starting}>
              {starting ? "Starting…" : "Run a fresh experiment"}
            </button>
          </div>
        ) : stage === 3 || mode === "preview" || mode === "starting" ? (
          <div className="lv-ship">
            <button
              className={"lv-shipbtn" + (policy.ready ? (unlocked ? "" : " locked") : " wait")}
              onClick={policy.ready ? rollOut : undefined}
              disabled={!policy.ready}
            >
              {policy.ready && !unlocked && <Lock />}
              {policy.ready ? `Ship it to Flagsmith: ${FLAG_POLICY} = ${t}` : "Ship it to Flagsmith"}
            </button>
            <span>
              {policy.ready
                ? unlocked
                  ? "Ends the experiment and writes the cut-off to Flagsmith. 95% of shoppers follow the rule, 5% stay on Do nothing as a check."
                  : "Shipping changes the live flag, so it needs the presenter's passcode."
                : "Available once the rule is drawn."}
            </span>
          </div>
        ) : (
          <p className="lv-ended">This experiment has ended, so these are its final numbers. Run a fresh experiment to draw and ship a new rule.</p>
        )}
      </div>
    </Step>
  );
}

export function Story({
  mode,
  states,
  stream,
  policy,
  running,
}: {
  mode: Mode;
  states: [StepState, StepState, StepState, StepState];
  stream: { orders: OrderEvent[]; lanes: OrderEvent[][]; rate: number };
  policy: Policy;
  running: boolean;
}) {
  return (
    <div className="lv-story" id="live-steps">
      <Orders orders={stream.orders} rateNow={stream.rate} state={states[0]} running={running} />
      <Lanes lanes={stream.lanes} state={states[1]} running={running} />
      <Measure state={states[2]} />
      <Rule state={states[3]} policy={policy} mode={mode} />
    </div>
  );
}
