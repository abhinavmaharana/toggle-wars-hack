import "server-only";
import { BANDS, bandOf, type ArmIndex, type OrderEvent, type SimState } from "./sim";
import { ARM_KEYS, allEvents, allOrders, getRollout } from "./store";

// Rebuilds the same SimState the frontend simulator produces, but from the orders and events this
// server actually sent through Flagsmith. computePolicy, lift and the charts then run unchanged on
// real pipeline data. An order counts in its arm once it has an exposure and its net_saved_inr event.

export type WireSimState = Omit<SimState, "seen">;

/** A short, display-only shopper tag: the first 4 hex characters of the hashed identity, never more. */
const shopperTag = (identity: string): string | undefined => /^[0-9a-f]{4}/i.exec(identity)?.[0].toLowerCase();

export function buildSimState(): WireSimState {
  const per = new Map<string, { conv: boolean; canc: boolean; net: number | null }>();
  for (const e of allEvents()) {
    const r = per.get(e.orderId) ?? { conv: false, canc: false, net: null };
    if (e.event === "order_converted") r.conv = true;
    else if (e.event === "order_cancelled") r.canc = true;
    else if (e.event === "net_saved_inr") r.net = e.value;
    per.set(e.orderId, r);
  }

  const arms = [0, 1, 2].map(() => ({ n: 0, c: 0, x: 0, sx: 0, sxx: 0, sy: 0, syy: 0, sxy: 0 })) as SimState["arms"];
  const grid = () => [0, 1, 2].map(() => Array<number>(BANDS).fill(0));
  const cellN = grid();
  const cellNet = grid();
  const hist: SimState["hist"] = [[], [], []];
  const feed: OrderEvent[] = [];
  const seen = new Set<string>();
  let repeats = 0;
  let lastPaid = 0;
  let counted = 0;

  // Only the current experiment's orders count, so a re-run starts from zero like Flagsmith does.
  const expId = getRollout().experimentId ?? null;
  const orders = allOrders().sort((a, b) => a.createdAt - b.createdAt);
  orders.forEach((o, i) => {
    const id = 4821 + i;
    const arm = ARM_KEYS.indexOf(o.arm) as ArmIndex;
    const r = per.get(o.orderId);
    const inExperiment =
      o.exposedAt !== null && r?.net !== null && r?.net !== undefined && (expId === null || o.experimentId === expId);
    feed.unshift({
      id,
      arm,
      cart: o.cartValueInr,
      converted: inExperiment ? r!.conv : Boolean(o.feedConverted),
      failOpen: o.failedOpen || undefined,
      shopper: shopperTag(o.identity),
    });
    if (feed.length > 5) feed.pop();
    if (!inExperiment) return;

    const y = r!.net as number;
    const a = arms[arm];
    a.n++;
    if (r!.conv) a.c++;
    if (r!.canc) a.x++;
    a.sx += o.cartValueInr;
    a.sxx += o.cartValueInr * o.cartValueInr;
    a.sy += y;
    a.syy += y * y;
    a.sxy += o.cartValueInr * y;
    const b = bandOf(o.cartValueInr);
    cellN[arm][b]++;
    cellNet[arm][b] += y;
    if (seen.has(o.identity)) repeats++;
    else seen.add(o.identity);
    if (r!.conv) lastPaid = id;
    if (counted++ % 150 === 0) {
      for (let k = 0; k < 3; k++) {
        hist[k].push(arms[k].n ? arms[k].c / arms[k].n : 0);
        if (hist[k].length > 40) hist[k].shift();
      }
    }
  });
  for (let k = 0; k < 3; k++) hist[k].push(arms[k].n ? arms[k].c / arms[k].n : 0);

  return {
    seed: 0,
    arms,
    cellN,
    cellNet,
    hist,
    feed,
    nextId: 4821 + orders.length,
    total: counted,
    repeats,
    lastPaid,
  };
}

/** Full SimState for server-side maths (computePolicy). `seen` is only used by the frontend simulator. */
export function serverSimState(): SimState {
  return { ...buildSimState(), seen: new Uint8Array(0) };
}
