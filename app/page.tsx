"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTween } from "@/components/useTween";
import { STEPS, STEP_TAGS, useSim } from "@/components/SimProvider";
import { PolicyChart } from "@/components/PolicyChart";
import { computePolicy } from "@/lib/policy";
import { ARMS, FLAG_EXPERIMENT, FLAG_POLICY, MONTHLY_ORDERS, SEED, addOrders, inr, inr2, initialState, rate } from "@/lib/sim";

function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.getBoundingClientRect().top > innerHeight) el.classList.add("pre");
    const io = new IntersectionObserver(
      (es) => {
        if (es[0].isIntersecting) {
          el.classList.remove("pre");
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

function Rise({ className = "", children, style }: { className?: string; children: React.ReactNode; style?: React.CSSProperties }) {
  const ref = useReveal();
  return (
    <div ref={ref} className={"rise " + className} style={style}>
      {children}
    </div>
  );
}

function HeroConsole() {
  const server = useSim();
  const [local, setLocal] = useState(() => initialState());
  const win = useRef<HTMLDivElement>(null);
  const serverTotal = server.sim.arms[0].n + server.sim.arms[1].n + server.sim.arms[2].n;
  // Use what the server recorded through Flagsmith once there is enough of it; otherwise a local demo.
  const fromServer = server.loaded && serverTotal >= 300;
  const sim = fromServer ? server.sim : local;

  useEffect(() => {
    if (fromServer) return;
    const t = setInterval(() => {
      if (!document.hidden) setLocal((s) => addOrders(s, 30));
    }, 900);
    return () => clearInterval(t);
  }, [fromServer]);

  const policy = computePolicy(sim);
  const shown = useTween(policy.ready ? policy.gainPer100 : 0);

  const tilt = (e: React.MouseEvent) => {
    if (!win.current || !matchMedia("(hover: hover)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = win.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    win.current.style.transform = `rotateY(${x * 5}deg) rotateX(${-y * 4}deg)`;
  };

  const total = sim.arms[0].n + sim.arms[1].n + sim.arms[2].n;
  return (
    <div className="shot" onMouseMove={tilt} onMouseLeave={() => win.current && (win.current.style.transform = "")}>
      <div className="win" ref={win}>
        <div className="bar">
          <i />
          <i />
          <i />
          &nbsp; {FLAG_EXPERIMENT} <span>{fromServer ? "from Flagsmith run" : "simulating…"}</span>
        </div>
        <div className="body">
          <div>
            <div className="k">Net saved per 100 COD orders by the policy</div>
            <div className="big">
              {inr(shown)}
              <small> /100</small>
            </div>
            <div className="k">
              {total.toLocaleString("en-IN")} simulated orders · {policy.threshold !== null ? `AI call above ${inr(policy.threshold)}` : "learning"}
            </div>
          </div>
          <div>
            {ARMS.map((n, i) => (
              <div key={n} className={"arm" + (i === 2 ? " l" : "")}>
                <div className="t">
                  <span>{n}</span>
                  <b>{(rate(sim, i) * 100).toFixed(1)}%</b>
                </div>
                <div className="tr">
                  <i style={{ width: `${Math.min(100, rate(sim, i) * 300)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="foot">
          <span>{fromServer ? "Simulated orders recorded through Flagsmith" : `Simulated traffic · seed ${SEED}`}</span>
          <span>Estimates: ~₹250 expected loss per returned order, {inr2(0.75)} WhatsApp, {inr2(5.5)} call, ₹30 offer</span>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const { stage, rollOut, kill, say, sim: serverSim, loaded } = useSim();
  const [localSim] = useState(() => initialState());
  const policySim = loaded && serverSim.arms[1].n + serverSim.arms[2].n >= 300 ? serverSim : localSim;
  const policy = computePolicy(policySim);
  const scrollTo = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <div className="home" id="main">
      <header className="hero">
        <div className="mesh" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="w">
          <span className="pill">
            <b />
            Built on two Flagsmith flags
          </span>
          <h1>
            Find the cart value where an AI call <em>pays for itself</em>.
          </h1>
          <p className="sub">
            AI calls to rescue COD orders are not new. Knowing when they pay for themselves is. We test a WhatsApp message and an AI voice call against doing nothing, then generate the cart-value rule that earns the most.
          </p>
          <div className="cta">
            <Link className="btn p" href="/live">
              Open the live console
            </Link>
            <a className="btn g" href="#decides" onClick={scrollTo("decides")}>
              How it works
            </a>
          </div>
          <HeroConsole />
        </div>
      </header>

      <section className="s" id="decides">
        <div className="w">
          <div className="eyebrow">01 · The flag decides</div>
          <h2>One multivariate flag splits shoppers across three nudges.</h2>
          <p className="lede">
            Each shopper is hashed to a sticky arm, so they always get the same one. Cart value travels with every order, so the result can be cut by basket size.
          </p>
          <div className="two">
            <Rise className="panel">
              <div className="split">
                <svg viewBox="0 0 42 42" aria-label="Traffic split 34, 33, 33 percent">
                  <circle cx="21" cy="21" r="15.9" fill="none" stroke="#e9e6df" strokeWidth="6" />
                  <circle cx="21" cy="21" r="15.9" fill="none" stroke="#b9b6ae" strokeWidth="6" strokeDasharray="34 66" transform="rotate(-90 21 21)" />
                  <circle cx="21" cy="21" r="15.9" fill="none" stroke="#ff7a2f" strokeWidth="6" strokeDasharray="33 67" strokeDashoffset="-34" transform="rotate(-90 21 21)" />
                  <circle cx="21" cy="21" r="15.9" fill="none" stroke="#4f46ff" strokeWidth="6" strokeDasharray="33 67" strokeDashoffset="-67" transform="rotate(-90 21 21)" />
                </svg>
                <ul>
                  <li><i style={{ background: "#b9b6ae" }} />control 34%</li>
                  <li><i style={{ background: "#ff7a2f" }} />whatsapp 33%</li>
                  <li><i style={{ background: "#4f46ff" }} />ai_voice 33%</li>
                </ul>
              </div>
              <pre>
                <span className="k2">flag</span>: <span className="s2">&quot;cod_intervention&quot;</span>
                {"\n"}
                <span className="k2">identity</span>: <span className="s2">sha256(phone)</span>
                {"\n"}
                <span className="k2">ai_voice</span>: {"{"}
                {"\n  "}
                <span className="k2">offer_inr</span>: <span className="n2">30</span>,{"\n  "}
                <span className="k2">language</span>: <span className="s2">&quot;hi-IN&quot;</span>
                {"\n}"}
              </pre>
            </Rise>
            <Rise>
              <p className="lede">
                Fail open: if Flagsmith or the nudge fails, the order is treated as control. Once an eligible order has its arm, it counts, even if the call fails.
              </p>
              <Link className="btn g" href="/shopper">
                See what the shopper sees
              </Link>
            </Rise>
          </div>
        </div>
      </section>

      <section className="s" id="proves" style={{ background: "#fff", borderBlock: "1px solid var(--line)" }}>
        <div className="w">
          <div className="eyebrow">02 · The experiment proves</div>
          <h2>Not one winner. A rule for every cart.</h2>
          <p className="lede">
            The metric is net_saved_inr: the expected returned-order loss avoided, minus the ₹30 prepaid discount, minus what the nudge cost. An AI call costs {inr2(5.5)}, a WhatsApp marketing message about {inr2(0.75)}. On a small cart the call loses money even when it converts more.
          </p>
          <Rise className="panel" style={{ marginTop: 44 }}>
            <h3 className="pol2">
              {policy.threshold !== null ? <>AI voice call for carts of <b>{inr(policy.threshold)}</b> and above. WhatsApp below.</> : "Generating the policy…"}
            </h3>
            <PolicyChart sim={policySim} />
            <p className="k" style={{ margin: "10px 0 0" }}>
              Simulated orders, seed {SEED}. Dots are observed averages, lines the fitted trend. Real values come from Flagsmith results once it is connected.
            </p>
          </Rise>
        </div>
      </section>

      <section className="s" id="ships">
        <div className="w">
          <div className="eyebrow">03 · The rollout ships</div>
          <h2>Deploy the policy as a second flag. No redeploy. Undo in one click.</h2>
          <div className="two">
            <Rise className="panel">
              <div className="lad">
                {STEPS.map((s, i) => (
                  <button
                    key={s}
                    className={"st" + (i < stage ? " d" : "") + (i === stage ? " n" : "")}
                    onClick={() => say(i === 3 ? "Experiment is running. The flag is locked." : i < stage ? "Already complete" : "Use Deploy policy")}
                  >
                    <i />
                    {s}
                    <span>{STEP_TAGS[i]}</span>
                  </button>
                ))}
              </div>
              <div className="ctl">
                <button className="btn p" onClick={rollOut}>Deploy policy</button>
                <button className="btn g" style={{ color: "var(--bad)" }} onClick={kill}>Kill switch</button>
              </div>
            </Rise>
            <Rise>
              <p className="lede">
                The generated threshold is written to <code>{FLAG_POLICY}</code> and production reads it for every order. A 5% holdout stays on control. The kill switch sends everyone back to <code>control</code>.
              </p>
              <Link className="btn g" href="/live">
                Try it on the live console
              </Link>
            </Rise>
          </div>
        </div>
      </section>

      <section className="s" id="trust" style={{ paddingTop: 20 }}>
        <div className="w">
          <div className="eyebrow">Trust panel</div>
          <h2>Four checks before you believe a result.</h2>
          <div className="chk">
            {[
              ["Arm sizes match the split", "A chi-squared test catches broken traffic splits."],
              ["Same shopper, same arm", "Identity is a hash of the phone number."],
              ["Exposure before sale", "No arm gets credit for an order it never saw."],
              ["Cancellations stay in limit", "A win that raises cancellations is not a win."],
            ].map(([h, p]) => (
              <Rise key={h} className="c">
                <span className="ok">✓</span>
                <div>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </div>
              </Rise>
            ))}
          </div>
          <div className="ctl" style={{ marginTop: 28 }}>
            <Link className="btn p" href="/trust">
              Open the Trust Panel
            </Link>
          </div>
        </div>
      </section>

      <div className="w">
        <Rise className="final">
          <h2>The flag decides. The experiment proves. The rollout ships.</h2>
          <p>Pricing model is a proposal: pay a share of the rupees the experiment proves you saved. Details to be confirmed. At {MONTHLY_ORDERS.toLocaleString("en-IN")} COD orders a month the simulated policy saves about ₹{(policy.gainMonthly / 100000).toFixed(1)} lakh, an estimate.</p>
          <Link className="btn w2" href="/live">
            Open the live console
          </Link>
        </Rise>
      </div>
      <footer>
        <div className="w">PrepaidPilot · Simulated data throughout · Costs and savings are estimates</div>
      </footer>
    </div>
  );
}
