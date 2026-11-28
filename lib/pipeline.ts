import "server-only";
import { armForCart } from "./policy";
import {
  FlagsmithError,
  assign,
  exposureEvent,
  metricEvent,
  sendEvents,
  type ArmConfig,
  type FlagsmithEvent,
} from "./flagsmith";
import { identityOf, identityPrefix, isE164 } from "./identity";
import {
  METRIC_EVENTS,
  addEvent,
  getOrder,
  getRollout,
  hasOutcome,
  putOrder,
  type Arm,
  type MetricEvent,
  type OrderRecord,
} from "./store";

// The order and event pipeline behind POST /api/orders and POST /api/events. The simulator calls
// these same functions, so simulated traffic takes the real path.

export type Result<T> = { ok: true; status: number; body: T } | { ok: false; status: number; body: { error: string } };
const fail = (status: number, error: string) => ({ ok: false as const, status, body: { error } });

/** Where outgoing Flagsmith events go. Default sends immediately; the simulator passes a batching sink. */
export type EventSink = (events: FlagsmithEvent[]) => Promise<void>;
const sendNow: EventSink = async (events) => {
  await sendEvents(events);
};

// ---------- orders ----------

export type OrderInput = { orderId: string; phone: string; cartValueInr: number; simulated: boolean };

export type OrderResponse = {
  orderId: string;
  arm: Arm;
  identity: string;
  exposureLogged: boolean;
  failedOpen: boolean;
  viaPolicy: boolean;
  simulated: boolean;
};

export function parseOrder(raw: unknown): OrderInput | string {
  if (!raw || typeof raw !== "object") return "Send a JSON object.";
  const b = raw as Record<string, unknown>;
  if (typeof b.orderId !== "string" || !/^[\w-]{1,64}$/.test(b.orderId)) return "orderId must be 1-64 letters, digits, - or _.";
  if (typeof b.phone !== "string" || !isE164(b.phone)) return "phone must be an E.164 number, like +919812345678.";
  if (typeof b.cartValueInr !== "number" || !Number.isFinite(b.cartValueInr) || b.cartValueInr <= 0 || b.cartValueInr > 1e7)
    return "cartValueInr must be a positive number of rupees.";
  if (b.simulated !== undefined && typeof b.simulated !== "boolean") return "simulated must be true or false.";
  return { orderId: b.orderId, phone: b.phone, cartValueInr: Math.round(b.cartValueInr), simulated: b.simulated ?? false };
}

const toResponse = (o: OrderRecord): OrderResponse => ({
  orderId: o.orderId,
  arm: o.arm,
  identity: identityPrefix(o.identity),
  exposureLogged: o.exposedAt !== null,
  failedOpen: o.failedOpen,
  viaPolicy: o.viaPolicy,
  simulated: o.simulated,
});

/**
 * A COD order arrives: hash the phone, ask Flagsmith for the arm, log the exposure first, then nudge.
 * Fail open: if Flagsmith cannot assign or the exposure cannot be logged, the order is control with
 * no nudge and stays out of the experiment. Intent to treat: once the exposure is logged the order
 * counts in its arm even if the nudge later fails.
 */
export async function processOrder(
  input: OrderInput,
  sink: EventSink = sendNow,
  opts: { outage?: boolean } = {},
): Promise<Result<OrderResponse>> {
  const existing = getOrder(input.orderId);
  if (existing) return { ok: true, status: 200, body: toResponse(existing) };

  const identity = identityOf(input.phone);
  const traits = { cart_value_inr: input.cartValueInr };
  const now = Date.now();
  const base: OrderRecord = {
    orderId: input.orderId,
    identity,
    arm: "control",
    cartValueInr: input.cartValueInr,
    exposedAt: null,
    experimentId: null,
    failedOpen: false,
    viaPolicy: false,
    nudge: "none",
    createdAt: now,
    simulated: input.simulated,
  };

  // Kill switch: control for everyone, at once, without waiting on Flagsmith.
  if (getRollout().stage === 0) {
    putOrder(base);
    return { ok: true, status: 200, body: toResponse(base) };
  }

  let a;
  try {
    // Demo fault: behave exactly as if Flagsmith were unreachable.
    if (opts.outage) throw new FlagsmithError("Simulated Flagsmith outage");
    a = await assign(identity, traits);
  } catch (e) {
    if (!(e instanceof FlagsmithError)) throw e;
    const order = { ...base, failedOpen: true };
    putOrder(order);
    return { ok: true, status: 200, body: toResponse(order) };
  }

  let arm = a.arm;
  let viaPolicy = false;
  // Once a policy is deployed, treated (non-holdout) orders follow the cart-value rule.
  if (a.policyThreshold !== null && arm !== "control") {
    arm = armForCart(a.policyThreshold, input.cartValueInr) === 2 ? "ai_voice" : "whatsapp";
    viaPolicy = true;
  }

  let exposedAt: number | null = null;
  if (a.inExperiment && a.experimentId !== null) {
    try {
      await sink([exposureEvent(identity, a.arm, a.experimentId, traits, now, { simulated: input.simulated, order_id: input.orderId })]);
      exposedAt = now;
    } catch (e) {
      if (!(e instanceof FlagsmithError)) throw e;
      // Cannot prove the exposure, so do not treat this shopper.
      const order = { ...base, failedOpen: true };
      putOrder(order);
      return { ok: true, status: 200, body: toResponse(order) };
    }
  }

  const order: OrderRecord = { ...base, arm, exposedAt, experimentId: a.experimentId, viaPolicy };
  putOrder(order);
  order.nudge = await runNudge(order, a.config);
  putOrder(order);
  return { ok: true, status: 200, body: toResponse(order) };
}

/** Send the arm's nudge. Simulated orders never contact a real shopper. */
async function runNudge(order: OrderRecord, config: ArmConfig | null): Promise<OrderRecord["nudge"]> {
  if (order.arm === "control") return "none";
  if (order.simulated) return "simulated";
  if (!config) return "failed";
  // Real delivery (WhatsApp pay link, Sarvam call) is wired in step 6. Until then a real order is
  // logged as a failed nudge, which under intent to treat still counts in its arm.
  return "failed";
}

// ---------- events ----------

export type EventInput = { orderId: string; event: MetricEvent; value: number | null };
export type EventResponse = { orderId: string; event: MetricEvent; value: number | null; forwarded: true; simulated: boolean };

const VALUE_EVENTS: ReadonlySet<MetricEvent> = new Set(["net_saved_inr", "intervention_cost_inr"]);
const OUTCOME_EVENTS: ReadonlySet<MetricEvent> = new Set(["order_converted", "order_cancelled"]);

export function parseEvent(raw: unknown): EventInput | string {
  if (!raw || typeof raw !== "object") return "Send a JSON object.";
  const b = raw as Record<string, unknown>;
  if (typeof b.orderId !== "string" || !b.orderId) return "orderId is required.";
  if (typeof b.event !== "string" || !(METRIC_EVENTS as readonly string[]).includes(b.event))
    return `event must be one of: ${METRIC_EVENTS.join(", ")}.`;
  const event = b.event as MetricEvent;
  if (VALUE_EVENTS.has(event)) {
    if (typeof b.value !== "number" || !Number.isFinite(b.value)) return `${event} needs a numeric value in rupees.`;
    if (event === "intervention_cost_inr" && b.value < 0) return "intervention_cost_inr cannot be negative.";
    return { orderId: b.orderId, event, value: Math.round(b.value * 100) / 100 };
  }
  return { orderId: b.orderId, event, value: null };
}

export async function processEvent(input: EventInput, sink: EventSink = sendNow): Promise<Result<EventResponse>> {
  const order = getOrder(input.orderId);
  if (!order) return fail(404, `No order ${input.orderId}.`);
  if (order.exposedAt === null)
    return fail(409, `Order ${input.orderId} has no exposure, so it is not in the experiment. Events are only accepted after an exposure.`);
  if (OUTCOME_EVENTS.has(input.event)) {
    if (hasOutcome(input.orderId)) return fail(409, `Order ${input.orderId} already has a conversion or cancellation.`);
  }

  // Strictly after the exposure, so Flagsmith counts it.
  const at = Math.max(Date.now(), order.exposedAt + 1);
  try {
    await sink([
      metricEvent(input.event, order.identity, input.value, { cart_value_inr: order.cartValueInr }, at, {
        simulated: order.simulated,
        order_id: order.orderId,
      }),
    ]);
  } catch (e) {
    if (!(e instanceof FlagsmithError)) throw e;
    return fail(502, `Could not deliver the event to Flagsmith: ${e.message}`);
  }
  addEvent({ orderId: order.orderId, identity: order.identity, arm: order.arm, event: input.event, value: input.value, at, simulated: order.simulated });
  return { ok: true, status: 200, body: { orderId: order.orderId, event: input.event, value: input.value, forwarded: true, simulated: order.simulated } };
}
