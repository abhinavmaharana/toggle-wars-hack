import { parseEvent, processEvent } from "@/lib/pipeline";

// A downstream event for an order, forwarded to Flagsmith under the exact metric name.
// Rejected unless the order already has an exposure (protects "exposure before conversion").

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const input = parseEvent(raw);
  if (typeof input === "string") return Response.json({ error: input }, { status: 400 });
  try {
    const r = await processEvent(input);
    return Response.json(r.body, { status: r.status });
  } catch {
    return Response.json({ error: "Could not record the event." }, { status: 500 });
  }
}
