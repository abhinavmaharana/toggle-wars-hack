import "server-only";
import { ARM_KEYS, type Arm } from "./store";

// The one place that talks to Flagsmith. The rest of the app does not know which route is used.
//
// Assignment: Edge API identities endpoint (identifier + traits) returns each flag with `variant` and
// `metadata.experiment { id, in_experiment }`.
// Events: POST https://events.api.flagsmith.com/v1/events, the same endpoint, headers and payload as
// @flagsmith/flagsmith 12.6.0's EventProcessor (read from its source). We call it directly because
// the SDK client is built around one identity at a time and the simulator sends thousands.

export const FLAG_EXPERIMENT = "cod_intervention";
export const FLAG_POLICY = "prepaid_policy_threshold";

const EDGE_URL = process.env.FLAGSMITH_EDGE_URL || "https://edge.api.flagsmith.com/api/v1/";
const EVENTS_URL = process.env.FLAGSMITH_EVENTS_URL || "https://events.api.flagsmith.com/v1/events";
const TIMEOUT_MS = 3000;
const MAX_BATCH = 1000;
const SDK_TAG = "prepaidpilot-rest/1";

export class FlagsmithError extends Error {}

function serverKey(): string {
  const k = process.env.FLAGSMITH_SERVER_KEY || process.env.FLAGSMITH_ENVIRONMENT_KEY;
  if (!k) throw new FlagsmithError("Flagsmith key is not configured");
  return k;
}

function environmentKey(): string {
  const k = process.env.FLAGSMITH_ENVIRONMENT_KEY;
  if (!k) throw new FlagsmithError("FLAGSMITH_ENVIRONMENT_KEY is not configured");
  return k;
}

export type ArmConfig = { arm: Arm; channel: string; offer_inr: number; language: string; script: string };

export type Assignment = {
  arm: Arm;
  enabled: boolean;
  inExperiment: boolean;
  experimentId: number | null;
  /** Variant config JSON stored in Flagsmith (offer, language, script). Null if unparsable. */
  config: ArmConfig | null;
  /** Value of prepaid_policy_threshold when that flag is enabled and numeric, else null. */
  policyThreshold: number | null;
};

type EdgeFlag = {
  enabled: boolean;
  feature_state_value: unknown;
  variant?: string;
  feature: { name: string };
  metadata?: { experiment?: { id: number; name: string; in_experiment: boolean } };
};

const isArm = (v: unknown): v is Arm => typeof v === "string" && (ARM_KEYS as readonly string[]).includes(v);

export function parseConfig(v: unknown): ArmConfig | null {
  if (typeof v !== "string") return null;
  try {
    const c = JSON.parse(v) as ArmConfig;
    return isArm(c.arm) ? c : null;
  } catch {
    return null;
  }
}

// Assignment cache. Flagsmith buckets deterministically on the identifier, so an identity's arm does
// not change while the flag config is unchanged. Caching keeps a simulated demo (thousands of orders
// from a pool of repeat shoppers) inside the free plan's API quota. Cleared whenever this server
// changes the flags (rollout, kill switch), and expired after a few minutes in case they change elsewhere.
const CACHE_MS = 5 * 60 * 1000;
const cache = globalThis as unknown as { __ppAssign?: Map<string, { a: Assignment; at: number }> };
const assignments = () => (cache.__ppAssign ??= new Map());

export function clearAssignments() {
  assignments().clear();
}

/** Evaluate the flags for one identity (cached). Throws FlagsmithError on any network or API failure. */
export async function assign(identity: string, traits: Record<string, number | string>): Promise<Assignment> {
  const hit = assignments().get(identity);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.a;
  const a = await assignFresh(identity, traits);
  assignments().set(identity, { a, at: Date.now() });
  return a;
}

async function assignFresh(identity: string, traits: Record<string, number | string>): Promise<Assignment> {
  let res: Response;
  try {
    res = await fetch(`${EDGE_URL}identities/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Environment-Key": serverKey() },
      body: JSON.stringify({
        identifier: identity,
        traits: Object.entries(traits).map(([trait_key, trait_value]) => ({ trait_key, trait_value })),
        transient: true,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new FlagsmithError(`Flagsmith unreachable: ${(e as Error).name}`);
  }
  if (!res.ok) throw new FlagsmithError(`Flagsmith identities returned ${res.status}`);
  const body = (await res.json()) as { flags?: EdgeFlag[] };
  const flags = body.flags ?? [];
  const exp = flags.find((f) => f.feature.name === FLAG_EXPERIMENT);
  if (!exp) throw new FlagsmithError(`Flag ${FLAG_EXPERIMENT} not found`);

  const config = parseConfig(exp.feature_state_value);
  const variant = exp.variant;
  const arm: Arm = isArm(variant) ? variant : (config?.arm ?? "control");

  const pol = flags.find((f) => f.feature.name === FLAG_POLICY);
  const raw = pol?.enabled ? Number(pol.feature_state_value) : NaN;
  const policyThreshold = pol?.enabled && pol.feature_state_value !== "" && Number.isFinite(raw) ? raw : null;

  return {
    arm: exp.enabled ? arm : "control",
    enabled: exp.enabled,
    inExperiment: Boolean(exp.enabled && exp.metadata?.experiment?.in_experiment),
    experimentId: exp.metadata?.experiment?.id ?? null,
    config,
    policyThreshold,
  };
}

export type FlagsmithEvent = {
  event: string;
  feature_name: string | null;
  identifier: string;
  value: string | null;
  traits: Record<string, number | string>;
  metadata: Record<string, unknown>;
  timestamp: number;
};

export function exposureEvent(
  identity: string,
  arm: Arm,
  experimentId: number,
  traits: Record<string, number | string>,
  at: number,
  meta: Record<string, unknown>,
): FlagsmithEvent {
  return {
    event: "$flag_exposure",
    feature_name: FLAG_EXPERIMENT,
    identifier: identity,
    value: arm,
    traits,
    metadata: { ...meta, experiment_id: experimentId, sdk_version: SDK_TAG },
    timestamp: at,
  };
}

export function metricEvent(
  name: string,
  identity: string,
  value: number | null,
  traits: Record<string, number | string>,
  at: number,
  meta: Record<string, unknown>,
): FlagsmithEvent {
  return {
    event: name,
    feature_name: null,
    identifier: identity,
    value: value === null ? null : String(value),
    traits,
    metadata: { ...meta, sdk_version: SDK_TAG },
    timestamp: at,
  };
}

const RETRY = new Set([408, 429, 502, 503, 504]);

/** Deliver events, up to 1,000 per request, retrying transient failures like the SDK. Throws on failure. */
export async function sendEvents(events: FlagsmithEvent[]): Promise<{ accepted: number }> {
  let accepted = 0;
  for (let i = 0; i < events.length; i += MAX_BATCH) {
    const batch = events.slice(i, i + MAX_BATCH);
    let lastStatus = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      let res: Response;
      try {
        res = await fetch(EVENTS_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json; charset=utf-8", "X-Environment-Key": environmentKey() },
          body: JSON.stringify({ events: batch }),
          signal: AbortSignal.timeout(TIMEOUT_MS * 2),
          cache: "no-store",
        });
      } catch (e) {
        lastStatus = -1;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
          continue;
        }
        throw new FlagsmithError(`Flagsmith events unreachable: ${(e as Error).name}`);
      }
      lastStatus = res.status;
      if (res.ok) {
        const j = (await res.json().catch(() => ({}))) as { accepted?: number; rejected?: unknown[] };
        if (j.rejected && j.rejected.length) throw new FlagsmithError(`Flagsmith rejected ${j.rejected.length} event(s)`);
        accepted += j.accepted ?? batch.length;
        break;
      }
      if (res.status === 401 || res.status === 403) throw new FlagsmithError("Flagsmith events: unauthorised key");
      if (!RETRY.has(res.status) || attempt === 2) throw new FlagsmithError(`Flagsmith events returned ${res.status}`);
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
    if (lastStatus <= 0) throw new FlagsmithError("Flagsmith events failed");
  }
  return { accepted };
}
