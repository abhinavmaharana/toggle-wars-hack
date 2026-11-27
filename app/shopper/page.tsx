"use client";

import { useEffect, useRef, useState } from "react";

const ARM_LABELS = ["Control", "WhatsApp link", "AI call, Hindi"];
const JOURNEYS: [string, string][][] = [
  [["Order placed", "COD · ₹1,299"], ["No nudge", "Control gets nothing"], ["Delivery", "Shopper pays cash on delivery"]],
  [["Order placed", "COD · ₹1,299"], ["WhatsApp message", "Pay link with ₹30 off"], ["Pays by UPI", "Order converts to prepaid"]],
  [["Order placed", "COD · ₹1,299"], ["AI call, Hindi", "Sarvam voice agent rings"], ["Pays by UPI", "Link sent during the call"]],
];

function PhoneBody({ arm, step }: { arm: number; step: number }) {
  return (
    <>
      <div className="ord">
        <div className="im" />
        <div>
          <b>Cotton kurta set</b>
          <span>Cash on Delivery</span>
        </div>
        <div className="pr">₹1,299</div>
      </div>
      {arm === 0 && step >= 1 && (
        <div className="msg in">
          Your order is confirmed. Pay <b>₹1,299</b> to the courier on delivery.
        </div>
      )}
      {arm === 0 && step >= 2 && <div className="msg in">Delivered. ₹1,299 collected in cash.</div>}
      {arm === 1 && step >= 1 && (
        <div className="msg in">
          Hi Asha, your order is confirmed. Pay now by UPI and get <b>₹30 off</b>.
          <span className="lnk">Pay ₹1,269</span>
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
          <b>Paid ₹1,269</b>
          <span className="k">Order converted to prepaid</span>
        </div>
      )}
    </>
  );
}

export default function ShopperPage() {
  const [arm, setArm] = useState(2);
  const [step, setStep] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => () => clearInterval(timer.current), []);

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
        <h1>Same order, three different nudges.</h1>
        <p className="lede">Pick an arm and play the journey. Control gets nothing and pays on delivery.</p>
        <div className="stage">
          <div>
            <div className="seg" role="group" aria-label="Choose an arm">
              {ARM_LABELS.map((l, i) => (
                <button key={l} className={arm === i ? "on" : ""} aria-pressed={arm === i} onClick={() => choose(i)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="steps">
              {JOURNEYS[arm].map(([t, d], i) => (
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
                  <PhoneBody arm={arm} step={step} />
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
