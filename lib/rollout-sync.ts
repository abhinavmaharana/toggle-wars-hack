import "server-only";
import { FlagsmithError, assign } from "./flagsmith";
import { runningExperiment } from "./flagsmith-admin";
import { hasRollout, setRollout } from "./store";

// A fresh server (a new deploy, or a host whose disk was wiped) has no saved rollout stage. Rather
// than assume one, read it back from Flagsmith once: a running experiment means stage 3, a set
// policy threshold means stage 4, anything else is treated as stage 0 (control for everyone), the
// safe choice. If Flagsmith cannot be read, nothing is saved and the next request tries again.

const g = globalThis as unknown as { __ppRolloutSync?: Promise<void> };

export function ensureRollout(): Promise<void> {
  if (hasRollout()) return Promise.resolve();
  return (g.__ppRolloutSync ??= sync().finally(() => {
    g.__ppRolloutSync = undefined;
  }));
}

async function sync() {
  try {
    const exp = await runningExperiment();
    if (exp) {
      setRollout({ stage: 3, threshold: null, updatedAt: Date.now(), experimentId: exp.id });
      return;
    }
    // One transient evaluation to read prepaid_policy_threshold (Edge API, not stored by Flagsmith).
    const probe = await assign("rollout-sync-probe", {});
    if (probe.policyThreshold !== null) setRollout({ stage: 4, threshold: probe.policyThreshold, updatedAt: Date.now(), experimentId: null });
    else setRollout({ stage: 0, threshold: null, updatedAt: Date.now(), experimentId: null });
  } catch (e) {
    if (!(e instanceof FlagsmithError)) throw e;
  }
}
