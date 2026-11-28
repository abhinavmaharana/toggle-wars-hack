import "server-only";
import { FLAG_EXPERIMENT, FLAG_POLICY, FlagsmithError } from "./flagsmith";

// Flagsmith Admin (management) API, authenticated with an organisation API key (FLAGSMITH_ADMIN_TOKEN).
//
// Experiments: the endpoints below are the ones the Flagsmith dashboard itself calls (read from its
// bundle, 28 Nov 2026). Flagsmith Experimentation is beta and these are NOT in the public docs, so
// every caller must cope with them failing: results fall back to local counts.
//   GET  environments/{key}/experiments/                 list
//   POST environments/{key}/experiments/                 create (draft)
//   POST environments/{key}/experiments/{id}/start/      start
//   POST environments/{key}/experiments/{id}/complete/   end, body { rollout_decision, rollout_variant? }
//   GET  environments/{key}/experiments/{id}/results/    Bayesian results snapshot
//   POST environments/{key}/experiments/{id}/results/refresh/  ask for a recompute (rate limited)
// Flag values: this environment uses v2 feature versioning, so changes are published as a new
// version: POST environments/{numeric id}/features/{feature id}/versions/ (documented).

const ADMIN_URL = process.env.FLAGSMITH_ADMIN_URL || "https://api.flagsmith.com/api/v1/";
// The admin API can take several seconds per call (seen ~5 s for a list), so allow plenty.
const TIMEOUT_MS = 25_000;

function token(): string {
  const t = process.env.FLAGSMITH_ADMIN_TOKEN;
  if (!t) throw new FlagsmithError("FLAGSMITH_ADMIN_TOKEN is not configured");
  return t;
}

function envKey(): string {
  const k = process.env.FLAGSMITH_ENVIRONMENT_KEY;
  if (!k) throw new FlagsmithError("FLAGSMITH_ENVIRONMENT_KEY is not configured");
  return k;
}

type Resp<T> = { status: number; body: T; retryAfter: number | null };

async function call<T>(method: string, path: string, body?: unknown): Promise<Resp<T>> {
  let res: Response;
  try {
    res = await fetch(ADMIN_URL + path, {
      method,
      headers: { Authorization: `Api-Key ${token()}`, "Content-Type": "application/json", Accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new FlagsmithError(`Flagsmith admin API unreachable: ${(e as Error).name}`);
  }
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  const ra = Number(res.headers.get("Retry-After"));
  return { status: res.status, body: parsed as T, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : null };
}

async function ok<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await call<T>(method, path, body);
  if (r.status >= 300) {
    const detail = (r.body as { detail?: string } | null)?.detail;
    throw new FlagsmithError(`Flagsmith ${method} ${path.split("/").slice(2).join("/") || path} returned ${r.status}${detail ? `: ${detail}` : ""}`);
  }
  return r.body;
}

// ---------- ids (looked up once) ----------

type Ids = { envId: number; projectId: number; features: Record<string, { id: number; options: Record<string, number> }> };
const g = globalThis as unknown as { __ppIds?: Ids };

async function ids(): Promise<Ids> {
  if (g.__ppIds) return g.__ppIds;
  const env = await ok<{ id: number; project: number }>("GET", `environments/${envKey()}/`);
  const list = await ok<{ results: { id: number; name: string; multivariate_options?: { id: number; key: string | null }[] }[] }>(
    "GET",
    `projects/${env.project}/features/?page_size=100`,
  );
  const features: Ids["features"] = {};
  for (const f of list.results) {
    if (f.name !== FLAG_EXPERIMENT && f.name !== FLAG_POLICY) continue;
    const options: Record<string, number> = {};
    for (const o of f.multivariate_options ?? []) if (o.key) options[o.key] = o.id;
    features[f.name] = { id: f.id, options };
  }
  if (!features[FLAG_EXPERIMENT] || !features[FLAG_POLICY]) throw new FlagsmithError("Flags not found in the Flagsmith project");
  g.__ppIds = { envId: env.id, projectId: env.project, features };
  return g.__ppIds;
}

// ---------- experiments ----------

export type ExperimentStatus = "created" | "running" | "paused" | "completed" | string;

export type Experiment = {
  id: number;
  name: string;
  hypothesis: string;
  status: ExperimentStatus;
  feature: { id: number; name: string };
  metrics: { metric: number; metric_name: string; expected_direction: string }[];
  experiment_rollout?: unknown;
  started_at: string | null;
  ended_at: string | null;
};

/** Experiments on cod_intervention, newest first. */
export async function listExperiments(): Promise<Experiment[]> {
  const r = await ok<{ results: Experiment[] }>("GET", `environments/${envKey()}/experiments/`);
  return r.results.filter((e) => e.feature?.name === FLAG_EXPERIMENT).sort((a, b) => b.id - a.id);
}

export async function runningExperiment(): Promise<Experiment | null> {
  return (await listExperiments()).find((e) => e.status === "running") ?? null;
}

export async function completeExperiment(id: number) {
  // "control": the flag serves control to everyone afterwards; we then publish our own split.
  await ok("POST", `environments/${envKey()}/experiments/${id}/complete/`, { rollout_decision: "control" });
}

/** Start a fresh experiment with the same name, hypothesis, metric and split as the latest one. */
export async function restartExperiment(): Promise<Experiment> {
  const list = await listExperiments();
  // An earlier attempt may have created the experiment and then timed out before starting it:
  // start that one rather than leaving a stray draft behind.
  const draft = list.find((e) => e.status === "created");
  if (draft) {
    await ok("POST", `environments/${envKey()}/experiments/${draft.id}/start/`);
    return { ...draft, status: "running" };
  }
  const last = list[0];
  if (!last) throw new FlagsmithError("No earlier experiment to copy. Create one in the Flagsmith dashboard first.");
  const full = await ok<Experiment & { feature: { initial_value: string; multivariate_options: { id: number; key: string | null }[] } }>(
    "GET",
    `environments/${envKey()}/experiments/${last.id}/`,
  );
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  // A completed experiment no longer reports its rollout, so the 34/33/33 split is built here.
  const created = await ok<Experiment>("POST", `environments/${envKey()}/experiments/`, {
    name: `${full.name.replace(/ · run .*$/, "")} · run ${stamp}`,
    hypothesis: full.hypothesis,
    feature: full.feature.id,
    metrics: full.metrics.map((m) => ({ metric: m.metric, expected_direction: m.expected_direction })),
    experiment_rollout: {
      enabled: false,
      rollout_percentage: 100,
      feature_state_value: { type: "string", value: full.feature.initial_value },
      multivariate_feature_state_values: full.feature.multivariate_options.map((o) => ({ multivariate_feature_option: o.id, percentage_allocation: 33 })),
    },
  });
  await ok("POST", `environments/${envKey()}/experiments/${created.id}/start/`);
  return { ...created, status: "running" };
}

// ---------- results ----------

export type ArmResult = { n: number; sum: number; sum_squares: number };
export type ResultsSnapshot = {
  experimentId: number;
  status: ExperimentStatus;
  asOf: string | null;
  isFinal: boolean;
  metric: string;
  arms: Record<string, ArmResult>;
  /** Flagsmith's Bayesian inference per treated arm, passed through as-is (null until enough data). */
  inference: Record<string, unknown>;
  srmPValue: number | null;
};

type RawResults = {
  results: {
    as_of: string | null;
    is_final: boolean;
    payload: {
      metrics: { variants: Record<string, ArmResult>; inference: Record<string, unknown>; metric_id: number }[];
      srm_p_value: number | null;
    } | null;
  } | null;
};

export async function experimentResults(exp: Experiment): Promise<ResultsSnapshot> {
  const r = await ok<RawResults>("GET", `environments/${envKey()}/experiments/${exp.id}/results/`);
  const m = r.results?.payload?.metrics?.[0];
  return {
    experimentId: exp.id,
    status: exp.status,
    asOf: r.results?.as_of ?? null,
    isFinal: Boolean(r.results?.is_final),
    metric: exp.metrics[0]?.metric_name ?? "net_saved_inr",
    arms: m?.variants ?? {},
    inference: m?.inference ?? {},
    srmPValue: r.results?.payload?.srm_p_value ?? null,
  };
}

/** Ask Flagsmith to recompute. Rate limited by Flagsmith; returns seconds to wait when refused. */
export async function requestRefresh(id: number): Promise<number | null> {
  const r = await call("POST", `environments/${envKey()}/experiments/${id}/results/refresh/`);
  if (r.status < 300) return null;
  return r.retryAfter ?? 120;
}

// ---------- variant config ----------

const vc = globalThis as unknown as { __ppVariants?: { at: number; byKey: Record<string, string> } };
const VARIANTS_MS = 60_000;

/**
 * The JSON value stored in Flagsmith for one cod_intervention variant (offer, language, script).
 * Read from the flag itself, so an order switched to the AI call by the policy still gets the
 * AI-call script even though its experiment variant was WhatsApp.
 */
export async function variantValue(key: string): Promise<string | null> {
  const c = vc.__ppVariants;
  if (c && Date.now() - c.at < VARIANTS_MS) return c.byKey[key] ?? null;
  const { projectId, features } = await ids();
  const list = await ok<{ results: { key: string | null; string_value: string | null }[] } | { key: string | null; string_value: string | null }[]>(
    "GET",
    `projects/${projectId}/features/${features[FLAG_EXPERIMENT].id}/mv-options/`,
  );
  const rows = Array.isArray(list) ? list : list.results;
  const byKey: Record<string, string> = {};
  for (const r of rows) if (r.key && r.string_value) byKey[r.key] = r.string_value;
  vc.__ppVariants = { at: Date.now(), byKey };
  return byKey[key] ?? null;
}

// ---------- flag values ----------

type FlagChange = { enabled: boolean; value: string; split?: { whatsapp: number; ai_voice: number } };

/** Publish a new version of a flag's environment default (v2 feature versioning). */
async function publish(flag: string, change: FlagChange) {
  const { envId, features } = await ids();
  const f = features[flag];
  const state: Record<string, unknown> = {
    feature_segment: null,
    enabled: change.enabled,
    feature_state_value: { type: "unicode", string_value: change.value },
  };
  if (change.split) {
    state.multivariate_feature_state_values = [
      { multivariate_feature_option: f.options.whatsapp, percentage_allocation: change.split.whatsapp },
      { multivariate_feature_option: f.options.ai_voice, percentage_allocation: change.split.ai_voice },
    ];
  }
  await ok("POST", `environments/${envId}/features/${f.id}/versions/`, { publish_immediately: true, feature_states_to_update: [state] });
}

const CONTROL_VALUE = JSON.stringify({ arm: "control", channel: "none", offer_inr: 0, language: "hi-IN", script: "" });

/** Treated share of cod_intervention, split evenly. 0 sends everyone to control. */
export async function setTreatedShare(percent: number) {
  const half = Math.round(percent * 50) / 100;
  await publish(FLAG_EXPERIMENT, { enabled: true, value: CONTROL_VALUE, split: { whatsapp: half, ai_voice: Math.round((percent - half) * 100) / 100 } });
}

export async function setPolicyThreshold(threshold: number | null) {
  await publish(FLAG_POLICY, threshold === null ? { enabled: false, value: "" } : { enabled: true, value: String(threshold) });
}
