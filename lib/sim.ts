// Seeded traffic simulator and the statistics behind the console.
// Everything here is SIMULATED. Rates and costs are assumptions, never real shopper data.
//
// The metric is net_saved_inr per order: the expected RTO cost avoided when a COD order converts to
// prepaid, minus the prepaid discount paid to that shopper, minus what the nudge cost. The key assumption that makes a policy worth generating: the AI voice
// call converts more as cart value rises (a human-sounding call builds trust on a bigger purchase),
// while a WhatsApp message converts about the same at every cart value. The call costs ~46x more.

export const ARMS = ["Control", "WhatsApp message", "AI voice call"] as const;
/** Variant keys of the Flagsmith multivariate flag `cod_intervention`. */
export const ARM_KEYS = ["control", "whatsapp", "ai_voice"] as const;
export type ArmIndex = 0 | 1 | 2;

export const FLAG_EXPERIMENT = "cod_intervention";
export const FLAG_POLICY = "prepaid_policy_threshold";

export const SPLIT = [0.34, 0.33, 0.33] as const;
/** Cancellation rate per arm (share of orders cancelled instead of paid). Drives the guardrail. */
export const CANCEL = [0.016, 0.018, 0.02] as const;
/**
 * Assumed cost of one nudge in rupees (estimate). The WhatsApp offer is a Meta *marketing* template
 * (not utility), vendor-reported at roughly ₹0.70-0.80 per message; we use ₹0.75. The AI call is
 * ~1 minute at roughly ₹3-6 a minute plus telephony.
 */
export const COST = [0, 0.75, 5.5] as const;
/** Expected RTO loss avoided when a COD order converts to prepaid, in rupees (an estimate, not a fixed cost). */
export const RTO_SAVED = 250;
/** Prepaid discount given to every shopper who converts, in rupees. Paid even to shoppers who would have accepted the parcel anyway. */
export const OFFER_INR = 30;
/** net_saved_inr for one order. The single source of the money formula: (RTO_SAVED - OFFER_INR) x converted - cost. */
export function netSaved(converted: boolean, cost: number): number {
  return (converted ? RTO_SAVED - OFFER_INR : 0) - cost;
}
export const COLORS = ["#8b8f9c", "#ff7a2f", "#4f46ff"] as const;
/** Number of distinct simulated shoppers. Orders are drawn from this pool so some shoppers repeat. */
export const POOL = 6000;
/** Fixed seed so every visitor sees the same demo. */
export const SEED = 1;

export const CART_MIN = 300;
export const CART_MAX = 3000;
export const BAND_WIDTH = 300;
export const BANDS = (CART_MAX - CART_MIN) / BAND_WIDTH;
/** COD orders per month used to turn a per-order gain into a monthly figure (assumption). */
export const MONTHLY_ORDERS = 10000;

/** Simulated true prepaid-conversion rate. Control and WhatsApp are flat; AI voice rises with cart value. */
export function rateFor(arm: number, cart: number): number {
  if (arm === 0) return 0.05;
  if (arm === 1) return 0.12;
  return 0.1 + (0.14 * (cart - CART_MIN)) / (CART_MAX - CART_MIN);
}

export type ArmStats = {
  /** Orders, conversions, cancellations. */
  n: number;
  c: number;
  x: number;
  /** Running sums of cart value (x) and net_saved_inr (y) for the regression and the variance. */
  sx: number;
  sxx: number;
  sy: number;
  syy: number;
  sxy: number;
};
export type OrderEvent = {
  id: number;
  arm: ArmIndex;
  cart: number;
  converted: boolean;
  failOpen?: boolean;
  /** First 4 hex characters of the hashed shopper identity, for display ("Shopper #a3f9"). Never more. */
  shopper?: string;
};

export type SimState = {
  seed: number;
  arms: [ArmStats, ArmStats, ArmStats];
  /** Orders and net_saved_inr per arm per cart band, for the empirical dots on the policy chart. */
  cellN: number[][];
  cellNet: number[][];
  hist: [number[], number[], number[]];
  feed: OrderEvent[];
  nextId: number;
  total: number;
  /** 1 where a shopper id has ordered before. */
  seen: Uint8Array;
  /** Orders placed by a shopper who had ordered before. */
  repeats: number;
  /** Id of the most recent order that converted to prepaid. */
  lastPaid: number;
};

export function rng(seed: number): [number, number] {
  // mulberry32, returns [value, nextSeed]
  const s = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

/** Sticky assignment: a pure function of the shopper id, like a hash of the phone number. */
export function armOfShopper(id: number): ArmIndex {
  const [u] = rng(Math.imul(id + 1, 2654435761));
  return u < SPLIT[0] ? 0 : u < SPLIT[0] + SPLIT[1] ? 1 : 2;
}

export function bandOf(cart: number): number {
  return Math.min(BANDS - 1, Math.max(0, Math.floor((cart - CART_MIN) / BAND_WIDTH)));
}

function emptyArm(): ArmStats {
  return { n: 0, c: 0, x: 0, sx: 0, sxx: 0, sy: 0, syy: 0, sxy: 0 };
}
const grid = () => [0, 1, 2].map(() => Array<number>(BANDS).fill(0));

function clone(s: SimState): SimState {
  return {
    ...s,
    arms: s.arms.map((a) => ({ ...a })) as SimState["arms"],
    cellN: s.cellN.map((r) => [...r]),
    cellNet: s.cellNet.map((r) => [...r]),
    hist: s.hist.map((h) => [...h]) as SimState["hist"],
    feed: [...s.feed],
    seen: new Uint8Array(s.seen),
  };
}

function blank(): SimState {
  return {
    seed: SEED,
    arms: [emptyArm(), emptyArm(), emptyArm()],
    cellN: grid(),
    cellNet: grid(),
    hist: [[], [], []],
    feed: [],
    nextId: 4820,
    total: 0,
    seen: new Uint8Array(POOL),
    repeats: 0,
    lastPaid: 0,
  };
}

/** Cart values skew low, like real D2C baskets: most orders are small, a few are large. */
export function cartFrom(u: number): number {
  return Math.round(CART_MIN + (CART_MAX - CART_MIN) * Math.pow(u, 1.5));
}

/** Mutates `st`. Callers clone first. */
function step(st: SimState) {
  const [r1, s1] = rng(st.seed);
  const [r2, s2] = rng(s1);
  const [r3, s3] = rng(s2);
  const [r4, s4] = rng(s3);
  const shopper = Math.min(POOL - 1, Math.floor(r1 * POOL));
  const arm = armOfShopper(shopper);
  const cart = cartFrom(r4);
  const q = rateFor(arm, cart);
  const converted = r2 < q;
  const cancelled = !converted && r3 < CANCEL[arm] / (1 - q);
  const y = netSaved(converted, COST[arm]);
  st.seed = s4;
  const a = st.arms[arm];
  a.n++;
  if (converted) a.c++;
  if (cancelled) a.x++;
  a.sx += cart;
  a.sxx += cart * cart;
  a.sy += y;
  a.syy += y * y;
  a.sxy += cart * y;
  const b = bandOf(cart);
  st.cellN[arm][b]++;
  st.cellNet[arm][b] += y;
  if (st.seen[shopper]) st.repeats++;
  else st.seen[shopper] = 1;
  st.nextId++;
  st.total++;
  if (converted) st.lastPaid = st.nextId;
  st.feed.unshift({ id: st.nextId, arm, cart, converted });
  if (st.feed.length > 5) st.feed.pop();
}

function snap(st: SimState) {
  st.hist = st.hist.map((h, i) => {
    const a = st.arms[i];
    const next = [...h, a.n ? a.c / a.n : 0];
    return next.length > 40 ? next.slice(next.length - 40) : next;
  }) as SimState["hist"];
}

export function initialState(orders = 6000): SimState {
  const st = blank();
  for (let i = 0; i < orders; i++) {
    step(st);
    if (i % 150 === 0) snap(st);
  }
  return st;
}

export function addOrders(prev: SimState, count: number): SimState {
  const st = clone(prev);
  for (let i = 0; i < count; i++) step(st);
  snap(st);
  return st;
}

/**
 * Orders placed while Flagsmith is unreachable. The SDK fails open to control, so these shoppers get
 * no nudge and are excluded from the experiment (they never count toward an arm).
 */
export function addOutageOrders(prev: SimState, count: number): SimState {
  const st = clone(prev);
  let seed = st.seed;
  for (let i = 0; i < count; i++) {
    const [u, next] = rng(seed);
    seed = next;
    st.nextId++;
    st.feed.unshift({ id: st.nextId, arm: 0, cart: cartFrom(u), converted: false, failOpen: true });
    if (st.feed.length > 5) st.feed.pop();
  }
  st.seed = seed;
  return st;
}

export function rate(s: SimState, a: number): number {
  const x = s.arms[a];
  return x.n ? x.c / x.n : 0;
}

export function cancelRate(s: SimState, a: number): number {
  const x = s.arms[a];
  return x.n ? x.x / x.n : 0;
}

/** Mean net_saved_inr per order for an arm. */
export function netPerOrder(s: SimState, a: number): number {
  const x = s.arms[a];
  return x.n ? x.sy / x.n : 0;
}

function seNet(s: SimState, a: number): number {
  const x = s.arms[a];
  if (x.n < 2) return 0;
  const m = x.sy / x.n;
  const v = Math.max(0, x.syy / x.n - m * m);
  return Math.sqrt(v / x.n);
}

/** Standard normal CDF (Abramowitz and Stegun approximation). */
export function phi(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const r =
    d *
    t *
    (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - r : r;
}

export type Lift = {
  /** Difference in prepaid rate vs control, as a fraction. */
  d: number;
  /** Chance to beat control on net_saved_inr (normal approximation of the Bayesian readout). */
  win: number;
  /** 95% range of the gain in net_saved_inr per order, in rupees. */
  lo: number;
  hi: number;
  /** Gain in net_saved_inr per order vs control, in rupees. */
  netD: number;
  /** The same gain per 100 COD orders. */
  net: number;
};

export function lift(s: SimState, a: number): Lift {
  if (!a) return { d: 0, win: 0, lo: 0, hi: 0, netD: 0, net: 0 };
  const d = rate(s, a) - rate(s, 0);
  const netD = netPerOrder(s, a) - netPerOrder(s, 0);
  const sd = Math.sqrt(seNet(s, a) ** 2 + seNet(s, 0) ** 2) || 1;
  return { d, win: phi(netD / sd), lo: netD - 1.96 * sd, hi: netD + 1.96 * sd, netD, net: netD * 100 };
}

export function leader(s: SimState): 1 | 2 {
  return netPerOrder(s, 2) > netPerOrder(s, 1) ? 2 : 1;
}

/** Chi-squared statistic for arm sizes against the planned split. Fails above 9.21 (2 df, p = 0.01). */
export function chiSquared(counts: number[]): number {
  const tot = counts.reduce((x, y) => x + y, 0) || 1;
  return counts.reduce((sum, o, i) => {
    const e = SPLIT[i] * tot;
    return sum + (o - e) ** 2 / e;
  }, 0);
}
export const CHI_LIMIT = 9.21;

export const inr = (x: number) => "₹" + Math.round(x).toLocaleString("en-IN");
/** Rupees with paise precision, for per-message costs like ₹0.75. */
export const inr2 = (x: number) => "₹" + x.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
