"use client";

import { useEffect, useRef } from "react";
import { PolicyChart } from "@/components/PolicyChart";
import { useSim } from "@/components/SimProvider";
import { MIN_ARM_ORDERS, type Policy } from "@/lib/policy";
import { CART_MAX, CART_MIN, COLORS, FLAG_EXPERIMENT, FLAG_POLICY, MONTHLY_ORDERS, OFFER_INR, RTO_SAVED, inr, lift, netPerOrder, rate, type OrderEvent } from "@/lib/sim";
import { PhonePanel } from "./PhonePanel";
import { LANES, Lock, Num, chance, count, rs, shopperName, signed, type Mode } from "./shared";
import "./story.css";

export type StepState = "preview" | "active" | "done" | "idle";

type Css = React.CSSProperties & Record<`--${string}`, string | number>;

/** Placeholder for a number that will arrive once orders do. */
function Skel({ w = "3em" }: { w?: string }) {
  return <span className="ls-skel" style={{ width: w } as Css} aria-label="not measured yet" />;
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function Step({
  n,
  title,
  intro,
  state,
  running,
  children,
}: {
  n: number;
  title: string;
  intro: React.ReactNode;
  state: StepState;
  running: boolean;
  children: React.ReactNode;
}) {
  const tag =
    state === "active"
      ? running
        ? { cls: "live", text: "Happening now" }
        : { cls: "now", text: "Paused here" }
      : state === "done"
        ? { cls: "done", text: "Done" }
        : state === "idle" && running
          ? { cls: "next", text: "Up next" }
          : state === "preview"
            ? { cls: "next", text: "Preview" }
            : null;
  return (
    <section
      className={"ls-step is-" + state}
      id={`live-step-${n}`}
      aria-labelledby={`live-step-${n}-t`}
      aria-current={state === "active" ? "step" : undefined}
    >
      <div className="ls-rail" aria-hidden="true">
        <div className="ls-dot" key={state === "done" ? "d" : "n"}>
          {state === "done" ? <Check /> : <span>{n}</span>}
        </div>
      </div>
      <div className="ls-body">
        <header className="ls-head">
          <h2 id={`live-step-${n}-t`}>
            <span className="ls-sr">Step {n} of 4: </span>
            {title}
            {tag && (
              <span className={"ls-tag " + tag.cls} key={tag.cls}>
                {tag.cls === "live" && <i aria-hidden="true" />}
                {tag.cls === "done" && <Check />}
                {tag.text}
              </span>
            )}
          </h2>
          <p>{intro}</p>
        </header>
        {children}
      </div>
    </section>
  );
}

/* ---------- Step 1: orders arrive ---------- */

function Parcel() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9M8 5.3l8 4.5" />
    </svg>
  );
}

function Orders({ orders, state, running }: { orders: OrderEvent[]; state: StepState; running: boolean }) {
  const { sim } = useSim();
  const preview = state === "preview";
  const list = preview ? [] : orders.slice(0, 4);
  return (
    <Step
      n={1}
      title="Shoppers order with cash on delivery"
      state={state}
      running={running}
      intro={
        <>
          Every cash-on-delivery order is a gamble: if the shopper refuses the parcel at the door, the shop loses about {inr(RTO_SAVED)} on shipping it
          there and back. These shoppers are simulated, and each one arrives with a cart value.
        </>
      }
    >
      <div className="ls-panel ls-p1">
        <div className="ls-tally">
          <b className="ls-big">{preview ? "0" : <Num v={sim.total} fmt={count} />}</b>
          <span>cash-on-delivery orders so far</span>
          <em className="ls-sim">Simulated shoppers, never real people</em>
        </div>
        <ol className="ls-feed" aria-live="off" aria-label="Newest orders">
          {list.length === 0
            ? [0, 1, 2].map((i) => (
                <li key={i} className="ls-ticket ghost">
                  <span className="ic" aria-hidden="true">
                    <Parcel />
                  </span>
                  <span className="tx">
                    <b>Cart value</b>
                    <small>{i === 0 ? "Orders appear here when you press Run" : "Shopper #····"}</small>
                  </span>
                  <em>Cash on delivery</em>
                </li>
              ))
            : list.map((e, i) => (
                <li key={e.id} className={"ls-ticket" + (i === 0 ? " newest" : "")}>
                  <span className="ic" aria-hidden="true">
                    <Parcel />
                  </span>
                  <span className="tx">
                    <b>{inr(e.cart)} cart</b>
                    <small>{shopperName(e.shopper)}</small>
                  </span>
                  <em className={e.failOpen ? "warn" : ""}>{e.failOpen ? "Flagsmith down" : "Cash on delivery"}</em>
                </li>
              ))}
        </ol>
      </div>
    </Step>
  );
}

/* ---------- Step 2: Flagsmith sorts each order into a lane ---------- */

const LANE_X = ["16.67%", "50%", "83.33%"];
const BRANCH = ["M150 0 C150 34 50 26 50 60", "M150 0 L150 60", "M150 0 C150 34 250 26 250 60"];

function Lanes({ orders, lanes, state, running }: { orders: OrderEvent[]; lanes: OrderEvent[][]; state: StepState; running: boolean }) {
  const { sim, stage, outage } = useSim();
  const preview = state === "preview";
  const latest = preview ? undefined : orders[0];
  const split =
    stage === 0 && !preview
      ? "Kill switch is on: every shopper goes to Do nothing."
      : stage === 4 && !preview
        ? "Following the shipped rule, with 5% of shoppers held back on Do nothing."
        : "It splits shoppers about a third each: 34%, 33%, 33%.";
  return (
    <Step
      n={2}
      title="Flagsmith picks a nudge for each shopper"
      state={state}
      running={running}
      intro={
        <>
          For every order, our code asks the Flagsmith flag <code>{FLAG_EXPERIMENT}</code> which lane the shopper goes in: no message, a WhatsApp, or an AI
          phone call. Both nudges offer {inr(OFFER_INR)} off for paying now. The same shopper always lands in the same lane.
        </>
      }
    >
      <div className="ls-panel ls-p2">
        <div className="ls-sorter">
          <div className="ls-inbox" aria-hidden="true">
            {latest ? (
              <span className="ls-order" key={latest.id}>
                <b>{inr(latest.cart)}</b>
                <small>{shopperName(latest.shopper)}</small>
              </span>
            ) : (
              <span className="ls-order ghost">
                <b>New order</b>
              </span>
            )}
          </div>
          <div className="ls-flag">
            <span className="ls-flagname">
              <i aria-hidden="true" />
              Flagsmith flag <code>{FLAG_EXPERIMENT}</code>
            </span>
            <span className="ls-says">
              {latest ? (
                <b className="ls-ans" key={latest.id} style={{ "--lc": LANES[latest.arm].color } as Css}>
                  {latest.failOpen ? "unreachable, Do nothing" : `“${LANES[latest.arm].flag}”`}
                </b>
              ) : (
                <b className="ls-ans idle">answers per shopper</b>
              )}
            </span>
          </div>
          <div className="ls-branch" aria-hidden="true">
            <svg viewBox="0 0 300 60" preserveAspectRatio="none">
              {BRANCH.map((d, i) => (
                <path key={i} d={d} className="base" />
              ))}
              {latest && <path key={latest.id} d={BRANCH[latest.arm]} className="lit" style={{ stroke: LANES[latest.arm].color }} />}
            </svg>
            {!preview &&
              orders.map((e) => (
                <span key={e.id} className="ls-fly" style={{ "--to": LANE_X[e.arm], "--lc": LANES[e.arm].color } as Css}>
                  {inr(e.cart)}
                </span>
              ))}
          </div>
          <div className="ls-lanes">
            {LANES.map((l, i) => {
              const top = lanes[i][0];
              return (
                <div key={l.name} className="ls-lane" style={{ "--lc": l.color } as Css}>
                  {top && !preview && <i className="ls-ripple" key={top.id} aria-hidden="true" />}
                  <div className="ls-lh">
                    <b>
                      <span className="long">{l.name}</span>
                      <span className="short">{l.short}</span>
                    </b>
                    <span>
                      <span className="long">{l.cost}</span>
                      <span className="short">{l.price}</span>
                    </span>
                  </div>
                  <div className="ls-cnt">
                    <strong>{preview ? "0" : <Num v={sim.arms[i].n} fmt={count} />}</strong>
                    <span>shoppers</span>
                  </div>
                  <ul className="ls-chips">
                    {preview || lanes[i].length === 0 ? (
                      <li className="ls-chip ghost">{l.gets}</li>
                    ) : (
                      lanes[i].slice(0, 3).map((e) => (
                        <li key={e.id} className={"ls-chip" + (e.failOpen ? " fo" : e.converted ? " paid" : "")}>
                          <span>{inr(e.cart)}</span>
                          <em>
                            {e.failOpen ? (
                              "not counted"
                            ) : e.converted ? (
                              <>
                                <Check />
                                <span className="long">paid now</span>
                              </>
                            ) : (
                              <span className="long">still cash</span>
                            )}
                          </em>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
        <p className="ls-foot">
          {split} <span className="ls-key">A green tick means that shopper chose to pay upfront.</span>
        </p>
        {outage && <p className="ls-warn">Flagsmith outage drill is on: new orders fail open to Do nothing and are left out of the measurement.</p>}
      </div>
      <PhonePanel preview={preview} />
    </Step>
  );
}

/* ---------- Step 3: what each nudge earned ---------- */

function Measure({ state, running }: { state: StepState; running: boolean }) {
  const { sim } = useSim();
  const preview = state === "preview";
  const has = !preview && sim.arms.every((a) => a.n > 0);
  const per = [0, 1, 2].map((i) => netPerOrder(sim, i));
  const lifts = [1, 2].map((i) => lift(sim, i));
  const wa = Math.min(sim.arms[1].n, MIN_ARM_ORDERS);
  const ai = Math.min(sim.arms[2].n, MIN_ARM_ORDERS);
  const enough = !preview && wa >= MIN_ARM_ORDERS && ai >= MIN_ARM_ORDERS;
  const lead: 1 | 2 = per[2] > per[1] ? 2 : 1;
  const best = has ? (per[0] >= per[lead] ? 0 : lead) : null;
  const top = Math.max(...per.map((v) => Math.max(0, v)), 1);
  const base = has ? Math.max(0, per[0]) / top : 0;
  const s = lifts[lead - 1];

  const verdict = !has ? (
    <>The bars fill in as orders arrive in every lane.</>
  ) : !enough ? (
    <>
      <b>{LANES[lead].name} is ahead so far,</b> but it&apos;s too early to call: a few lucky orders could still flip it.
    </>
  ) : best === 0 || s.hi < 0 ? (
    <>
      <b>Neither nudge beats doing nothing.</b> The discount and the nudge cost more than they save.
    </>
  ) : s.lo > 0 ? (
    <>
      <b>
        {LANES[lead].name} earns the most: {rs(s.netD)} more per order than doing nothing.
      </b>{" "}
      There&apos;s a {chance(s.win)} chance that&apos;s real and not luck.
    </>
  ) : (
    <>
      <b>
        {LANES[lead].name} is ahead by {rs(s.netD)} an order,
      </b>{" "}
      but not certain yet: a {chance(s.win)} chance it really beats doing nothing.
    </>
  );

  return (
    <Step
      n={3}
      title="We count what each nudge earned"
      state={state}
      running={running}
      intro={
        <>
          A shopper who pays upfront spares the shop that {inr(RTO_SAVED)} risk. From that we take off the {inr(OFFER_INR)} discount and what the nudge cost, and
          compare each lane with doing nothing.
        </>
      }
    >
      <div className="ls-panel ls-p3">
        <h3 className="ls-sub">
          Money saved per order, after the discount and the nudge.{" "}
          {has && (
            <span>
              <i aria-hidden="true" />
              marks doing nothing.
            </span>
          )}
        </h3>
        <div className="ls-bars" style={{ "--base": `${base * 100}%` } as Css}>
          {LANES.map((l, i) => {
            const paid = Math.round(rate(sim, i) * 100);
            const vs = i ? lifts[i - 1].netD : 0;
            return (
              <div key={l.name} className={"ls-row" + (best === i ? " best" : "") + (i === 0 ? " base-row" : "")} style={{ "--lc": l.color } as Css}>
                <div className="ls-rname">
                  <b>{l.name}</b>
                  <span>{has ? `${paid} in 100 paid upfront${i === 0 ? " on their own" : ""}` : i === 0 ? "the number to beat" : l.cost}</span>
                </div>
                <div className="ls-track">
                  <i style={{ width: has ? `${Math.max(1.5, (Math.max(0, per[i]) / top) * 100)}%` : "0%" }} />
                  {i > 0 && has && <span className="ls-base" title="Doing nothing" />}
                </div>
                <div className="ls-rval">
                  <b>{has ? <Num v={per[i]} fmt={rs} /> : <Skel />}</b>
                  <span className={!has || i === 0 ? "" : vs >= 0 ? "up" : "down"}>
                    {!has ? "per order" : i === 0 ? "per order, the bar to beat" : `${signed(vs)} vs doing nothing`}
                  </span>
                </div>
                {best === i && (
                  <span className="ls-win" key={`${i}-${enough}`}>
                    {enough ? "Earns the most" : "Ahead so far"}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="ls-verdict">{verdict}</p>

        <div className={"ls-sure" + (enough ? " ok" : "")}>
          <p>
            <b>{enough ? "Enough orders to be sure." : "Collecting enough orders to be sure."}</b> We wait for {MIN_ARM_ORDERS} orders in each nudge lane, so a
            lucky streak can&apos;t fool us.
          </p>
          <div className="ls-progs">
            {[1, 2].map((i) => {
              const n = preview ? 0 : i === 1 ? wa : ai;
              const full = n >= MIN_ARM_ORDERS;
              return (
                <div key={i} className={"ls-prog" + (full ? " full" : "")} style={{ "--lc": COLORS[i] } as Css}>
                  <span className="nm">{LANES[i].short}</span>
                  <span
                    className="tr"
                    role="progressbar"
                    aria-label={`${LANES[i].name} orders collected`}
                    aria-valuemin={0}
                    aria-valuemax={MIN_ARM_ORDERS}
                    aria-valuenow={n}
                  >
                    <i style={{ width: `${(n / MIN_ARM_ORDERS) * 100}%` }} />
                  </span>
                  <b>
                    {full ? (
                      <span className="ok" key="ok">
                        <Check /> {MIN_ARM_ORDERS}
                      </span>
                    ) : (
                      `${n} of ${MIN_ARM_ORDERS}`
                    )}
                  </b>
                </div>
              );
            })}
          </div>
        </div>
        {enough && best !== 0 && <p className="ls-bridge">But is the same nudge best for a ₹400 cart and a ₹2,500 cart? That&apos;s the next step.</p>}
      </div>
    </Step>
  );
}

/* ---------- Step 4: the rule ---------- */

type Seg = { t: string; c?: "ai" | "wa" };

function Words({ segs }: { segs: Seg[] }) {
  let k = 0;
  return (
    <>
      {segs.map((s, i) => (
        <span key={i} className={s.c}>
          {s.t.split(" ").map((w, j) => (
            <span key={j} className="w" style={{ "--i": k++ } as Css}>
              {w}{" "}
            </span>
          ))}
        </span>
      ))}
    </>
  );
}

function Rule({ state, policy, mode, running }: { state: StepState; policy: Policy; mode: Mode; running: boolean }) {
  const { sim, deployed, stage, unlocked, rollOut, toggleRun, starting } = useSim();
  const t = deployed ?? policy.threshold;
  const preview = state === "preview";
  const ready = policy.ready && t !== null;
  const left = Math.max(0, MIN_ARM_ORDERS - sim.arms[1].n) + Math.max(0, MIN_ARM_ORDERS - sim.arms[2].n);
  const perOrder = policy.gainPer100 / 100;
  const lakh = policy.gainMonthly / 100000;

  const segs: Seg[] | null = !ready
    ? null
    : policy.mode === "all_ai"
      ? [{ t: "Place an" }, { t: "AI call", c: "ai" }, { t: "at every cart value." }]
      : policy.mode === "all_whatsapp"
        ? [{ t: "Send a" }, { t: "WhatsApp", c: "wa" }, { t: "at every cart value." }]
        : [{ t: "AI call", c: "ai" }, { t: `for carts of ${inr(t)} and up.` }, { t: "WhatsApp", c: "wa" }, { t: "below." }];

  // Where the cut-off sits on the cart-value ruler, as a share of the width.
  const cut = !ready ? 50 : policy.mode === "all_ai" ? 0 : policy.mode === "all_whatsapp" ? 100 : ((t - CART_MIN) / (CART_MAX - CART_MIN)) * 100;
  const cutPct = Math.min(100, Math.max(0, cut));

  return (
    <Step
      n={4}
      title="The experiment writes the rule"
      state={state}
      running={running}
      intro={
        <>
          A call costs more than a WhatsApp but persuades more shoppers as the cart grows. The cart value where the call starts earning more becomes the rule,
          and it ships to Flagsmith as a second flag, <code>{FLAG_POLICY}</code>.
        </>
      }
    >
      <div className="ls-panel ls-p4">
        <p className={"ls-rule" + (segs ? " in" : "")} key={segs ? `r-${policy.mode}` : "wait"} aria-live="polite">
          {segs ? (
            <Words segs={segs} />
          ) : preview ? (
            "Your rule will appear here."
          ) : (
            <>
              Drawing the rule… <span className="ls-left">{left} more orders needed in the nudge lanes.</span>
            </>
          )}
        </p>
        {segs && running && mode !== "shipped" && <p className="ls-settle">Still settling: the cut-off firms up as more orders arrive.</p>}

        <div className={"ls-ruler" + (ready ? " ready" : "")} style={{ "--cut": `${cutPct}%` } as Css} aria-hidden="true">
          <div className="ls-rtrack">
            <i className="wa">
              <span>WhatsApp</span>
            </i>
            <i className="ai">
              <span>AI call</span>
            </i>
            {ready && cutPct > 0 && cutPct < 100 && (
              <b className="ls-cut" key={t}>
                {inr(t)}
              </b>
            )}
          </div>
          <div className="ls-rends">
            <span>{inr(CART_MIN)} cart</span>
            <span>{inr(CART_MAX)} cart</span>
          </div>
        </div>

        <div className="ls-grid4">
          <figure className="ls-chart">
            <figcaption>
              <b>Why this cut-off?</b> Each line is the money a nudge saves per order (up) at each cart size (across). Where the{" "}
              <span className="ai">AI call</span> line rises above <span className="wa">WhatsApp</span>, the call pays for itself.
            </figcaption>
            <PolicyChart sim={sim} deployed={deployed} />
          </figure>
          <div className="ls-money">
            <span className="ls-est">Estimate</span>
            {policy.ready ? (
              policy.gainMonthly > 0 ? (
                <>
                  <b className="ls-lakh">
                    <Num v={lakh} fmt={(x) => `₹${x.toFixed(1)} lakh`} />
                    <small>a month</small>
                  </b>
                  <p>extra money a shop keeps by following the rule instead of doing nothing.</p>
                  <p className="ls-math">
                    {rs(perOrder)} more per order × {count(MONTHLY_ORDERS)} COD orders a month ≈ {inr(policy.gainMonthly)}.
                  </p>
                  {policy.overBestSingle100 > 0 && (
                    <p className="ls-extra">That&apos;s {rs(policy.overBestSingle100 / 100)} per order more than using one nudge for everyone.</p>
                  )}
                </>
              ) : (
                <p>Following the rule saves no more than doing nothing on these orders.</p>
              )
            ) : (
              <>
                <b className="ls-lakh">
                  <Skel w="4.5em" />
                </b>
                <p>
                  a month, for a shop with {count(MONTHLY_ORDERS)} COD orders a month. Appears with the rule.
                </p>
              </>
            )}
            <p className="ls-fine">Worked out from simulated orders and assumed costs, not real sales.</p>
          </div>
        </div>

        {mode === "shipped" && deployed !== null ? (
          <div className="ls-shipped" role="status">
            <div className="top">
              <span className="ck" aria-hidden="true">
                <Check />
              </span>
              <div>
                <b>
                  Shipped. <code>{FLAG_POLICY}</code> = {deployed} in Flagsmith.
                </b>
                <span>Every new order now reads this flag: no redeploy. The experiment has ended.</span>
              </div>
            </div>
            <div className="ls-hold" aria-label="95% follow the rule, 5% held back">
              <i style={{ flexGrow: 95 }}>95% follow the rule</i>
              <i style={{ flexGrow: 5 }} />
            </div>
            <p>
              5% of shoppers stay on Do nothing as a holdout, so the gain keeps being measured. To undo, use the kill switch under &ldquo;For the curious&rdquo;
              below.
            </p>
            <button className="btn" onClick={toggleRun} disabled={starting}>
              {starting ? "Starting…" : "Run a fresh experiment"}
            </button>
          </div>
        ) : stage === 3 || mode === "preview" || mode === "starting" ? (
          <div className="ls-ship">
            <button
              className={"ls-shipbtn" + (policy.ready ? (unlocked ? " go" : " locked") : " wait")}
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
          <p className="ls-ended">This experiment has ended, so these are its final numbers. Run a fresh experiment to draw and ship a new rule.</p>
        )}
      </div>
    </Step>
  );
}

/**
 * While a run is streaming, bring each newly active step into view, unless the visitor has scrolled
 * in the last few seconds: then they are reading something and we leave the page where it is.
 */
function useFollow(active: number, running: boolean) {
  const lastUser = useRef(0);
  const prev = useRef(active);

  useEffect(() => {
    const mark = () => {
      lastUser.current = Date.now();
    };
    const key = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) mark();
    };
    window.addEventListener("wheel", mark, { passive: true });
    window.addEventListener("touchmove", mark, { passive: true });
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("wheel", mark);
      window.removeEventListener("touchmove", mark);
      window.removeEventListener("keydown", key);
    };
  }, []);

  useEffect(() => {
    const was = prev.current;
    prev.current = active;
    // Step 1 is brought into view by the page when Run is pressed.
    if (!running || active < 2 || active <= was) return;
    if (Date.now() - lastUser.current < 8000) return;
    const el = document.getElementById(`live-step-${active}`);
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top > 90 && top < window.innerHeight * 0.3) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Let the check-off on the previous step play before moving on.
    const t = setTimeout(() => el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }), reduce ? 0 : 650);
    return () => clearTimeout(t);
  }, [active, running]);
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
  useFollow(states.indexOf("active") + 1, running);
  return (
    <div className="ls-story" id="live-steps">
      <Orders orders={stream.orders} state={states[0]} running={running} />
      <Lanes orders={stream.orders} lanes={stream.lanes} state={states[1]} running={running} />
      <Measure state={states[2]} running={running} />
      <Rule state={states[3]} policy={policy} mode={mode} running={running} />
    </div>
  );
}
