import { connection } from "next/server";
import { computePolicy } from "@/lib/policy";
import { serverSimState } from "@/lib/server-state";

// Policy generator over the orders this server recorded. Reuses lib/policy.ts computePolicy.

const r1 = (x: number) => Math.round(x * 10) / 10;

export async function GET() {
  await connection();
  const p = computePolicy(serverSimState());
  return Response.json({
    ready: p.ready,
    mode: p.mode,
    thresholdInr: p.threshold,
    perOrderInr: p.perOrder
      ? { control: r1(p.perOrder.control), whatsapp: r1(p.perOrder.whatsapp), ai: r1(p.perOrder.ai), policy: r1(p.perOrder.policy) }
      : null,
    gainPer100Inr: Math.round(p.gainPer100),
    overBestSingle100Inr: Math.round(p.overBestSingle100),
    monthlyEstimateInr: Math.round(p.gainMonthly),
    orders: p.orders,
    simulated: true,
  });
}
