import { canCall } from "@/lib/auth";
import { parseCall, processCall } from "@/lib/pipeline";

// Place the Sarvam AI call for a real ai_voice order, or return the web-call fallback ("mode": "web")
// when outbound calling is not set up. Calls a real phone, so it needs the demo passcode.

export async function POST(request: Request) {
  if (!(await canCall())) return Response.json({ error: "Placing a real call needs the demo passcode." }, { status: 401 });
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const input = parseCall(raw);
  if (typeof input === "string") return Response.json({ error: input }, { status: 400 });
  try {
    const r = await processCall(input);
    return Response.json(r.body, { status: r.status });
  } catch {
    // Never echo the phone number or internal details.
    return Response.json({ error: "Could not place the call." }, { status: 500 });
  }
}
