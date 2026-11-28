import { connection } from "next/server";
import { isUnlocked } from "@/lib/auth";
import { FlagsmithError } from "@/lib/flagsmith";
import { RolloutError, advance, deployPolicy, getRolloutView, kill, resetAll, startExperiment } from "@/lib/rollout";

// Rollout ladder and kill switch, written to Flagsmith through the Admin API. See lib/rollout.ts.

export async function GET() {
  await connection();
  return Response.json(await getRolloutView());
}

export async function POST(request: Request) {
  if (!(await isUnlocked())) return Response.json({ error: "Enter the demo passcode to change the rollout." }, { status: 401 });
  let action: unknown;
  try {
    action = ((await request.json()) as { action?: unknown }).action;
  } catch {
    return Response.json({ error: "Send a JSON body with an action." }, { status: 400 });
  }
  try {
    if (action === "advance") return Response.json(await advance());
    if (action === "deploy_policy") return Response.json(await deployPolicy());
    if (action === "kill") return Response.json(await kill());
    if (action === "start_experiment") return Response.json(await startExperiment());
    if (action === "reset") return Response.json(await resetAll());
    return Response.json({ error: "action must be advance, start_experiment, deploy_policy, kill or reset." }, { status: 400 });
  } catch (e) {
    if (e instanceof RolloutError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof FlagsmithError) return Response.json({ error: e.message }, { status: 502 });
    return Response.json({ error: "Rollout change failed." }, { status: 500 });
  }
}
