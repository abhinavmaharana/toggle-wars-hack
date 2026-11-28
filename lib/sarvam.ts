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

export type CallScript = { script: string; offerInr: number; language: string };

/** Place the call. Returns Sarvam's attempt id. Throws SarvamError; never includes the phone in errors. */
export async function placeCall(phone: string, s: CallScript, meta: { orderId: string }): Promise<string> {
  const e = process.env;
  const version = Number(e.SARVAM_APP_VERSION);
  if (!Number.isInteger(version)) throw new SarvamError("SARVAM_APP_VERSION must be a whole number", null);
  const language = LANGUAGES[s.language];
  const body = {
    app_config: {
      app_id: e.SARVAM_APP_ID,
      app_version: version,
      connection_config: { connection_id: e.SARVAM_CONNECTION_ID, agent_phone_number: e.SARVAM_AGENT_PHONE },
      app_overrides: { initial_bot_message: s.script, ...(language ? { initial_language_name: language } : {}) },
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
      const j = JSON.parse(text) as { detail?: { loc?: unknown[]; msg?: string }[] | string; error?: { code?: string } };
      if (Array.isArray(j.detail)) hint = j.detail.map((d) => `${(d.loc ?? []).join(".")}: ${d.msg ?? ""}`).join("; ");
      else if (j.error?.code) hint = j.error.code;
    } catch {}
    throw new SarvamError(`Sarvam returned ${res.status}${hint ? ` (${hint.slice(0, 200)})` : ""} for order ${meta.orderId}`, res.status);
  }
  const j = JSON.parse(text) as { attempt_id?: string };
  if (!j.attempt_id) throw new SarvamError("Sarvam accepted the call but returned no attempt id", res.status);
  return j.attempt_id;
}
