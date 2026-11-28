import { ImageResponse } from "next/og";

export const alt = "PrepaidPilot: find the cart value where an AI call pays for itself";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#fbfaf8",
          color: "#0d1226",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 800 }}>
          <div style={{ width: 44, height: 44, borderRadius: 13, background: "linear-gradient(135deg,#ff7a2f,#ff3d7f 55%,#4f46ff)" }} />
          PrepaidPilot
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.05, letterSpacing: -3 }}>
            Which COD nudge pays for itself?
          </div>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.05, letterSpacing: -3, color: "#ff3d7f" }}>
            Ship the policy as a flag.
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: "#59607a" }}>
          <div>The flag decides, the experiment proves, the rollout ships.</div>
          <div>simulated demo</div>
        </div>
      </div>
    ),
    size,
  );
}
