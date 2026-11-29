import "server-only";

// Sarvam Voice Agents (Samvaad): one outbound AI call per ai_voice order.
// Docs: https://docs.sarvam.ai/voice-agents/api/instant-outbound/create
//   POST https://apps.sarvam.ai/api/outbounds/v1/orgs/{org}/workspaces/{ws}/outbounds   (X-API-Key)
//
// The agent itself (persona, guardrails, voice) lives in the Sarvam dashboard. What it says first,
// the script and the offer, comes from the Flagsmith variant JSON and is passed per call as
// initial_bot_message, so changing the flag changes the call without a redeploy.
//
// If the Sarvam setup is incomplete (no PrepaidPilot agent, no phone connection) the call is not
// placed and the caller gets the web-call fallback: test the same agent from the Sarvam dashboard.

const OUTBOUND_URL = process.env.SARVAM_OUTBOUND_URL || "https://apps.sarvam.ai/api/outbounds/v1/";
const TIMEOUT_MS = 10_000;
export const SARVAM_DASHBOARD_URL = "https://indus.sarvam.ai/samvaad";

const REQUIRED = [
  "SARVAM_API_KEY",
  "SARVAM_ORG_ID",
  "SARVAM_WORKSPACE_ID",
  "SARVAM_APP_ID",
  "SARVAM_APP_VERSION",
  "SARVAM_CONNECTION_ID",
  "SARVAM_AGENT_PHONE",
] as const;

export function missingSarvamConfig(): string[] {
  return REQUIRED.filter((k) => !process.env[k]);
}

// Flagsmith stores BCP-47 codes; Sarvam's override takes a language name.
const LANGUAGES: Record<string, string> = {
  "hi-IN": "Hindi",
  "en-IN": "English",
  "bn-IN": "Bengali",
  "gu-IN": "Gujarati",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "mr-IN": "Marathi",
  "od-IN": "Odia",
  "pa-IN": "Punjabi",
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
};

export class SarvamError extends Error {
  constructor(
    message: string,
    public status: number | null,
  ) {
    super(message);
  }
}

/**
 * variables: per-call values for the agent (Sarvam "agent variables", e.g. order_id, cart_value_inr).
 * The agent's instructions in the Sarvam dashboard reference them, so the call talks about this order.
 */
export type CallScript = { script: string; offerInr: number; language: string; variables?: Record<string, string> };

/** Place the call. Returns Sarvam's attempt id. Throws SarvamError; never includes the phone in errors. */
export async function placeCall(phone: string, s: CallScript, meta: { orderId: string }): Promise<string> {
  try {
    return await placeCallOnce(phone, s, meta);
  } catch (err) {
    // If the order variables trip Sarvam up in any way, place the plain call instead (it worked
    // before variables were added), so the demo still rings.
    if (s.variables) return placeCallOnce(phone, { ...s, variables: undefined }, meta);
    throw err;
  }
}

async function placeCallOnce(phone: string, s: CallScript, meta: { orderId: string }): Promise<string> {
  const e = process.env;
  const version = Number(e.SARVAM_APP_VERSION);
  if (!Number.isInteger(version)) throw new SarvamError("SARVAM_APP_VERSION must be a whole number", null);
  const language = LANGUAGES[s.language];
  const body = {
    app_config: {
      app_id: e.SARVAM_APP_ID,
      app_version: version,
      connection_config: { connection_id: e.SARVAM_CONNECTION_ID, agent_phone_number: e.SARVAM_AGENT_PHONE },
      ...(s.variables ? { agent_variables: s.variables } : {}),
      // With order variables, the agent's own greeting (which uses them) opens the call; otherwise
      // the Flagsmith script does.
      app_overrides: { ...(s.variables ? {} : { initial_bot_message: s.script }), ...(language ? { initial_language_name: language } : {}) },
    },
    user_config: { user_phone_number: phone },
  };
  let res: Response;
  try {
    res = await fetch(`${OUTBOUND_URL}orgs/${e.SARVAM_ORG_ID}/workspaces/${e.SARVAM_WORKSPACE_ID}/outbounds`, {
      method: "POST",
      headers: { "X-API-Key": e.SARVAM_API_KEY ?? "", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    throw new SarvamError(`Sarvam unreachable: ${(err as Error).name}`, null);
  }
  const text = await res.text();
  if (!res.ok) {
    // Sarvam's error text can quote the request, so only its error code or field names are kept.
    let hint = "";
    try {
      const j = JSON.parse(text) as {
        detail?: { loc?: unknown[]; msg?: unknown }[] | unknown;
        error?: { code?: unknown; message?: unknown } | unknown;
        message?: unknown;
      };
      if (Array.isArray(j.detail)) hint = j.detail.map((d) => `${(d?.loc ?? []).join(".")}: ${String(d?.msg ?? "")}`).join("; ");
      else if (j.error && typeof j.error === "object") {
        const er = j.error as { code?: unknown; message?: unknown };
        hint = [er.code, er.message].filter((x) => x != null).map(String).join(": ");
      } else hint = String(j.detail ?? j.error ?? j.message ?? "");
    } catch {
      hint = text.slice(0, 120);
    }
    // Never echo a phone number from Sarvam's text.
    hint = hint.replace(/\+?\d[\d\s-]{6,}\d/g, "•••");
    throw new SarvamError(`Sarvam returned ${res.status}${hint ? ` (${hint.slice(0, 200)})` : ""} for order ${meta.orderId}`, res.status);
  }
  let j: { attempt_id?: string };
  try {
    j = JSON.parse(text) as { attempt_id?: string };
  } catch {
    throw new SarvamError(`Sarvam returned ${res.status} without JSON for order ${meta.orderId}`, res.status);
  }
  if (!j.attempt_id) throw new SarvamError("Sarvam accepted the call but returned no attempt id", res.status);
  return j.attempt_id;
}

// ---------- call status ----------
// Sarvam has no "get outbound by attempt id" endpoint. The closest is the Analytics API's List
// attempts, filtered by attempt_id:
//   GET https://apps.sarvam.ai/api/analytics/v1/{org}/{ws}/{app}/attempts   (X-API-Key)
//   Docs: https://docs.sarvam.ai/voice-agents/api/analytics/attempts
// An attempt shows up there once Sarvam has logged it (in practice after the call ends), and list
// responses are cached for 60 seconds, so this gives the outcome, not live ringing.
// The response also carries the full user_contact; only the status fields below are read.

const ANALYTICS_URL = process.env.SARVAM_ANALYTICS_URL || "https://apps.sarvam.ai/api/analytics/v1/";

export type CallStatus = {
  /** "connected", "no_answer" or "failed" for a voice call. */
  connectivity: string;
  durationSec: number;
  /** USER_ENDS, AGENT_ENDS, VOICEMAIL, NO_END_REASON. */
  endedBy: string | null;
  failureReason: string | null;
  ended: boolean;
};

// ISO 8601 with an explicit offset, as the Analytics API asks for.
const isoUtc = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "+00:00");

/**
 * Outcome of an outbound attempt, or null while Sarvam has not logged it yet.
 * `placedAt` bounds the search window. Throws SarvamError.
 */
export async function getCallStatus(attemptId: string, placedAt: number): Promise<CallStatus | null> {
  const e = process.env;
  const q = new URLSearchParams({
    start_datetime: isoUtc(placedAt - 10 * 60_000),
    end_datetime: isoUtc(Date.now() + 60_000),
    limit: "5",
    filter_conditions: JSON.stringify([{ field: "attempt_id", operator: "equals", value: attemptId }]),
  });
  let res: Response;
  try {
    res = await fetch(`${ANALYTICS_URL}${e.SARVAM_ORG_ID}/${e.SARVAM_WORKSPACE_ID}/${e.SARVAM_APP_ID}/attempts?${q}`, {
      headers: { "X-API-Key": e.SARVAM_API_KEY ?? "" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    throw new SarvamError(`Sarvam unreachable: ${(err as Error).name}`, null);
  }
  if (!res.ok) throw new SarvamError(`Sarvam analytics returned ${res.status}`, res.status);
  let j: { items?: Record<string, unknown>[] };
  try {
    j = (await res.json()) as typeof j;
  } catch {
    throw new SarvamError("Sarvam analytics returned unreadable JSON", res.status);
  }
  const a = (j.items ?? []).find((i) => i.attempt_id === attemptId);
  if (!a) return null;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    connectivity: str(a.connectivity_status) ?? "unknown",
    durationSec: typeof a.duration_in_seconds === "number" ? a.duration_in_seconds : 0,
    endedBy: str(a.ended_by),
    failureReason: str(a.failure_reason),
    ended: Boolean(str(a.end_datetime)),
  };
}
