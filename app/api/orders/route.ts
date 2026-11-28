import { canCall } from "@/lib/auth";
import { parseOrder, processOrder } from "@/lib/pipeline";

// A COD order arrives (from the simulator or a real webhook). See lib/pipeline.ts for the rules:
// hashed identity, exposure logged before any nudge, fail open to control. A real (not simulated)
// order can place a Sarvam call to the given phone, so it needs the demo passcode.

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const input = parseOrder(raw);
  if (typeof input === "string") return Response.json({ error: input }, { status: 400 });
  if (!input.simulated && !(await canCall()))
    return Response.json({ error: "Real orders can call the shopper, so they need the demo passcode. Send simulated: true for test traffic." }, { status: 401 });
  try {
    const r = await processOrder(input);
    return Response.json(r.body, { status: r.status });
  } catch {
    // Never echo the phone number or internal details.
    return Response.json({ error: "Could not process the order." }, { status: 500 });
  }
}
