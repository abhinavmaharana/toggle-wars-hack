"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSim } from "@/components/SimProvider";
import { armForCart, computePolicy } from "@/lib/policy";
import { inr } from "@/lib/sim";

const ARM_LABELS = ["Control", "WhatsApp message", "AI voice call"];
const CARTS = [499, 1299, 2499];
const journeys = (cart: number): [string, string][][] => [
  [["Order placed", `COD · ${inr(cart)}`], ["No nudge", "Control gets nothing"], ["Delivery", "Shopper pays cash on delivery"]],
  [["Order placed", `COD · ${inr(cart)}`], ["WhatsApp message", "Pay link with ₹30 off"], ["Pays by UPI", "Order converts to prepaid"]],
  [["Order placed", `COD · ${inr(cart)}`], ["AI voice call, Hindi", "Voice agent rings"], ["Pays by UPI", "Link sent during the call"]],
];

function PhoneBody({ arm, step, cart }: { arm: number; step: number; cart: number }) {
  return (
    <>
      <div className="ord">
        <div className="im" />
        <div>
          <b>Cotton kurta set</b>
          <span>Cash on Delivery</span>
        </div>
        <div className="pr">{inr(cart)}</div>
      </div>
      {arm === 0 && step >= 1 && (
        <div className="msg in">
          Your order is confirmed. Pay <b>{inr(cart)}</b> to the courier on delivery.
        </div>
      )}
      {arm === 0 && step >= 2 && <div className="msg in">Delivered. {inr(cart)} collected in cash.</div>}
      {arm === 1 && step >= 1 && (
        <div className="msg in">
          Hi Asha, your order is confirmed. Pay now by UPI and get <b>₹30 off</b>.
          <span className="lnk">Pay {inr(cart - 30)}</span>
        </div>
      )}
      {arm === 1 && step >= 2 && <div className="msg out">Paid ✓</div>}
      {arm === 2 && step === 1 && (
        <div className="call">
          <div className="av">P</div>
          <b>PrepaidPilot</b>
          <span className="k">Calling in Hindi…</span>
          <div className="wave" aria-hidden="true">
            {[0, 0.15, 0.3, 0.45, 0.6].map((d) => (
              <i key={d} style={{ animationDelay: `${d}s` }} />
            ))}
          </div>
          <div className="msg in hi">नमस्ते आशा जी! आपका ऑर्डर कैश ऑन डिलीवरी है। अभी UPI से पेमेंट करें तो ₹30 की छूट मिलेगी।</div>
        </div>
      )}
      {arm === 2 && step >= 2 && (
        <div className="paid">
          <div className="ck">✓</div>
          <b>Paid {inr(cart - 30)}</b>
          <span className="k">Order converted to prepaid</span>
        </div>
      )}
    </>
  );
}

export default function ShopperPage() {
  const { deployed, sim } = useSim();
  const estimate = useMemo(() => computePolicy(sim).threshold, [sim]);
  const threshold = deployed ?? estimate;
  const [cart, setCart] = useState(1299);
  const [arm, setArm] = useState<number>(armForCart(estimate, 1299));
  const [step, setStep] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => () => clearInterval(timer.current), []);

  const pickCart = (c: number) => {
    clearInterval(timer.current);
    setCart(c);
    setArm(armForCart(threshold, c));
    setStep(0);
  };
  const choose = (a: number) => {
    clearInterval(timer.current);
    setArm(a);
    setStep(0);
  };
  const play = () => {
    clearInterval(timer.current);
    setStep(0);
    timer.current = setInterval(() => {
      setStep((s) => {
        if (s >= 2) {
          clearInterval(timer.current);
          return s;
        }
        return s + 1;
      });
    }, 1900);
  };

  return (
    <main className="w app" id="main">
      <section className="view">
        <div className="eyebrow">What the shopper sees</div>
        <h1>The right nudge for the size of the order.</h1>
        <p className="lede">Pick a cart value and the policy picks the nudge. Or choose an arm yourself and play the journey.</p>
        <div className="stage">
          <div>
            <div className="k">Cart value</div>
            <div className="seg" role="group" aria-label="Choose a cart value">
              {CARTS.map((c) => (
                <button key={c} className={cart === c ? "on" : ""} aria-pressed={cart === c} onClick={() => pickCart(c)}>
                  {inr(c)}
                </button>
              ))}
            </div>
            <div className="decide">
              {threshold === null
                ? "Policy still learning."
                : `Policy ${deployed !== null ? "(live)" : "(estimate)"}: ${inr(cart)} is ${cart >= threshold ? "at or above" : "below"} ${inr(threshold)}, so this shopper gets ${cart >= threshold ? "the AI voice call" : "a WhatsApp message"}.`}
            </div>
            <div className="seg" role="group" aria-label="Choose an arm">
              {ARM_LABELS.map((l, i) => (
                <button key={l} className={arm === i ? "on" : ""} aria-pressed={arm === i} onClick={() => choose(i)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="steps">
              {journeys(cart)[arm].map(([t, d], i) => (
                <div key={t} className={"sp" + (i === step ? " on" : i < step ? " done" : "")}>
                  <i>{i < step ? "✓" : i + 1}</i>
                  <div>
                    <b>{t}</b>
                    <span>{d}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="ctl">
              <button className="btn p" onClick={play}>
                Play journey
              </button>
              <button
                className="btn"
                onClick={() => {
                  clearInterval(timer.current);
                  setStep((s) => (s + 1) % 3);
                }}
              >
                Next step
              </button>
            </div>
          </div>
          <div>
            <div className="phone" data-arm={arm}>
              <div className="scr">
                <div className="st0">
                  <span>9:41</span>
                  <span>5G ▮▮▮</span>
                </div>
                <div className="pbody">
                  <PhoneBody arm={arm} step={step} cart={cart} />
                </div>
              </div>
            </div>
            <div className="cap">Simulated shopper. Number masked, identity hashed.</div>
          </div>
        </div>
      </section>
    </main>
  );
}
