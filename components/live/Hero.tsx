"use client";

import { COST, OFFER_INR, RTO_SAVED, inr, inr2 } from "@/lib/sim";
import { useSim } from "@/components/SimProvider";
import { useNow, type Mode } from "./shared";

/** The question, the stakes, and the one button that starts everything. */
export function Hero({ mode, onRun }: { mode: Mode; onRun: () => void }) {
  const { starting, startingAt, loaded } = useSim();
  const now = useNow(starting);
  const waited = starting && startingAt && now ? (now - startingAt) / 1000 : 0;
  const showCta = mode === "preview" || mode === "starting";

  return (
    <header className="lv-hero" id="live-hero">
      <div className="lv-hero-main">
        <p className="lv-kicker">
          <i aria-hidden="true" />
          Live experiment on Flagsmith, with simulated shoppers
        </p>
        <h1>When is a ₹5.50 AI call worth it, and when is a ₹0.75 WhatsApp enough?</h1>
        <p className="lv-lede">
          Shops lose money on every Cash-on-Delivery parcel that gets refused at the door. A small discount to pay upfront prevents that, if the shopper hears about it. This experiment finds which reminder earns that switch for the least money, at every cart value.
        </p>

        {showCta && (
          <div className="lv-cta">
            <button
              className={"lv-run" + (starting ? " busy" : " idle")}
              onClick={onRun}
              disabled={starting}
              aria-describedby="lv-run-sub"
            >
              <span className="pl" aria-hidden="true">
                {starting ? (
                  <span className="lv-spin" />
                ) : (
                  <svg viewBox="0 0 24 24">
                    <path d="M7 4.5v15l12.5-7.5z" />
                  </svg>
                )}
              </span>
              <span className="lv-run-t">{starting ? "Starting a Flagsmith experiment…" : "Run the experiment"}</span>
            </button>
            <p className="lv-run-sub" id="lv-run-sub" role="status" aria-live="polite">
              {starting
                ? waited > 4
                  ? "The server may be waking up after a quiet spell. The first start can take up to 30 seconds."
                  : "Creating the experiment in Flagsmith and splitting shoppers 34 / 33 / 33."
                : loaded
                  ? "Sends simulated COD orders through the real Flagsmith flag. Takes about a minute, and you can pause any time."
                  : "Sends simulated COD orders through the real Flagsmith flag. Connecting to the server…"}
            </p>
          </div>
        )}
      </div>

      <aside className="lv-facts" aria-label="The money in play, per order">
        <h2>The money in play, per order</h2>
        <div className="lv-fact">
          <span>A refused COD parcel costs the shop about</span>
          <b>{inr(RTO_SAVED)}</b>
        </div>
        <div className="lv-fact">
          <span>Discount offered for paying upfront</span>
          <b>{inr(OFFER_INR)}</b>
        </div>
        <div className="lv-fact">
          <span>
            <i style={{ background: "var(--a)" }} />
            One WhatsApp message
          </span>
          <b>{inr2(COST[1])}</b>
        </div>
        <div className="lv-fact">
          <span>
            <i style={{ background: "var(--c)" }} />
            One AI voice call
          </span>
          <b>{inr2(COST[2])}</b>
        </div>
        <p>All estimates. The call is assumed to persuade more shoppers as the cart gets bigger.</p>
      </aside>
    </header>
  );
}
