import { connection } from "next/server";
import { canDrive, isUnlocked } from "@/lib/auth";
import { flagsmithReadout } from "@/lib/results";
import { getRolloutView } from "@/lib/rollout";
import { buildSimState } from "@/lib/server-state";
import { ARM_KEYS, getRollout } from "@/lib/store";

// Everything the console needs in one read: the simulator-shaped state rebuilt from what this server
// sent through Flagsmith, the rollout state, and Flagsmith's own experiment readout.

export async function GET() {
  await connection();
  const [rollout, readout, drive, unlocked] = await Promise.all([getRolloutView(), flagsmithReadout(), canDrive(), isUnlocked()]);
  // Only show Flagsmith's readout for the run this console is on; after a reset there is none yet.
  const current = getRollout().experimentId ?? null;
  const snap = readout.snap && current !== null && readout.snap.experimentId === current ? readout.snap : null;
  return Response.json({
    simulated: true,
    sim: buildSimState(),
    rollout,
    canDrive: drive,
    unlocked,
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
