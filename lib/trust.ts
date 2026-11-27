// The four Trust Panel checks, computed from the simulator's evidence.
// "Breaking" a check injects a fault so the failure state can be demonstrated. It is a demo control, not real data.

import { ARMS, CHI_LIMIT, armOfShopper, cancelRate, chiSquared, type ArmIndex, type SimState } from "./sim";

export const CHECK_IDS = ["split", "sticky", "exposure", "guardrail"] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export const CANCEL_LIMIT = 0.03;

export type TrustResult = {
  split: { pass: boolean; observed: number[]; chi: number };
  sticky: { pass: boolean; checked: number; violations: number; shoppers: { first: ArmIndex; second: ArmIndex }[] };
  exposure: { pass: boolean; checked: number; violations: number; example: { order: number; exposedMs: number; paidMs: number } };
  guardrail: { pass: boolean; rate: number; worst: string };
  failing: number;
  verdict: "trust" | "do_not_trust";
};

const SAMPLE_SHOPPERS = Array.from({ length: 20 }, (_, i) => i * 277 + 13);

export function computeTrust(sim: SimState, broken: ReadonlySet<CheckId>): TrustResult {
  // 1. Sample ratio mismatch.
  const total = sim.arms.reduce((t, a) => t + a.n, 0) || 1;
  const observed = broken.has("split") ? [0.5, 0.25, 0.25] : sim.arms.map((a) => a.n / total);
  const chi = chiSquared(observed.map((o) => o * total));
  const split = { pass: chi <= CHI_LIMIT, observed, chi };

  // 2. Sticky identity: the same shopper must see the same arm on every visit.
  const shoppers = SAMPLE_SHOPPERS.map((id, i) => {
    const first = armOfShopper(id);
    const second = (broken.has("sticky") && i % 5 === 2 ? (first + 1) % 3 : first) as ArmIndex;
    return { first, second };
  });
  const stickyViolations = broken.has("sticky") ? Math.max(1, Math.round(sim.repeats * 0.04)) : 0;
  const sticky = { pass: stickyViolations === 0, checked: sim.repeats, violations: stickyViolations, shoppers };

  // 3. Exposure before conversion: every paid order needs an earlier exposure record.
  const conversions = sim.arms.reduce((t, a) => t + a.c, 0);
  const exposureViolations = broken.has("exposure") ? Math.max(1, Math.round(conversions * 0.06)) : 0;
  const exposure = {
    pass: exposureViolations === 0,
    checked: conversions,
    violations: exposureViolations,
    example: broken.has("exposure")
      ? { order: sim.lastPaid, exposedMs: 5200, paidMs: 3100 }
      : { order: sim.lastPaid, exposedMs: 1200, paidMs: 38000 },
  };

  // 4. Guardrail: cancellations in the treated arms must stay under the limit.
  const treated = [1, 2].map((a) => ({ name: ARMS[a], r: cancelRate(sim, a) + (broken.has("guardrail") ? 0.024 : 0) }));
  const worst = treated.reduce((w, t) => (t.r > w.r ? t : w));
  const guardrail = { pass: worst.r <= CANCEL_LIMIT, rate: worst.r, worst: worst.name };

  const failing = [split.pass, sticky.pass, exposure.pass, guardrail.pass].filter((p) => !p).length;
  return { split, sticky, exposure, guardrail, failing, verdict: failing ? "do_not_trust" : "trust" };
}
