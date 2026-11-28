import { connection } from "next/server";
import { canDrive } from "@/lib/auth";
import { flagsmithReadout } from "@/lib/results";
import { getRolloutView } from "@/lib/rollout";
import { buildSimState } from "@/lib/server-state";
import { ARM_KEYS } from "@/lib/store";

// Everything the console needs in one read: the simulator-shaped state rebuilt from what this server
// sent through Flagsmith, the rollout state, and Flagsmith's own experiment readout.

export async function GET() {
  await connection();
  const [rollout, readout, drive] = await Promise.all([getRolloutView(), flagsmithReadout(), canDrive()]);
  const snap = readout.snap;
  return Response.json({
    simulated: true,
    sim: buildSimState(),
    rollout,
    canDrive: drive,
    flagsmith: snap
      ? {
          experimentId: snap.experimentId,
          status: snap.status,
          asOf: snap.asOf,
          arms: ARM_KEYS.map((k) => ({ key: k, exposures: snap.arms[k]?.n ?? 0, netSavedInr: Math.round((snap.arms[k]?.sum ?? 0) * 100) / 100 })),
        }
      : null,
    flagsmithError: readout.error,
  });
}
