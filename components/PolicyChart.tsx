import { computePolicy, type Fit } from "@/lib/policy";
import { CART_MAX, CART_MIN, COLORS, inr, type SimState } from "@/lib/sim";

const W = 800;
const H = 300;
const L = 52;
const R = 24;
const T = 20;
const B = 46;
const YMIN = 0;
const YMAX = 60;

const x = (c: number) => L + ((c - CART_MIN) / (CART_MAX - CART_MIN)) * (W - L - R);
const y = (v: number) => T + (1 - (Math.min(YMAX, Math.max(YMIN, v)) - YMIN) / (YMAX - YMIN)) * (H - T - B);
const line = (f: Fit) => `${x(CART_MIN)},${y(f.a + f.b * CART_MIN)} ${x(CART_MAX)},${y(f.a + f.b * CART_MAX)}`;

/**
 * Net saved per order against cart value. Dots are observed averages per cart band, lines are the fitted
 * trend, and the dashed marker is where the AI voice call starts to pay for itself.
 */
export function PolicyChart({ sim, deployed = null }: { sim: SimState; deployed?: number | null }) {
  const p = computePolicy(sim);
  const t = deployed ?? p.threshold;
  const arms = [1, 2] as const;
  return (
    <div className="pwrap">
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Net rupees saved per order by cart value for WhatsApp and AI voice call" className="pchart">
      {[0, 20, 40, 60].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#ece9e2" />
          <text x={L - 8} y={y(v) + 4} textAnchor="end">{`₹${v}`}</text>
        </g>
      ))}
      {[300, 1000, 2000, 3000].map((c) => (
        <text key={c} x={x(c)} y={H - 22} textAnchor="middle">{inr(c)}</text>
      ))}
      <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle">Cart value</text>
      {t !== null && p.mode === "split" && (
        <>
          <rect x={x(CART_MIN)} y={T} width={x(t) - x(CART_MIN)} height={H - T - B} fill="#ff7a2f" opacity=".07" />
          <rect x={x(t)} y={T} width={x(CART_MAX) - x(t)} height={H - T - B} fill="#4f46ff" opacity=".07" />
          <line x1={x(t)} x2={x(t)} y1={T} y2={H - B} stroke="#0d1226" strokeDasharray="5 5" strokeWidth={1.5} />
          <text x={x(t)} y={T - 6} textAnchor="middle" className="thr">{inr(t)}</text>
        </>
      )}
      {arms.map((a) => {
        const f = p.fits[a];
        return f ? <polyline key={a} points={line(f)} fill="none" stroke={COLORS[a]} strokeWidth={3} strokeLinecap="round" /> : null;
      })}
      {arms.map((a) =>
        p.bands.map((b) =>
          b.obs[a] === null ? null : <circle key={a + "-" + b.lo} cx={x(b.mid)} cy={y(b.obs[a] as number)} r={4.5} fill="#fff" stroke={COLORS[a]} strokeWidth={2.5} />,
        ),
      )}
    </svg>
    </div>
  );
}
