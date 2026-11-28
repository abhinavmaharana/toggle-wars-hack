import { connection } from "next/server";
import { getResults } from "@/lib/results";

// Live experiment readout. Prefers Flagsmith's own results; falls back to local counts ("source": "local").

export async function GET() {
  await connection();
  try {
    return Response.json(await getResults());
  } catch {
    return Response.json({ error: "Could not read results." }, { status: 500 });
  }
}
