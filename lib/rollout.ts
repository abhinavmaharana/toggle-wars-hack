import "server-only";
import { FLAG_EXPERIMENT, FlagsmithError, clearAssignments } from "./flagsmith";
import { completeExperiment, restartExperiment, runningExperiment, setPolicyThreshold, setTreatedShare } from "./flagsmith-admin";
import { computePolicy } from "./policy";
import { resetReadout } from "./results";
import { ensureRollout } from "./rollout-sync";
import { serverSimState } from "./server-state";
import { getRollout, resetStore, setRollout } from "./store";

// Rollout ladder, written to Flagsmith:
//   0 dark launch   cod_intervention control for everyone, no policy
//   1 allowlist     same flag state; the allowlist (team identities) is not modelled in Flagsmith here
//   2 canary 5%     5% of shoppers treated, split evenly between WhatsApp and AI call
//   3 experiment    a Flagsmith experiment runs, 34/33/33. The flag is locked while it runs
//   4 policy live   experiment completed, prepaid_policy_threshold set, 95% treated by the policy,
//                   5% permanent holdout on control
// Kill switch, from any stage: complete the experiment, everyone to control, policy unset.
//
// Lock rule: while the experiment runs, `advance` is refused (409). `deploy_policy` is the one way out,
// and only once the policy generator has enough orders; until then it is refused too (409).

export const STAGES = ["dark_launch", "allowlist", "canary_5", "experiment", "policy_live"] as const;
const HOLDOUT = 5;

export type RolloutView = {
  stage: number;
  stageName: (typeof STAGES)[number];
  locked: boolean;
  experimentFlag: string;
  experiment: { id: number; status: string } | null;
  policyThreshold: number | null;
  holdoutPercent: number | null;
};

export class RolloutError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function getRolloutView(): Promise<RolloutView> {
  await ensureRollout();
  const r = getRollout();
  let exp = null;
  try {
    exp = await runningExperiment();
  } catch (e) {
    if (!(e instanceof FlagsmithError)) throw e;
  }
  return {
    stage: r.stage,
    stageName: STAGES[r.stage],
    locked: exp !== null,
    experimentFlag: FLAG_EXPERIMENT,
    experiment: exp ? { id: exp.id, status: exp.status } : null,
    policyThreshold: r.threshold,
    holdoutPercent: r.stage === 4 ? HOLDOUT : null,
  };
}

function save(stage: number, threshold: number | null, experimentId?: number | null) {
  const prev = getRollout();
  setRollout({ stage, threshold, updatedAt: Date.now(), experimentId: experimentId === undefined ? (prev.experimentId ?? null) : experimentId });
  clearAssignments();
}

export async function advance(): Promise<RolloutView> {
  await ensureRollout();
  const { stage } = getRollout();
  if (await runningExperiment())
    throw new RolloutError("The experiment is running, so the flag is locked. Deploy the policy once it is ready, or use the kill switch.", 409);
  if (stage >= 4) throw new RolloutError("The policy is already live. Use the kill switch to start the ladder again.", 409);
  const next = stage + 1;
  let experimentId: number | undefined;
  if (next <= 1) await setTreatedShare(0);
  else if (next === 2) await setTreatedShare(5);
  else if (next === 3) {
    await setTreatedShare(0);
    experimentId = (await restartExperiment()).id;
    resetReadout();
  }
  save(next, null, experimentId);
  return getRolloutView();
}

/**
 * One click from "nothing running" to a live experiment: from dark launch, allowlist or canary, go
 * straight to the experiment stage and start a fresh Flagsmith experiment. Used by Start orders.
 */
export async function startExperiment(): Promise<RolloutView> {
  await ensureRollout();
  const running = await runningExperiment();
  if (running) {
    if (getRollout().stage !== 3) save(3, null, running.id);
    return getRolloutView();
  }
  if (getRollout().stage >= 4)
    throw new RolloutError("The policy is live. Use the kill switch first, then start a new experiment.", 409);
  await setTreatedShare(0);
  const created = await restartExperiment();
  resetReadout();
  save(3, null, created.id);
  return getRolloutView();
}

export async function deployPolicy(): Promise<RolloutView & { thresholdInr: number }> {
  await ensureRollout();
  const policy = computePolicy(serverSimState());
  if (!policy.ready || policy.threshold === null)
    throw new RolloutError("Not enough orders to generate a policy yet: it needs at least 150 orders in each of the WhatsApp and AI call arms.", 409);
  const exp = await runningExperiment();
  if (!exp && getRollout().stage !== 3)
    throw new RolloutError("Deploy policy ends a running experiment. Advance the ladder to the experiment stage first.", 409);
  // Threshold always recomputed here, never taken from the client.
  if (exp) await completeExperiment(exp.id);
  await setPolicyThreshold(policy.threshold);
  await setTreatedShare(100 - HOLDOUT);
  save(4, policy.threshold);
  return { ...(await getRolloutView()), thresholdInr: policy.threshold };
}

/** Always allowed. The local stage flips first, so new orders go to control even if Flagsmith is slow. */
export async function kill(): Promise<RolloutView & { errors: string[] }> {
  save(0, null);
  const errors: string[] = [];
  const step = async (f: () => Promise<unknown>) => {
    try {
      await f();
    } catch (e) {
      if (!(e instanceof FlagsmithError)) throw e;
      errors.push(e.message);
    }
  };
  // The threshold is independent of the experiment, so it is cleared in parallel; the split is
  // written after the experiment ends so Flagsmith's own completion can't overwrite it.
  await Promise.all([
    (async () => {
      await step(async () => {
        const exp = await runningExperiment();
        if (exp) await completeExperiment(exp.id);
      });
      await step(() => setTreatedShare(0));
    })(),
    step(() => setPolicyThreshold(null)),
  ]);
  clearAssignments();
  return { ...(await getRolloutView()), errors };
}

/**
 * Start over: end any running experiment and put the flags back to control in Flagsmith (the kill
 * switch), then clear this server's console data. Flagsmith keeps the finished experiment and its
 * events; the next Start orders begins a new experiment from zero.
 */
export async function resetAll(): Promise<RolloutView & { errors: string[] }> {
  // Clear the console first so a poll during the slow Flagsmith calls already shows zero.
  const clear = () => {
    resetStore();
    setRollout({ stage: 0, threshold: null, updatedAt: Date.now(), experimentId: null });
    resetReadout();
  };
  clear();
  const { errors } = await kill();
  clear();
  return { ...(await getRolloutView()), errors };
}

export function isKilled(): boolean {
  return getRollout().stage === 0;
}
