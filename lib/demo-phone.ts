import "server-only";
import type { DemoPhoneRun, DemoPhoneStartResponse, DemoPhoneState, DemoStep, DemoStepStatus } from "./demo-phone-types";
import { parseConfig, type ArmConfig } from "./flagsmith";
import { variantValue } from "./flagsmith-admin";
import { isE164 } from "./identity";
import { SarvamError, getCallStatus, missingSarvamConfig, placeCall } from "./sarvam";
import { TwilioError, getMessageStatus, missingTwilioConfig, sendWhatsApp, twilioErrorText, type TwilioMessageStatus } from "./twilio";

// The presenter's phone. When a run starts on /live, ONE real order goes to DEMO_PHONE: a Sarvam AI
// call and a Twilio WhatsApp message, in parallel. Demo only: nothing here is counted in the
// experiment results.
//
// State is in memory (one current run). The raw phone number is read from the environment when it
// is needed and is never returned, logged or written to disk; runs carry only the last 4 digits.

const MAX_PER_HOUR = Number(process.env.DEMO_PHONE_MAX_PER_HOUR) || 6;
const REFRESH_MS = 2_000;
// Sarvam caches its analytics list for 60 s, so asking more often gains nothing.
const SARVAM_POLL_MS = 10_000;
// Stop asking providers about a run after this long.
const WATCH_MS = 30 * 60_000;

const FALLBACK_WHATSAPP = "Pay online for your Cash on Delivery order now and get ₹30 off. Reply YES for the payment link.";

type Internal = {
  run: DemoPhoneRun;
  attemptId: string | null;
  placedAt: number;
  messageSid: string | null;
  lastRefresh: number;
  lastSarvamPoll: number;
};

type Store = {
  current: Internal | null;
  starts: number[];
  starting: Map<string, Promise<DemoPhoneStartResponse>>;
  refreshing: Promise<void> | null;
};

const g = globalThis as unknown as { __ppDemoPhone?: Store };
const store = (): Store => (g.__ppDemoPhone ??= { current: null, starts: [], starting: new Map(), refreshing: null });

// ---------- config ----------

/** DEMO_PHONE in E.164, spaces and dashes removed, or null. Never leaves this module unmasked. */
function demoPhone(): string | null {
  const p = (process.env.DEMO_PHONE ?? "").replace(/[\s()-]/g, "");
  return isE164(p) ? p : null;
}

const mask = (phone: string) => `•••• ${phone.slice(-4)}`;

function configured(): DemoPhoneState["configured"] {
  return { phone: demoPhone() !== null, call: missingSarvamConfig().length === 0, whatsapp: missingTwilioConfig().length === 0 };
}

function state(canCall: boolean): DemoPhoneState {
  const cur = store().current;
  return { configured: configured(), canCall, run: cur ? structuredClone(cur.run) : null };
}

// ---------- steps ----------

function step(status: DemoStepStatus, label: string, detail?: string): DemoStep {
  return { status, label, ...(detail ? { detail } : {}), history: [{ status, at: Date.now() }] };
}

/** Move a step to a new status. History grows only when the status actually changes. */
function setStep(s: DemoStep, status: DemoStepStatus, label: string, detail?: string) {
  if (s.status !== status) s.history.push({ status, at: Date.now() });
  s.status = status;
  s.label = label;
  if (detail) s.detail = detail;
  else delete s.detail;
}

const FINAL_CALL: ReadonlySet<DemoStepStatus> = new Set(["off", "completed", "no_answer", "failed"]);
const FINAL_WHATSAPP: ReadonlySet<DemoStepStatus> = new Set(["off", "read", "failed"]);

function applyMessageStatus(s: DemoStep, status: TwilioMessageStatus, errorCode: number | null) {
  switch (status) {
    case "accepted":
    case "scheduled":
    case "queued":
    case "sending":
      return setStep(s, "queued", "WhatsApp queued at Twilio");
    case "sent":
      return setStep(s, "sent", "WhatsApp sent");
    case "delivered":
    case "partially_delivered":
      return setStep(s, "delivered", "Delivered ✓✓");
    case "read":
      return setStep(s, "read", "Read");
    case "failed":
    case "undelivered":
    case "canceled":
      return setStep(s, "failed", `Failed: ${twilioErrorText(errorCode)}`, errorCode ? `Twilio error ${errorCode}` : `Twilio status ${status}`);
    default:
      // receiving / received are inbound states; leave the step as it is.
      return;
  }
}

const ENDED_BY: Record<string, string> = { USER_ENDS: "you hung up", AGENT_ENDS: "the agent hung up", VOICEMAIL: "went to voicemail" };

// ---------- scripts from Flagsmith ----------

async function armConfig(key: "ai_voice" | "whatsapp"): Promise<ArmConfig | null> {
  try {
    return parseConfig(await variantValue(key));
  } catch {
    return null;
  }
}

function whatsappText(c: ArmConfig | null): string {
  const text = c?.script?.trim() || (c?.offer_inr ? `Pay online for your Cash on Delivery order now and get ₹${c.offer_inr} off. Reply YES for the payment link.` : FALLBACK_WHATSAPP);
  return `${text}\n\n— PrepaidPilot live demo`;
}

/** Template variables from TWILIO_WHATSAPP_CONTENT_VARIABLES, with {offer_inr} and {message} filled in. */
function templateVariables(offer: number, message: string): Record<string, string> | undefined {
  const raw = process.env.TWILIO_WHATSAPP_CONTENT_VARIABLES;
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v)) out[k] = String(val).replaceAll("{offer_inr}", String(offer)).replaceAll("{message}", message);
    return out;
  } catch {
    return undefined;
  }
}

// ---------- start ----------

/** Start the real call and WhatsApp for this run. Idempotent per runId. Never throws for provider errors. */
export async function startDemoPhone(runId: string, canCall: boolean): Promise<DemoPhoneStartResponse> {
  const s = store();
  if (s.current?.run.runId === runId) return { ...state(canCall), started: true, reason: "Already started for this run." };
  const pending = s.starting.get(runId);
  if (pending) return pending;
  const p = start(runId, canCall).finally(() => s.starting.delete(runId));
  s.starting.set(runId, p);
  return p;
}

async function start(runId: string, canCall: boolean): Promise<DemoPhoneStartResponse> {
  const s = store();
  const no = (reason: string): DemoPhoneStartResponse => ({ ...state(canCall), started: false, reason });

  if (!process.env.DEMO_PHONE) return no("DEMO_PHONE is not set, so no real call or WhatsApp is sent.");
  const phone = demoPhone();
  if (!phone) return no("DEMO_PHONE must be a full number with country code, like +919876543210.");
  const cfg = configured();
  if (!cfg.call && !cfg.whatsapp) return no("Neither the AI call (Sarvam) nor WhatsApp (Twilio) is set up.");

  const hourAgo = Date.now() - 3_600_000;
  s.starts = s.starts.filter((t) => t > hourAgo);
  if (s.starts.length >= MAX_PER_HOUR) return no(`Limit reached: ${MAX_PER_HOUR} real demo runs an hour. Try again later.`);
  s.starts.push(Date.now());

  const [voice, wa] = await Promise.all([armConfig("ai_voice"), armConfig("whatsapp")]);
  // What the agent says first: its greeting (in the Sarvam dashboard) filled with this order. The
  // offer amount comes from the Flagsmith ai_voice variant.
  const o = demoOrder(runId, voice?.offer_inr ?? 30);
  const script = `नमस्ते! मैं ${o.store_name} से बोल रही हूँ। आपका ${o.item_name} का ऑर्डर, ₹${o.cart_value_inr}, ${o.payment_method} पर है। अभी UPI से पेमेंट करें तो ₹${o.offer_inr} की छूट मिलेगी। क्या मैं आपको पेमेंट लिंक भेज दूँ?`;
  const message = whatsappText(wa);

  const run: DemoPhoneRun = {
    runId,
    startedAt: Date.now(),
    phoneMasked: mask(phone),
    call: cfg.call
      ? step("placing", "Placing the AI call…")
      : step("off", "AI call not set up (Sarvam keys missing)", `Missing: ${missingSarvamConfig().join(", ")}`),
    whatsapp: cfg.whatsapp
      ? step("placing", "Sending the WhatsApp…")
      : step("off", "WhatsApp not set up (Twilio keys missing)", `Missing: ${missingTwilioConfig().join(", ")}`),
    message,
    script,
  };
  const cur: Internal = { run, attemptId: null, placedAt: Date.now(), messageSid: null, lastRefresh: Date.now(), lastSarvamPoll: Date.now() };
  s.current = cur;

  // Fire both in parallel and return straight away; the page polls GET for progress.
  if (cfg.call) void placeDemoCall(cur, phone, script, voice);
  if (cfg.whatsapp) void sendDemoWhatsApp(cur, phone, message, wa?.offer_inr ?? 30);

  return { ...state(canCall), started: true };
}

/**
 * The order the presenter's call is about: a fixed, plausible COD order (demo data, not a real
 * purchase). Sent to the Sarvam agent as variables so it talks about this order.
 */
function demoOrder(runId: string, offerInr: number): Record<string, string> {
  const tail = runId.replace(/\W/g, "").slice(-4).toUpperCase() || "0001";
  return {
    order_id: `PP-${tail}`,
    item_name: "Wireless earbuds",
    cart_value_inr: "1499",
    payment_method: "Cash on Delivery",
    offer_inr: String(offerInr),
    store_name: "PrepaidPilot Demo Store",
  };
}

async function placeDemoCall(cur: Internal, phone: string, script: string, voice: ArmConfig | null) {
  try {
    const attemptId = await placeCall(
      phone,
      {
        script,
        offerInr: voice?.offer_inr ?? 30,
        language: voice?.script?.trim() ? voice.language : "en-IN",
        variables: demoOrder(cur.run.runId, voice?.offer_inr ?? 30),
      },
      { orderId: `demo-${cur.run.runId}` },
    );
    cur.attemptId = attemptId;
    cur.placedAt = Date.now();
    cur.lastSarvamPoll = Date.now();
    setStep(cur.run.call, "queued", "Call placed — your phone should ring now", "Sarvam reports the outcome once the call is logged.");
  } catch (e) {
    const detail = e instanceof SarvamError ? e.message : e instanceof Error ? `${e.name}: ${e.message}` : "Unexpected error";
    setStep(cur.run.call, "failed", "Failed: Sarvam did not place the call", detail.slice(0, 160));
  }
}

async function sendDemoWhatsApp(cur: Internal, phone: string, message: string, offer: number) {
  try {
    cur.messageSid = await sendWhatsApp(phone, message, { contentVariables: templateVariables(offer, message) });
    setStep(cur.run.whatsapp, "queued", "WhatsApp queued at Twilio");
  } catch (e) {
    const code = e instanceof TwilioError ? e.errorCode : null;
    const detail = e instanceof TwilioError ? (code ? `Twilio error ${code}` : e.message) : "Unexpected error";
    setStep(cur.run.whatsapp, "failed", `Failed: ${twilioErrorText(code)}`, detail.slice(0, 160));
  }
}

// ---------- refresh ----------

/** Current state, refreshed from Twilio and Sarvam at most once every 2 seconds. */
export async function getDemoPhoneState(canCall: boolean): Promise<DemoPhoneState> {
  const s = store();
  const cur = s.current;
  if (cur && Date.now() - cur.lastRefresh >= REFRESH_MS) {
    s.refreshing ??= refresh(cur).finally(() => {
      s.refreshing = null;
    });
    await s.refreshing;
  }
  return state(canCall);
}

async function refresh(cur: Internal) {
  cur.lastRefresh = Date.now();
  const watching = Date.now() - cur.run.startedAt < WATCH_MS;
  const jobs: Promise<void>[] = [];

  if (watching && cur.messageSid && !FINAL_WHATSAPP.has(cur.run.whatsapp.status)) {
    const sid = cur.messageSid;
    jobs.push(
      getMessageStatus(sid)
        .then((m) => applyMessageStatus(cur.run.whatsapp, m.status, m.errorCode))
        .catch(() => {}), // keep the last known status; try again next refresh
    );
  }

  if (watching && cur.attemptId && !FINAL_CALL.has(cur.run.call.status) && Date.now() - cur.lastSarvamPoll >= SARVAM_POLL_MS) {
    cur.lastSarvamPoll = Date.now();
    const attemptId = cur.attemptId;
    jobs.push(
      getCallStatus(attemptId, cur.placedAt)
        .then((c) => {
          if (!c) return; // not logged yet: stays "Call placed"
          const call = cur.run.call;
          if (c.connectivity === "connected") {
            if (!c.ended) return setStep(call, "in_progress", "On the call");
            const how = c.endedBy ? ENDED_BY[c.endedBy] : undefined;
            return setStep(call, "completed", "Call ended", `${Math.round(c.durationSec)} s on the call${how ? `, ${how}` : ""}`);
          }
          if (c.connectivity === "no_answer") return setStep(call, "no_answer", "No answer");
          if (c.connectivity === "failed")
            return setStep(
              call,
              "failed",
              "Failed: the call did not connect",
              c.failureReason && c.failureReason !== "NO_FAILURE_REASON" ? c.failureReason.slice(0, 120) : undefined,
            );
        })
        .catch(() => {}),
    );
  }

  await Promise.all(jobs);
}
