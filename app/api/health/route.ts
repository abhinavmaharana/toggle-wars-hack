import { connection } from "next/server";

// Keep-alive and uptime check. Calls nothing external, so pinging it on a schedule (to stop the
// free Render instance from sleeping) spends no Flagsmith or Sarvam quota.

export async function GET() {
  await connection();
  return Response.json({ ok: true, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
