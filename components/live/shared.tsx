"use client";

import { useEffect, useState } from "react";
import { useTween } from "@/components/useTween";
import { COLORS, COST, inr2 } from "@/lib/sim";

/** The three lanes in plain words. Index matches the cod_intervention arms (control, whatsapp, ai_voice). */
export const LANES = [
  { name: "Do nothing", short: "Nothing", flag: "control", cost: "No nudge, costs nothing", price: "free", gets: "gets no message", color: COLORS[0] },
  { name: "WhatsApp message", short: "WhatsApp", flag: "whatsapp", cost: `${inr2(COST[1])} a message`, price: inr2(COST[1]), gets: "gets a WhatsApp", color: COLORS[1] },
  { name: "AI voice call", short: "AI call", flag: "ai_voice", cost: `${inr2(COST[2])} a call`, price: inr2(COST[2]), gets: "gets a phone call", color: COLORS[2] },
] as const;

/** "Shopper #a3f9" from the 4-character tag the server sends, never more. */
export const shopperName = (tag?: string) => (tag ? `Shopper #${tag.slice(0, 4)}` : "Simulated shopper");

export type Mode = "preview" | "starting" | "live" | "paused" | "ended" | "shipped";

export function Lock() {
  return (
    <svg className="lk" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" />
    </svg>
  );
}

/** A number that eases to its new value. */
export function Num({ v, fmt }: { v: number; fmt: (x: number) => string }) {
  const t = useTween(v);
  return <>{fmt(t)}</>;
}

/** Current time, ticking every `ms` while `on`. Returns 0 until the first tick. */
export function useNow(on: boolean, ms = 500): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [on, ms]);
  return now;
}

export const count = (n: number) => Math.round(n).toLocaleString("en-IN");
export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const signed = (x: number) => (x >= 0 ? "+" : "−") + "₹" + Math.abs(x).toFixed(2);
/** Rupees with paise, for per-order money: ₹14.20, −₹0.40. */
export const rs = (x: number) => (x < 0 ? "−" : "") + "₹" + Math.abs(x).toFixed(2);
/** A win probability in words-friendly form: never claims 0% or 100%. */
export const chance = (p: number) => (p > 0.99 ? "over 99%" : p < 0.01 ? "under 1%" : `${Math.round(p * 100)}%`);
