import { MAX_ORDERS_PER_RUN, simulate } from "@/lib/simulate";
import { SEED } from "@/lib/sim";

// Seeded traffic simulator. Drives the real order and event pipeline, so the demo shows real
// Flagsmith assignments and results. All records it creates are marked simulated.
// Body: { "orders": 100, "seed": 42 } (seed optional, defaults to lib/sim.ts SEED).

export async function POST(request: Request) {
  let raw: unknown = {};
  try {
    const text = await request.text();
    if (text) raw = JSON.parse(text);
  } catch {
    return Response.json({ error: "Send a JSON body like { \"orders\": 100 }." }, { status: 400 });
  }
  const b = (raw ?? {}) as Record<string, unknown>;
  const orders = b.orders ?? 100;
  const seed = b.seed ?? SEED;
  if (typeof orders !== "number" || !Number.isInteger(orders) || orders < 1 || orders > MAX_ORDERS_PER_RUN)
    return Response.json({ error: `orders must be a whole number from 1 to ${MAX_ORDERS_PER_RUN}.` }, { status: 400 });
  if (typeof seed !== "number" || !Number.isInteger(seed))
    return Response.json({ error: "seed must be a whole number." }, { status: 400 });
  try {
    return Response.json(await simulate(orders, seed));
  } catch {
    return Response.json({ error: "Simulation failed while sending events to Flagsmith.", simulated: true }, { status: 502 });
  }
}
