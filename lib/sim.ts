// Seeded traffic simulator and the statistics behind the console.
// Everything here is SIMULATED. Rates are public benchmark estimates, never real shopper data.

export const ARMS = ["Control", "WhatsApp link", "AI call, Hindi"] as const;
export const ARM_KEYS = ["control", "whatsapp_link", "ai_call"] as const;
export type ArmIndex = 0 | 1 | 2;

export const SPLIT = [0.34, 0.33, 0.33] as const;
/** Simulated true prepaid-conversion rate per arm. */
export const RATE = [0.118, 0.174, 0.231] as const;
/** Assumed cost of one nudge in rupees (estimate). */
export const COST = [0, 1, 4] as const;
/** Estimated rupees saved per COD order that converts to prepaid: (37.5% - 5.3%) x Rs 350. */
export const SAVE_PER_CONVERSION = (0.375 - 0.053) * 350;
export const COLORS = ["#8b8f9c", "#ff7a2f", "#4f46ff"] as const;

export type ArmStats = { n: number; c: number };
export type OrderEvent = { id: number; arm: ArmIndex; converted: boolean };

export type SimState = {
  seed: number;
  arms: [ArmStats, ArmStats, ArmStats];
  hist: [number[], number[], number[]];
  feed: OrderEvent[];
  nextId: number;
  total: number;
};

export function rng(seed: number): [number, number] {
  // mulberry32, returns [value, nextSeed]
  const s = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

export function initialState(orders = 1500): SimState {
  let st: SimState = {
    seed: 42,
    arms: [
      { n: 0, c: 0 },
      { n: 0, c: 0 },
      { n: 0, c: 0 },
    ],
    hist: [[], [], []],
    feed: [],
    nextId: 4820,
    total: 0,
  };
  for (let i = 0; i < orders; i++) {
    st = addOrder(st);
    if (i % 36 === 0) st = snapshot(st);
  }
  return st;
}

export function addOrder(prev: SimState): SimState {
  const [r1, s1] = rng(prev.seed);
  const [r2, s2] = rng(s1);
  const arm: ArmIndex = r1 < SPLIT[0] ? 0 : r1 < SPLIT[0] + SPLIT[1] ? 1 : 2;
  const converted = r2 < RATE[arm];
  const arms = prev.arms.map((a) => ({ ...a })) as SimState["arms"];
  arms[arm].n++;
  if (converted) arms[arm].c++;
  const id = prev.nextId + 1;
  return {
    ...prev,
    seed: s2,
    arms,
    nextId: id,
    total: prev.total + 1,
    feed: [{ id, arm, converted }, ...prev.feed].slice(0, 5),
  };
}

export function addOrders(prev: SimState, count: number): SimState {
  let s = prev;
  for (let i = 0; i < count; i++) s = addOrder(s);
  return snapshot(s);
}

export function snapshot(prev: SimState): SimState {
  const hist = prev.hist.map((h, i) => {
    const a = prev.arms[i];
    const next = [...h, a.n ? a.c / a.n : 0];
    return next.length > 40 ? next.slice(next.length - 40) : next;
  }) as SimState["hist"];
  return { ...prev, hist };
}

export function rate(s: SimState, a: number): number {
  const x = s.arms[a];
  return x.n ? x.c / x.n : 0;
}

function se(s: SimState, a: number): number {
  const q = rate(s, a);
  const n = s.arms[a].n || 1;
  return Math.sqrt((q * (1 - q)) / n);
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
  /** Probability the arm beats control (normal approximation). */
  win: number;
  lo: number;
  hi: number;
  /** Estimated net rupees saved per 100 COD orders. */
  net: number;
};

export function lift(s: SimState, a: number): Lift {
  if (!a) return { d: 0, win: 0, lo: 0, hi: 0, net: 0 };
  const d = rate(s, a) - rate(s, 0);
  const sd = Math.sqrt(se(s, a) ** 2 + se(s, 0) ** 2) || 1;
  return {
    d,
    win: phi(d / sd),
    lo: d - 1.96 * sd,
    hi: d + 1.96 * sd,
    net: d * 100 * SAVE_PER_CONVERSION - COST[a] * 100,
  };
}

export function leader(s: SimState): 1 | 2 {
  return lift(s, 2).net > lift(s, 1).net ? 2 : 1;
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
