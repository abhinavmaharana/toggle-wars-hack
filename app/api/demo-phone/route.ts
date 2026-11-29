import { connection } from "next/server";
import { isUnlocked } from "@/lib/auth";
import { getDemoPhoneState, startDemoPhone } from "@/lib/demo-phone";
import type { DemoPhoneStartResponse, DemoPhoneState } from "@/lib/demo-phone-types";

// The presenter's phone: one real Sarvam AI call and one real Twilio WhatsApp to DEMO_PHONE when a
// run starts on /live. Demo only, never counted in the results.
//   POST { runId }  start it for this run (idempotent per runId)
//   GET             live status of both. Masked number and statuses only.
// Allowed whenever the controls are unlocked (passcode, or the demo_controls_open flag), by the
// presenter's choice: the number is fixed to their own phone (DEMO_PHONE) and capped per hour
// (DEMO_PHONE_MAX_PER_HOUR), so no one else can be called. Calls to any other number (/api/call)
// still need the passcode.

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  const body: DemoPhoneState = await getDemoPhoneState(await isUnlocked());
  return Response.json(body, { headers: NO_STORE });
}

export async function POST(request: Request) {
  if (!(await isUnlocked())) return Response.json({ error: "Unlock the controls to place the demo call." }, { status: 401 });
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const runId = raw && typeof raw === "object" ? (raw as Record<string, unknown>).runId : undefined;
  if (typeof runId !== "string" || !/^[\w.:-]{1,100}$/.test(runId))
    return Response.json({ error: "runId is required (letters, digits, . _ : -, up to 100)." }, { status: 400 });
  try {
    const body: DemoPhoneStartResponse = await startDemoPhone(runId, true);
    return Response.json(body, { headers: NO_STORE });
  } catch {
    // Never echo the phone number or internal details.
    return Response.json({ error: "Could not start the demo call." }, { status: 500 });
  }
}
