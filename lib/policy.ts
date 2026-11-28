// Policy generator: turns the experiment's net_saved_inr data into a cart-value decision rule.
// For each arm we fit net_saved_inr against cart value (least squares on running sums), find the cart
// value where the AI voice line overtakes the WhatsApp line, and price the resulting policy against
// every single-arm alternative over the observed cart-value mix.

import {
  BANDS,
  BAND_WIDTH,
  CART_MAX,
  CART_MIN,
  MONTHLY_ORDERS,
  type ArmStats,
  type SimState,
} from "./sim";

export type Fit = { a: number; b: number };

function fitArm(x: ArmStats): Fit | null {
  if (x.n < 30) return null;
  const den = x.n * x.sxx - x.sx * x.sx;
  if (den <= 0) return null;
  const b = (x.n * x.sxy - x.sx * x.sy) / den;
  return { a: (x.sy - b * x.sx) / x.n, b };
}
const at = (f: Fit, cart: number) => f.a + f.b * cart;

export type PolicyMode = "learning" | "split" | "all_ai" | "all_whatsapp";

export type Band = {
  lo: number;
  hi: number;
  mid: number;
  /** Orders in this band across all arms. */
  n: number;
  /** Observed mean net_saved_inr per order, or null when the band has too few orders. */
  obs: [number | null, number | null, number | null];
};

export type Policy = {
  ready: boolean;
  mode: PolicyMode;
  /** Cart value in rupees at or above which AI voice is used. Rounded to ₹50. Null while learning. */
  threshold: number | null;
  fits: [Fit | null, Fit | null, Fit | null];
  bands: Band[];
  /** Expected net_saved_inr per order over the observed cart mix. */
  perOrder: { control: number; whatsapp: number; ai: number; policy: number } | null;
  /** Policy gain vs doing nothing, per 100 orders and per month at MONTHLY_ORDERS. */
  gainPer100: number;
  gainMonthly: number;
  /** Policy gain over the better of always-WhatsApp and always-AI, per 100 orders. */
  overBestSingle100: number;
  orders: number;
};

/** Orders needed in each of the WhatsApp and AI call arms before a policy is generated. */
export const MIN_ARM_ORDERS = 150;
const round50 = (v: number) => Math.round(v / 50) * 50;

export function computePolicy(sim: SimState): Policy {
  const fits = sim.arms.map(fitArm) as Policy["fits"];
  const bands: Band[] = Array.from({ length: BANDS }, (_, b) => {
    const lo = CART_MIN + b * BAND_WIDTH;
    const obs = [0, 1, 2].map((a) => (sim.cellN[a][b] >= 12 ? sim.cellNet[a][b] / sim.cellN[a][b] : null)) as Band["obs"];
    return { lo, hi: lo + BAND_WIDTH, mid: lo + BAND_WIDTH / 2, n: sim.cellN[0][b] + sim.cellN[1][b] + sim.cellN[2][b], obs };
  });
  const orders = sim.arms.reduce((t, a) => t + a.n, 0);
  const base = { fits, bands, orders };
  const [fc, fw, fa] = fits;
  if (!fc || !fw || !fa || sim.arms[1].n < MIN_ARM_ORDERS || sim.arms[2].n < MIN_ARM_ORDERS) {
    return { ready: false, mode: "learning", threshold: null, perOrder: null, gainPer100: 0, gainMonthly: 0, overBestSingle100: 0, ...base };
  }

  // Where does the AI line cross the WhatsApp line?
  const da = fa.a - fw.a;
  const db = fa.b - fw.b;
  let mode: PolicyMode;
  let threshold: number;
  if (db <= 0) {
    mode = da >= 0 ? "all_ai" : "all_whatsapp";
    threshold = da >= 0 ? CART_MIN : CART_MAX;
  } else {
    const t = -da / db;
    if (t <= CART_MIN) {
      mode = "all_ai";
      threshold = CART_MIN;
    } else if (t >= CART_MAX) {
      mode = "all_whatsapp";
      threshold = CART_MAX;
    } else {
      mode = "split";
      threshold = Math.min(CART_MAX - 50, Math.max(CART_MIN + 50, round50(t)));
    }
  }

  // Price each strategy over the observed cart mix.
  const total = bands.reduce((t, b) => t + b.n, 0) || 1;
  let control = 0;
  let whatsapp = 0;
  let ai = 0;
  let policy = 0;
  for (const b of bands) {
    const w = b.n / total;
    const wa = at(fw, b.mid);
    const av = at(fa, b.mid);
    control += w * at(fc, b.mid);
    whatsapp += w * wa;
    ai += w * av;
    policy += w * (b.mid >= threshold ? av : wa);
  }
  const gain = policy - control;
  return {
    ready: true,
    mode,
    threshold,
    perOrder: { control, whatsapp, ai, policy },
    gainPer100: gain * 100,
    gainMonthly: gain * MONTHLY_ORDERS,
    overBestSingle100: (policy - Math.max(whatsapp, ai)) * 100,
    ...base,
  };
}

/** The decision the deployed (or estimated) policy makes for one order. 1 = WhatsApp, 2 = AI voice. */
export function armForCart(threshold: number | null, cart: number): 1 | 2 {
  return threshold !== null && cart >= threshold ? 2 : 1;
}
