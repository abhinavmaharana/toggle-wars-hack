import "server-only";
import { sendEvents, type FlagsmithEvent } from "./flagsmith";
import { processEvent, processOrder, type EventSink } from "./pipeline";
import { CANCEL, COST, POOL, SEED, cartFrom, netSaved, rateFor, rng } from "./sim";
import { ARM_KEYS, dropEvents, getOrder, getSimCursor, putOrder, setSimCursor, type Arm } from "./store";

// Seeded server-side traffic simulator. Every order goes through the same processOrder/processEvent
// path as a real one, so Flagsmith sees real assignments, exposures and metric events. Everything it
// creates is marked simulated. Rates, costs and the cart mix come from lib/sim.ts (assumptions, not data).
//
// The stream is a pure function of the seed: shopper, conversion draw, cancellation draw and cart value
// are drawn exactly like lib/sim.ts `step`. Only the arm comes from Flagsmith instead of the local hash.
// Successive runs continue the stream, so orders are never re-used.

export const MAX_ORDERS_PER_RUN = 500;
/**
 * Orders per seeded stream. Each new shopper costs one Flagsmith API call (repeat shoppers are cached),
 * and the free plan allows 50,000 calls a month, so a stream stops here.
 */
export const MAX_ORDERS_PER_SEED = 8000;

export class SimLimitError extends Error {}
const CONCURRENCY = 8;

export type SimulateResult = {
  simulated: true;
  seed: number;
  /** Position of the first and next order in the seeded stream. */
  fromIndex: number;
  nextIndex: number;
  orders: number;
  byArm: Record<Arm, number>;
  converted: number;
  cancelled: number;
  failedOpen: number;
  eventsSent: number;
  ms: number;
};

/** Fake but valid E.164 number for simulated shopper `id`. Hashed on arrival like any phone. */
const phoneOf = (id: number) => `+9170000${String(id).padStart(5, "0")}`;

/** Collects events for one batched send instead of a request per event. */
function batchingSink(): { sink: EventSink; events: FlagsmithEvent[] } {
  const events: FlagsmithEvent[] = [];
  return {
    events,
    sink: async (e) => {
      events.push(...e);
    },
  };
}

// One run at a time, so two requests never draw the same stretch of the stream.
let running: Promise<unknown> = Promise.resolve();

export function simulate(count: number, seed: number = SEED, opts: { outage?: boolean } = {}): Promise<SimulateResult> {
  const run = running.then(() => doSimulate(count, seed, opts));
  running = run.catch(() => undefined);
  return run;
}

async function doSimulate(count: number, seed: number, opts: { outage?: boolean }): Promise<SimulateResult> {
  const started = Date.now();
  const prev = getSimCursor();
  const cursor = prev && prev.seed === seed ? { ...prev } : { seed, state: seed, index: 0 };
  const fromIndex = cursor.index;
  if (cursor.index >= MAX_ORDERS_PER_SEED)
    throw new SimLimitError(`This stream has reached ${MAX_ORDERS_PER_SEED.toLocaleString("en-IN")} simulated orders, the cap that keeps the demo inside Flagsmith's free API quota.`);
  count = Math.min(count, MAX_ORDERS_PER_SEED - cursor.index);

  // 1. Draw the orders exactly like lib/sim.ts.
  const drafts = Array.from({ length: count }, () => {
    const [r1, s1] = rng(cursor.state);
    const [r2, s2] = rng(s1);
    const [r3, s3] = rng(s2);
    const [r4, s4] = rng(s3);
    cursor.state = s4;
    const index = cursor.index++;
    const shopper = Math.min(POOL - 1, Math.floor(r1 * POOL));
    return { orderId: `sim-${seed}-${index}`, shopper, r2, r3, cart: cartFrom(r4) };
  });
  setSimCursor(cursor);

  // 2. Orders through the real pipeline: Flagsmith assigns the arm, exposures are collected.
  const exposures = batchingSink();
  const placed: { orderId: string; arm: Arm; r2: number; r3: number; cart: number }[] = [];
  let failedOpen = 0;
  for (let i = 0; i < drafts.length; i += CONCURRENCY) {
    const chunk = drafts.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      chunk.map(async (d) => {
        if (getOrder(d.orderId)) return null; // already processed in an earlier run
        const r = await processOrder(
          { orderId: d.orderId, phone: phoneOf(d.shopper), cartValueInr: d.cart, simulated: true },
          exposures.sink,
          { outage: opts.outage },
        );
        return r.ok ? { d, body: r.body } : null;
      }),
    );
    for (const x of results) {
      if (!x) continue;
      if (x.body.failedOpen) failedOpen++;
      else if (x.body.exposureLogged) placed.push({ orderId: x.d.orderId, arm: x.body.arm, r2: x.d.r2, r3: x.d.r3, cart: x.d.cart });
      else {
        // Outside the experiment (policy live or dark launch): no metric events, but the feed still
        // shows what the simulated shopper did.
        const o = getOrder(x.d.orderId);
        if (o) putOrder({ ...o, feedConverted: x.d.r2 < rateFor(ARM_KEYS.indexOf(x.body.arm), x.d.cart) });
      }
    }
  }

  // 3. Exposures must reach Flagsmith before any metric event. If they cannot, undo them: those
  //    orders fail open and stay out of the experiment.
  try {
    await sendEvents(exposures.events);
  } catch {
    for (const p of placed) {
      const o = getOrder(p.orderId);
      if (o) putOrder({ ...o, arm: "control", exposedAt: null, failedOpen: true, nudge: "none" });
    }
    return summary();
  }

  // 4. Outcomes with the simulated rates, then the money metrics for every exposed order.
  const metrics = batchingSink();
  let converted = 0;
  let cancelled = 0;
  for (const p of placed) {
    const a = ARM_KEYS.indexOf(p.arm);
    const q = rateFor(a, p.cart);
    const isConverted = p.r2 < q;
    const isCancelled = !isConverted && p.r3 < CANCEL[a] / (1 - q);
    const cost = COST[a];
    if (isConverted) {
      converted++;
      await processEvent({ orderId: p.orderId, event: "order_converted", value: null }, metrics.sink);
    } else if (isCancelled) {
      cancelled++;
      await processEvent({ orderId: p.orderId, event: "order_cancelled", value: null }, metrics.sink);
    }
    await processEvent({ orderId: p.orderId, event: "intervention_cost_inr", value: cost }, metrics.sink);
    await processEvent({ orderId: p.orderId, event: "net_saved_inr", value: netSaved(isConverted, cost) }, metrics.sink);
  }
  try {
    await sendEvents(metrics.events);
  } catch (e) {
    const ids = new Set(placed.map((p) => p.orderId));
    dropEvents((ev) => ids.has(ev.orderId));
    throw e;
  }
  return summary(converted, cancelled, exposures.events.length + metrics.events.length);

  function summary(conv = 0, canc = 0, eventsSent = 0): SimulateResult {
    const byArm: Record<Arm, number> = { control: 0, whatsapp: 0, ai_voice: 0 };
    for (const p of placed) byArm[p.arm]++;
    const sent = eventsSent > 0;
    return {
      simulated: true,
      seed,
      fromIndex,
      nextIndex: cursor.index,
      orders: drafts.length,
      byArm: sent ? byArm : { control: 0, whatsapp: 0, ai_voice: 0 },
      converted: conv,
      cancelled: canc,
      failedOpen: sent ? failedOpen : failedOpen + placed.length,
      eventsSent,
      ms: Date.now() - started,
    };
  }
}
