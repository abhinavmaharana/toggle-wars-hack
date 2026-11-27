# PrepaidPilot backend brief

Hand this file to your coding agent (Claude Code or similar) as the task. Read it fully before writing code.

## 0. Read first

- This repo is **Next.js 16 (App Router) + TypeScript**. It has breaking changes from older Next.js. Before writing any code, read the relevant guide in `node_modules/next/dist/docs/` (route handlers: `01-app/01-getting-started/15-route-handlers.md`). `AGENTS.md` repeats this. `next.config.ts` has `cacheComponents: true`, so route handlers that read live data must be dynamic (read the "With Cache Components" section).
- The **frontend is already built** (`app/page.tsx`, `app/live`, `app/shopper`, `app/trust`). It currently runs on an in-browser seeded simulator (`lib/sim.ts`, `components/SimProvider.tsx`). Your job is to build the server side and replace the simulator with real calls, **without changing the UI design**.
- Never commit keys. `.gitignore` already ignores `.env*`. Put secrets only in `.env.local`.

## 1. What the product is

PrepaidPilot rescues Cash on Delivery (COD) orders for Indian D2C brands by nudging shoppers to pay upfront. A WhatsApp pay link and a Hindi AI call are tested against doing nothing. A Flagsmith experiment proves which one saves the most rupees. The winner is rolled out.

Thesis, use verbatim in UI copy and README: **"The flag decides, the experiment proves, the rollout ships."**

Hackathon: WeMakeDevs x Flagsmith "Toggle Wars", Track 01 (Test Something Real). Judged on Use of Flagsmith, Impact, Creativity, Demo video. **Flagsmith must be core, not decoration.**

## 2. Flagsmith design (the core)

| Thing | Value |
|---|---|
| Flag | `cod_rescue_action`, multivariate |
| Variants | `control` 34%, `whatsapp_link` 33%, `ai_call` 33% |
| Variant config | JSON value stored **in Flagsmith**, not in code: offer in rupees (30), language (`hi-IN`), script text |
| Identity | `sha256(phone number)`, hex. The raw phone number never leaves the server and is never stored or logged. Sticky: same phone, same arm, always |
| Fail open | If Flagsmith is unreachable or errors, treat the order as `control` and **do not** send a nudge |
| Exposure | Intent-to-treat: an order is counted in its assigned arm as soon as it is eligible and assigned, **even if the nudge later fails** |

### Experiment metrics (names are case-sensitive; an unmatched event name is silently ignored)

| Metric event | Type | Direction | Role |
|---|---|---|---|
| `cod_converted_prepaid` | Occurrence | higher is better | goal |
| `order_cancelled` | Occurrence | lower is better | guardrail |
| `cod_net_cost` | Sum | lower is better | rupee number |

### Rollout ladder (flag state machine)

`dark launch` → `allowlist` → `canary 5%` → `experiment (34/33/33)` → `winner 95% + 5% holdout`

- The flag is **locked while the experiment runs**. Reject changes with HTTP 409 and a plain message.
- After rollout, a **permanent 5% holdout** stays on `control`.
- **Kill switch**: sets the flag back to `control` for everyone, immediately. Must work from any stage.

### SDK gap, decide this first

The Flagsmith docs describe `getExperimentFlag` and an events API, but they were **not present** in the npm packages checked: `flagsmith-nodejs` 8.1.2, `flagsmith` 10.0.0, `flagsmith` 9.0.3-beta.1 (both are already in `package.json`). Before building:

1. Check the current Flagsmith experiments docs and changelog for the correct package and the events endpoint.
2. If a newer package exposes it, install that.
3. Otherwise implement event ingestion over **REST**, with the endpoint and payload copied exactly from the docs. **Do not guess an endpoint.** If it cannot be confirmed, stop and ask the owner.

Put all of this behind one small module (`lib/flagsmith.ts`) so the rest of the app does not care which route is used.

## 3. Environment variables

```
FLAGSMITH_ENVIRONMENT_KEY=   # client-side environment key
FLAGSMITH_SERVER_KEY=        # server-side key, secret
SARVAM_API_KEY=              # Sarvam AI voice agents, secret
DEMO_PASSCODE=               # gates Roll out winner and Kill switch on a public deploy
```

Provide `.env.example` with these names and empty values. Read them on the server only. Never expose server keys to the browser (no `NEXT_PUBLIC_` prefix for secrets).

## 4. API contract the frontend will call

All handlers are Route Handlers under `app/api/**/route.ts`. JSON in, JSON out. Validate every body (a small hand-written validator or `zod` is fine). Return `{ error: string }` with a sensible status on failure.

### `POST /api/orders`
A COD order arrives (from the simulator or a real webhook).

Request:
```json
{ "orderId": "string", "phone": "string (raw, E.164)", "amountInr": 1299, "simulated": true }
```
Behaviour: hash the phone → get the assignment from Flagsmith → **log the exposure first** → run the nudge for the arm (`whatsapp_link` sends the pay link; `ai_call` places the Sarvam call; `control` does nothing). If anything fails, fall back to `control` and still record the exposure.

Response:
```json
{ "orderId": "...", "arm": "control|whatsapp_link|ai_call", "identity": "sha256 hex prefix (first 12 chars)", "exposureLogged": true, "failedOpen": false }
```

### `POST /api/events`
A downstream event for an order.

```json
{ "orderId": "string", "event": "cod_converted_prepaid | order_cancelled | cod_net_cost", "value": 1 }
```
Rules: reject any other event name with 400. Reject a conversion or cancellation for an order with **no prior exposure** (this protects the "exposure before sale" trust check). Forward to Flagsmith under the exact metric name. `value` is required for `cod_net_cost` (rupees), ignored otherwise.

### `GET /api/results`
Live experiment readout for `/live`. Prefer **real Flagsmith results**. If Flagsmith has no data yet, return the locally recorded counts and set `"source": "local"`.

```json
{
  "source": "flagsmith | local",
  "simulated": true,
  "arms": [
    { "key": "control", "orders": 0, "converted": 0, "cancelled": 0, "netCostInr": 0 },
    { "key": "whatsapp_link", "orders": 0, "converted": 0, "cancelled": 0, "netCostInr": 0 },
    { "key": "ai_call", "orders": 0, "converted": 0, "cancelled": 0, "netCostInr": 0 }
  ],
  "updatedAt": "ISO timestamp"
}
```
The UI computes lift, 95% range and win probability from these counts (see `lib/sim.ts`: `lift`, `phi`). Keep that maths in one shared module so frontend and backend agree.

### Passcode gate (already built)
`app/api/unlock/route.ts` and `lib/auth.ts` exist. `POST /api/unlock` with `{ "passcode": "..." }` checks `DEMO_PASSCODE` and sets an httpOnly cookie. In `/api/rollout`, call `await isUnlocked()` from `lib/auth.ts` instead of reading a passcode from the body, and return 401 when it is false. For local dev, `.env.local` is set to a demo value (gitignored).

### `GET /api/rollout` and `POST /api/rollout`
`GET` returns `{ "stage": 0-4, "locked": true|false, "flagValue": "..." }`.

`POST` body `{ "action": "advance" | "rollout_winner" | "kill" }`.
- Needs `await isUnlocked()` to be true (see the passcode gate above), otherwise 401. If `DEMO_PASSCODE` is unset the deployment is read-only (401).
- Writes to Flagsmith through its **management/Admin API** (this needs an organisation API token; ask the owner for one and name the variable `FLAGSMITH_ADMIN_TOKEN`). Verify the endpoint in the docs.
- `kill` always allowed and always sets the flag to `control`.
- `advance` and `rollout_winner` return 409 while the experiment is locked.

### `GET /api/trust`
Computes the four Trust Panel checks from recorded exposures and events.

```json
{
  "verdict": "trust | do_not_trust",
  "checks": [
    { "id": "sample_ratio", "pass": true, "chiSquared": 0.4, "limit": 9.21, "observed": [0.34,0.33,0.33], "expected": [0.34,0.33,0.33] },
    { "id": "sticky_identity", "pass": true, "violations": 0 },
    { "id": "exposure_before_conversion", "pass": true, "violations": 0 },
    { "id": "guardrail", "pass": true, "cancelRate": 0.019, "limit": 0.03 }
  ]
}
```
- **Sample ratio mismatch**: chi-squared of arm sizes vs 34/33/33, 2 degrees of freedom, fail above 9.21 (p = 0.01).
- **Sticky identity**: the same hashed identity must never appear under two arms.
- **Exposure before conversion**: every conversion has an exposure timestamp earlier than it.
- **Guardrail**: cancellation rate in the treated arms must stay under 3.0%.
- Verdict is `do_not_trust` if **any** check fails.

### `POST /api/call` (Sarvam)
Places one real Hindi call for an `ai_call` order, or returns the web-call fallback.

```json
{ "orderId": "string", "phone": "string" }
```
Use Sarvam AI Voice Agents. **Check the Sarvam docs for the outbound-call API.** If outbound calling to an Indian number needs setup the owner has not done, fall back to a web call started from the dashboard and say so in the response (`"mode": "web"`). The call script is the one stored in the Flagsmith variant JSON, in Hindi, for example: "नमस्ते आशा जी! आपका ऑर्डर कैश ऑन डिलीवरी है। अभी UPI से पेमेंट करें तो ₹30 की छूट मिलेगी।" Never hard-code the script or the offer in code.

### `POST /api/simulate`
Seeded traffic simulator, server side, so the demo drives the **real pipeline**.

```json
{ "orders": 100, "seed": 42 }
```
It generates fake phone numbers, sends each through the same code path as `POST /api/orders`, then fires `cod_converted_prepaid` / `order_cancelled` / `cod_net_cost` events with the simulated rates below. Every record it creates must carry `"simulated": true`.

Simulated true prepaid rates (public benchmark-style estimates): control **11.8%**, whatsapp_link **17.4%**, ai_call **23.1%**. Use the same mulberry32 generator as `lib/sim.ts` so runs are repeatable.

## 5. Storage

Keep it simple. A hackathon app does not need a database server.
- Use an in-memory store behind one interface (`lib/store.ts`), with a JSON file fallback in `.data/` (gitignored) so a dev-server restart does not lose the demo.
- Store only: order id, hashed identity, arm, exposure timestamp, event name and timestamp, `simulated` flag. **No raw phone numbers, no names.**

## 6. Suggested file layout

```
lib/flagsmith.ts      # one wrapper: assign(identity), logExposure, logEvent, getResults, setFlag
lib/identity.ts       # sha256 of E.164 phone, server only
lib/store.ts          # exposure + event store
lib/stats.ts          # phi, lift, chiSquared (shared with lib/sim.ts, do not fork the maths)
lib/sarvam.ts         # outbound call or web-call fallback
lib/rollout.ts        # stage state machine + lock rules
app/api/orders/route.ts
app/api/events/route.ts
app/api/results/route.ts
app/api/rollout/route.ts
app/api/trust/route.ts
app/api/call/route.ts
app/api/simulate/route.ts
```

## 7. Build order (do these in sequence, test each before moving on)

1. **Flagsmith project**: create the flag, variants and JSON config, the experiment and the three metrics. Send one event end to end and see it appear in Flagsmith.
2. **Server pipeline**: `POST /api/orders` and `POST /api/events` with hashing, exposure-first logging and fail-open.
3. **Simulator**: `POST /api/simulate` driving the real pipeline.
4. **Results**: `GET /api/results` reading real Flagsmith results.
5. **Rollout**: `GET/POST /api/rollout`, the lock, the holdout and the kill switch via the Flagsmith API.
6. **Sarvam**: one real Hindi call (or the web-call fallback).
7. **Trust**: `GET /api/trust` with the four checks.
8. **Wire the frontend**: replace `SimProvider` data with calls to these endpoints. Keep the look unchanged.

## 8. Honesty rules (non-negotiable, judges check these)

- All simulated data is labelled **simulated** in every response and in the UI. Never present it as real.
- Market numbers are **estimates with stated assumptions**: COD orders return about 37.5% of the time versus about 5.3% for prepaid (ClickPost FY2026, estimate); a returned order costs about ₹350. So one converted order saves about (37.5% − 5.3%) × ₹350 ≈ ₹113. Nudge cost is assumed at ₹1 per WhatsApp message and ₹4 per call.
- No Flipkart internal names, code, configs or data anywhere.
- Never log or store a raw phone number or a secret.

## 9. Definition of done

- [ ] `npm run build` and `npm run lint` pass with no type errors.
- [ ] A simulated order produces an exposure in Flagsmith **before** its conversion event.
- [ ] Flagsmith results show the three arms and the three metrics.
- [ ] Killing the flag sends the next order to `control`.
- [ ] Turning off the network to Flagsmith makes `POST /api/orders` return `failedOpen: true` and `control`, not a 500.
- [ ] `/api/trust` flips to `do_not_trust` when the arm split is deliberately skewed.
- [ ] No secret or raw phone number appears in the repo, logs or API responses.
- [ ] `README.md` explains setup, env vars and how to run the demo.

## 10. Questions to put to the owner before you start

1. Flagsmith keys (environment, server) and an Admin API token, set in `.env.local`.
2. Which package or endpoint to use for experiment events (see the SDK gap above).
3. A Sarvam API key, and whether outbound calls to a real Indian number are enabled on the account.
4. A `DEMO_PASSCODE` value for the public deploy.
