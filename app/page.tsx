"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTween } from "@/components/useTween";
import { STEPS, STEP_TAGS, useSim } from "@/components/SimProvider";
import { ARMS, addOrders, inr, initialState, leader, lift, rate } from "@/lib/sim";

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

const CHART_COLORS = ["#b9b6ae", "#ff7a2f", "#4f46ff"] as const;
const CHART_LABELS = ["Control", "WhatsApp", "AI call"] as const;

/** Prepaid conversion per arm as simulated orders accumulate. Drawn from the simulator, not hand-drawn. */
function ConversionChart() {
  const [sim] = useState(() => initialState());
  const n = sim.hist[0].length;
  const x = (i: number) => 40 + (i / Math.max(1, n - 1)) * 740;
  const y = (v: number) => 210 - Math.min(1, v / 0.3) * 180;
  const last = [0, 1, 2].map((a) => sim.hist[a][n - 1] ?? 0);
  return (
    <div className="chartw">
      <svg viewBox="0 0 800 260" width="100%" role="img" aria-label="Prepaid conversion by arm as simulated orders grow">
        <g stroke="#ece9e2">
          {[30, 90, 150, 210].map((v) => (
            <line key={v} x1="40" x2="780" y1={v} y2={v} />
          ))}
        </g>
        <text x="4" y="34">30%</text>
        <text x="4" y="94">20%</text>
        <text x="4" y="154">10%</text>
        <text x="12" y="214">0%</text>
        <text x="40" y="244">0 orders</text>
        <text x="690" y="244">{sim.total.toLocaleString("en-IN")} orders</text>
        {[0, 1, 2].map((a) => (
          <polyline
            key={a}
            className="line"
            points={sim.hist[a].map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}
            fill="none"
            stroke={CHART_COLORS[a]}
            strokeWidth={a === 2 ? 4 : 3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {[0, 1, 2].map((a) => (
          <text key={a} x="640" y={y(last[a]) - 10} style={{ fill: a === 2 ? "#4f46ff" : a === 1 ? "#d9591a" : undefined }}>
            {CHART_LABELS[a]} · {(last[a] * 100).toFixed(1)}%
          </text>
        ))}
        <circle cx="780" cy={y(last[2])} r="6" fill="#4f46ff" />
      </svg>
    </div>
  );
}

function HeroConsole() {
  const [sim, setSim] = useState(() => initialState());
  const win = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) setSim((s) => addOrders(s, 10));
    }, 900);
    return () => clearInterval(t);
  }, []);

  const lead = leader(sim);
  const net = Math.max(0, lift(sim, lead).net);
  const shown = useTween(net);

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
          &nbsp; cod_rescue_action <span>simulating…</span>
        </div>
        <div className="body">
          <div>
            <div className="k">Net saved per 100 COD orders</div>
            <div className="big">
              {inr(shown)}
              <small> /100</small>
            </div>
            <div className="k">
              {total} simulated orders · {ARMS[lead]} leading
            </div>
          </div>
          <div>
            {ARMS.map((n, i) => (
              <div key={n} className={"arm" + (i === lead && sim.arms[i].n > 150 ? " l" : "")}>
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
          <span>Simulated traffic · seed 42</span>
          <span>Estimates: ₹113 saved per converted order, ₹1 WhatsApp, ₹4 call</span>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const { stage, rollOut, kill, say } = useSim();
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
            Built on Flagsmith experiments
          </span>
          <h1>
            Turn Cash on Delivery into <em>prepaid</em>, and prove it in rupees.
          </h1>
          <p className="sub">
            COD orders come back about 37.5% of the time. We test a WhatsApp link and a Hindi AI call against doing nothing, then ship only what wins.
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
          <h2>One multivariate flag picks the nudge for every order.</h2>
          <p className="lede">
            Each shopper is hashed to a sticky arm, so they always get the same one. The offer, the language and the script live in Flagsmith, not in code.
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
                  <li><i style={{ background: "#ff7a2f" }} />whatsapp_link 33%</li>
                  <li><i style={{ background: "#4f46ff" }} />ai_call 33%</li>
                </ul>
              </div>
              <pre>
                <span className="k2">flag</span>: <span className="s2">&quot;cod_rescue_action&quot;</span>
                {"\n"}
                <span className="k2">identity</span>: <span className="s2">sha256(phone)</span>
                {"\n"}
                <span className="k2">ai_call</span>: {"{"}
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
          <h2>Three metrics, read straight from Flagsmith.</h2>
          <p className="lede">
            Prepaid conversion is the goal. Cancellations are the guardrail. Net cost is the rupee number you can take to the board.
          </p>
          <Rise className="panel" style={{ marginTop: 44 }}>
            <ConversionChart />
            <p className="k" style={{ margin: "10px 0 0" }}>
              Simulated orders, seed 42. Real values come from Flagsmith results once it is connected.
            </p>
          </Rise>
        </div>
      </section>

      <section className="s" id="ships">
        <div className="w">
          <div className="eyebrow">03 · The rollout ships</div>
          <h2>Roll out the winner. Keep a 5% holdout. Undo in one click.</h2>
          <div className="two">
            <Rise className="panel">
              <div className="lad">
                {STEPS.map((s, i) => (
                  <button
                    key={s}
                    className={"st" + (i < stage ? " d" : "") + (i === stage ? " n" : "")}
                    onClick={() => say(i === 3 ? "Experiment is running. The flag is locked." : i < stage ? "Already complete" : "Use Roll out winner")}
                  >
                    <i />
                    {s}
                    <span>{STEP_TAGS[i]}</span>
                  </button>
                ))}
              </div>
              <div className="ctl">
                <button className="btn p" onClick={rollOut}>Roll out winner</button>
                <button className="btn g" style={{ color: "var(--bad)" }} onClick={kill}>Kill switch</button>
              </div>
            </Rise>
            <Rise>
              <p className="lede">
                Try it. The ladder moves one step at a time. The kill switch sets the flag back to <code>control</code> for everyone. While the experiment runs, the flag is locked.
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
          <p>Pricing model is a proposal: pay a share of rupees the experiment proves you saved. Details to be confirmed.</p>
          <Link className="btn w2" href="/live">
            Open the live console
          </Link>
        </Rise>
      </div>
      <footer>
        <div className="w">PrepaidPilot · Simulated data throughout · Market figures are estimates (ClickPost FY2026)</div>
      </footer>
    </div>
  );
}
