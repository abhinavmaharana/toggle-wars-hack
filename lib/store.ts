import "server-only";
import fs from "node:fs";
import path from "node:path";

// Exposure and event store. In memory, mirrored to .data/store.json (gitignored) so a dev-server
// restart does not lose the demo. Holds only: order id, hashed identity, arm, cart value, timestamps,
// event names and values, and the simulated flag. Never a phone number or a name.

export type Arm = "control" | "whatsapp" | "ai_voice";
export const ARM_KEYS: readonly Arm[] = ["control", "whatsapp", "ai_voice"];

export type OrderRecord = {
  orderId: string;
  identity: string;
  arm: Arm;
  cartValueInr: number;
  /** When the exposure was recorded (ms). Null when the order never entered the experiment. */
  exposedAt: number | null;
  experimentId: number | null;
  /** Flagsmith was unreachable or errored, so the order fell back to control with no nudge. */
  failedOpen: boolean;
  /** The arm came from the deployed policy threshold rather than the experiment split. */
  viaPolicy: boolean;
  nudge: "none" | "sent" | "failed" | "simulated";
  createdAt: number;
  simulated: boolean;
  /** A real Sarvam call placed for this order (ai_voice, not simulated). No phone number is kept. */
  call?: { attemptId: string; at: number };
  /** Simulator only, for the order feed: outcome of an order outside the experiment (policy live). Not a metric. */
  feedConverted?: boolean;
};

export const METRIC_EVENTS = ["order_converted", "order_cancelled", "intervention_cost_inr", "net_saved_inr"] as const;
export type MetricEvent = (typeof METRIC_EVENTS)[number];

export type EventRecord = {
  orderId: string;
  identity: string;
  arm: Arm;
  event: MetricEvent;
  value: number | null;
  at: number;
  simulated: boolean;
};

/** Where the server-side simulator is in its seeded stream, so successive runs continue it. */
export type SimCursor = { seed: number; state: number; index: number };

/** Rollout ladder position (0 dark launch .. 4 policy live) and the threshold this server deployed. */
export type RolloutState = {
  stage: number;
  threshold: number | null;
  updatedAt: number;
  /** The Flagsmith experiment whose orders the console counts. Null/absent: count every exposed order. */
  experimentId?: number | null;
};

type Data = { orders: Record<string, OrderRecord>; events: EventRecord[]; sim?: SimCursor; rollout?: RolloutState };

// PP_STORE_FILE lets a second local server (tests) keep its own store.
const FILE = process.env.PP_STORE_FILE || path.join(process.cwd(), ".data", "store.json");

// One store per server process, shared across route modules and hot reloads.
const g = globalThis as unknown as { __ppStore?: Data; __ppSaveTimer?: NodeJS.Timeout; __ppOutcomes?: Set<string> };

const OUTCOMES = new Set(["order_converted", "order_cancelled"]);

function load(): Data {
  if (g.__ppStore) return g.__ppStore;
  let data: Data = { orders: {}, events: [] };
  try {
    data = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ FILE, "utf8")) as Data;
  } catch {
    // No file yet, or unreadable: start empty.
  }
  g.__ppStore = data;
  return data;
}

function scheduleSave() {
  if (g.__ppSaveTimer) return;
  g.__ppSaveTimer = setTimeout(() => {
    g.__ppSaveTimer = undefined;
    try {
      fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(FILE), { recursive: true });
      fs.writeFileSync(/*turbopackIgnore: true*/ FILE, JSON.stringify(load()));
    } catch {
      // Read-only filesystem (some hosts): keep running in memory.
    }
  }, 250);
}

export function getOrder(orderId: string): OrderRecord | undefined {
  return load().orders[orderId];
}

export function putOrder(o: OrderRecord) {
  load().orders[o.orderId] = o;
  scheduleSave();
}

export function addEvent(e: EventRecord) {
  load().events.push(e);
  if (OUTCOMES.has(e.event)) outcomes().add(e.orderId);
  scheduleSave();
}

/** Orders that already have a conversion or cancellation. Indexed so the check stays fast. */
function outcomes(): Set<string> {
  if (!g.__ppOutcomes) g.__ppOutcomes = new Set(load().events.filter((e) => OUTCOMES.has(e.event)).map((e) => e.orderId));
  return g.__ppOutcomes;
}

export function hasOutcome(orderId: string): boolean {
  return outcomes().has(orderId);
}

/** Remove local events that could not be delivered, so the store never claims more than Flagsmith has. */
export function dropEvents(pred: (e: EventRecord) => boolean) {
  const d = load();
  d.events = d.events.filter((e) => !pred(e));
  g.__ppOutcomes = undefined;
  scheduleSave();
}

export function getSimCursor(): SimCursor | undefined {
  return load().sim;
}

export function setSimCursor(c: SimCursor) {
  load().sim = c;
  scheduleSave();
}

export function getRollout(): RolloutState {
  return load().rollout ?? { stage: 3, threshold: null, updatedAt: 0 };
}

/** False on a fresh server (new deploy, wiped disk) that has never saved a rollout. */
export function hasRollout(): boolean {
  return load().rollout !== undefined;
}

export function setRollout(r: RolloutState) {
  load().rollout = r;
  scheduleSave();
}

export function allOrders(): OrderRecord[] {
  return Object.values(load().orders);
}

export function allEvents(): EventRecord[] {
  return load().events;
}

export function resetStore() {
  g.__ppStore = { orders: {}, events: [] };
  g.__ppOutcomes = undefined;
  scheduleSave();
}
