import "server-only";

// Twilio WhatsApp, over the REST API with Basic auth (no SDK).
//   POST https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json   (send)
//   GET  https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages/{Sid}.json (status)
//
// Without TWILIO_WHATSAPP_CONTENT_SID the message goes as free-form Body: that works from the Twilio
// sandbox once the recipient has joined it, or inside WhatsApp's 24-hour customer-service window.
// Outside that window WhatsApp needs an approved template (ContentSid + ContentVariables).
//
// Errors never contain the recipient's number or the auth token: Twilio's own error text can quote
// the To address, so only its numeric error code is kept.

const API = "https://api.twilio.com/2010-04-01/Accounts/";
const TIMEOUT_MS = 10_000;

const REQUIRED = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_WHATSAPP_FROM"] as const;

export function missingTwilioConfig(): string[] {
  return REQUIRED.filter((k) => !process.env[k]);
}

export class TwilioError extends Error {
  constructor(
    message: string,
    public status: number | null,
    public errorCode: number | null,
  ) {
    super(message);
  }
}

/** Twilio Message status values (Messages resource). `read` is WhatsApp only. */
export type TwilioMessageStatus =
  | "accepted"
  | "scheduled"
  | "canceled"
  | "queued"
  | "sending"
  | "sent"
  | "failed"
  | "delivered"
  | "undelivered"
  | "partially_delivered"
  | "receiving"
  | "received"
  | "read";

const whatsapp = (n: string) => (n.startsWith("whatsapp:") ? n : `whatsapp:${n}`);

function auth(): { sid: string; header: string } {
  const sid = process.env.TWILIO_ACCOUNT_SID ?? "";
  const token = process.env.TWILIO_AUTH_TOKEN ?? "";
  return { sid, header: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` };
}

/** Plain-English reason for the Twilio error codes a WhatsApp demo is likely to hit. */
export function twilioErrorText(code: number | null): string {
  switch (code) {
    case 20003:
      return "Twilio rejected the account SID or auth token";
    case 20404:
      return "Twilio could not find that message";
    case 21211:
    case 63024:
      return "the phone number is not a valid WhatsApp recipient";
    case 21606:
    case 63007:
      return "the From number is not a WhatsApp sender on this Twilio account";
    case 63015:
      return "your phone has not joined the Twilio WhatsApp sandbox (send the join code, rejoin every 3 days)";
    case 63016:
      return "outside WhatsApp's 24-hour window; message the sender first or use an approved template";
    case 63027:
    case 63028:
    case 63040:
    case 63041:
    case 63042:
      return "the WhatsApp template is missing, not approved, or its variables do not match";
    case 63017:
    case 63018:
    case 63038:
      return "WhatsApp rate limit reached";
    case 63032:
    case 63049:
      return "WhatsApp chose not to deliver this message";
    case 63033:
    case 63050:
      return "the recipient has opted out of these messages";
    case 30008:
    case 63003:
      return "WhatsApp could not deliver to this phone";
    default:
      return code ? "Twilio could not deliver the message" : "Twilio did not accept the message";
  }
}

async function call(method: "GET" | "POST", path: string, form?: URLSearchParams): Promise<Record<string, unknown>> {
  const { sid, header } = auth();
  let res: Response;
  try {
    res = await fetch(`${API}${encodeURIComponent(sid)}/${path}`, {
      method,
      headers: { Authorization: header, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: form?.toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    throw new TwilioError(`Twilio unreachable: ${(err as Error).name}`, null, null);
  }
  let j: Record<string, unknown> = {};
  try {
    j = (await res.json()) as Record<string, unknown>;
  } catch {}
  if (!res.ok) {
    const code = typeof j.code === "number" ? j.code : null;
    throw new TwilioError(`Twilio returned ${res.status}${code ? ` (error ${code})` : ""}`, res.status, code);
  }
  return j;
}

/**
 * Send one WhatsApp message. `to` is an E.164 number. Returns the Message SID.
 * With TWILIO_WHATSAPP_CONTENT_SID set, sends that approved template (ContentSid + ContentVariables)
 * instead of Body. Throws TwilioError.
 */
export async function sendWhatsApp(to: string, body: string, opts: { contentVariables?: Record<string, string> } = {}): Promise<string> {
  const form = new URLSearchParams({ To: whatsapp(to), From: whatsapp(process.env.TWILIO_WHATSAPP_FROM ?? "") });
  const contentSid = process.env.TWILIO_WHATSAPP_CONTENT_SID;
  if (contentSid) {
    form.set("ContentSid", contentSid);
    if (opts.contentVariables && Object.keys(opts.contentVariables).length) form.set("ContentVariables", JSON.stringify(opts.contentVariables));
  } else {
    form.set("Body", body.slice(0, 1600));
  }
  const j = await call("POST", "Messages.json", form);
  if (typeof j.sid !== "string") throw new TwilioError("Twilio accepted the message but returned no SID", 201, null);
  return j.sid;
}

/** Current status of a sent message. Throws TwilioError. */
export async function getMessageStatus(sid: string): Promise<{ status: TwilioMessageStatus; errorCode: number | null }> {
  if (!/^(SM|MM)[0-9a-fA-F]{32}$/.test(sid)) throw new TwilioError("Not a Twilio message SID", null, null);
  const j = await call("GET", `Messages/${sid}.json`);
  return { status: j.status as TwilioMessageStatus, errorCode: typeof j.error_code === "number" ? j.error_code : null };
}
