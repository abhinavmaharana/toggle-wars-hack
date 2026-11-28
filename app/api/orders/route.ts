import { parseOrder, processOrder } from "@/lib/pipeline";

// A COD order arrives (from the simulator or a real webhook). See lib/pipeline.ts for the rules:
// hashed identity, exposure logged before any nudge, fail open to control.

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const input = parseOrder(raw);
  if (typeof input === "string") return Response.json({ error: input }, { status: 400 });
  try {
    const r = await processOrder(input);
    return Response.json(r.body, { status: r.status });
  } catch {
    // Never echo the phone number or internal details.
    return Response.json({ error: "Could not process the order." }, { status: 500 });
  }
}
