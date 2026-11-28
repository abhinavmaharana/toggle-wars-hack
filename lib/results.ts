import "server-only";
import { FlagsmithError } from "./flagsmith";
import { experimentResults, listExperiments, requestRefresh, type ResultsSnapshot } from "./flagsmith-admin";
import { buildSimState } from "./server-state";
import { ARM_KEYS } from "./store";

// Experiment readout. Prefers Flagsmith's own results (exposures and the net_saved_inr sum per arm);
// falls back to the locally recorded counts. Flagsmith only reports the primary metric, so conversions
// and cancellations always come from the local record.
//
// Flagsmith recomputes results on request, rate limited (about once every 2 minutes), so this module
// caches the snapshot and asks for a recompute no more often than Flagsmith allows.

const READ_EVERY_MS = 20_000;

type Cache = { at: number; snap: ResultsSnapshot | null; error: string | null; nextRefreshAt: number };
const g = globalThis as unknown as { __ppResults?: Cache };

export async function flagsmithReadout(): Promise<{ snap: ResultsSnapshot | null; error: string | null }> {
  const c = (g.__ppResults ??= { at: 0, snap: null, error: null, nextRefreshAt: 0 });
  if (Date.now() - c.at < READ_EVERY_MS) return c;
  c.at = Date.now();
  try {
    const exps = await listExperiments();
    const exp = exps.find((e) => e.status === "running") ?? exps[0];
    if (!exp) {
      c.snap = null;
      c.error = "No experiment on cod_intervention yet";
      return c;
    }
    c.snap = await experimentResults(exp);
    // Keep asking while it runs, and after it completes until Flagsmith marks the results final
    // (a policy deployed within the first couple of minutes would otherwise leave an empty snapshot).
    if ((exp.status === "running" || !c.snap.isFinal) && Date.now() >= c.nextRefreshAt) {
      const wait = await requestRefresh(exp.id).catch(() => 120);
      c.nextRefreshAt = Date.now() + (wait ?? 120) * 1000;
    }
    c.error = null;
  } catch (e) {
    if (!(e instanceof FlagsmithError)) throw e;
    c.error = e.message;
  }
  return c;
}

/** Forget the cached snapshot (a new experiment started). */
export function resetReadout() {
  g.__ppResults = undefined;
}

export type ArmRow = { key: (typeof ARM_KEYS)[number]; orders: number; converted: number; cancelled: number; netSavedInr: number };

export type Results = {
  source: "flagsmith" | "local";
  simulated: true;
  arms: ArmRow[];
  /** Locally recorded counts, always present, for the fields Flagsmith does not report. */
  local: ArmRow[];
  flagsmith: {
    experimentId: number;
    status: string;
    asOf: string | null;
    metric: string;
    inference: Record<string, unknown>;
    srmPValue: number | null;
  } | null;
  flagsmithError: string | null;
  updatedAt: string;
};

export async function getResults(): Promise<Results> {
  const sim = buildSimState();
  const local: ArmRow[] = ARM_KEYS.map((key, i) => ({
    key,
    orders: sim.arms[i].n,
    converted: sim.arms[i].c,
    cancelled: sim.arms[i].x,
    netSavedInr: Math.round(sim.arms[i].sy * 100) / 100,
  }));
  const { snap, error } = await flagsmithReadout();
  const fsTotal = snap ? ARM_KEYS.reduce((t, k) => t + (snap.arms[k]?.n ?? 0), 0) : 0;
  const useFs = snap !== null && fsTotal > 0;
  const arms: ArmRow[] = useFs
    ? local.map((l) => ({ ...l, orders: snap.arms[l.key]?.n ?? 0, netSavedInr: Math.round((snap.arms[l.key]?.sum ?? 0) * 100) / 100 }))
    : local;
  return {
    source: useFs ? "flagsmith" : "local",
    simulated: true,
    arms,
    local,
    flagsmith: snap
      ? { experimentId: snap.experimentId, status: snap.status, asOf: snap.asOf, metric: snap.metric, inference: snap.inference, srmPValue: snap.srmPValue }
      : null,
    flagsmithError: error,
    updatedAt: new Date().toISOString(),
  };
}
