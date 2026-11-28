# PrepaidPilot backend brief

Hand this file to your coding agent (Claude Code or similar) as the task. Read it fully before writing code.

## 0. Read first

- This repo is **Next.js 16 (App Router) + TypeScript**. It has breaking changes from older Next.js. Before writing any code, read the relevant guide in `node_modules/next/dist/docs/` (route handlers: `01-app/01-getting-started/15-route-handlers.md`). `AGENTS.md` repeats this. `next.config.ts` has `cacheComponents: true`, so route handlers that read live data must be dynamic (read the "With Cache Components" section).
- The **frontend is already built** (`app/page.tsx`, `app/live`, `app/shopper`, `app/trust`). It currently runs on an in-browser seeded simulator (`lib/sim.ts`, `components/SimProvider.tsx`). Your job is to build the server side and replace the simulator with real calls, **without changing the UI design**.
- Never commit keys. `.gitignore` already ignores `.env*`. Put secrets only in `.env.local`.

## 1. What the product is

PrepaidPilot rescues Cash on Delivery (COD) orders for Indian D2C brands by nudging shoppers to pay upfront. AI voice calls for COD are **not novel** (ClickPost, SquadStack and others sell them), so the product is not "an AI caller". It is a **net-profit optimisation engine**: a Flagsmith experiment measures `net_saved_inr` (returned-order cost avoided minus the nudge cost) for control, a WhatsApp message and an AI voice call, then **generates a policy**: use WhatsApp below a cart value, an AI call above it. That threshold is deployed as a **second Flagsmith flag** that production reads, with no redeploy.

The insight: an AI call costs about ₹5.50, a WhatsApp marketing message about ₹0.75. On a small cart the call can convert more and still lose money.

Thesis, use verbatim in UI copy and README: **"The flag decides, the experiment proves, the rollout ships."**

Hackathon: WeMakeDevs x Flagsmith "Toggle Wars", Track 01 (Test Something Real). Judged on Use of Flagsmith, Impact, Creativity, Demo video. **Flagsmith must be core, not decoration.**

## 2. Flagsmith design (the core)

| Thing | Value |
|---|---|
| Experiment flag | `cod_intervention`, multivariate |
| Variants | `control` 34%, `whatsapp` 33%, `ai_voice` 33% |
| Variant config | JSON value stored **in Flagsmith**, not in code: offer in rupees (30), language (`hi-IN`), script text |
| Trait | `cart_value_inr`, sent with every order so results can be cut by cart value |
| Policy flag | `prepaid_policy_threshold`, a numeric flag. Value = cart value in rupees at or above which the AI call is used; below it WhatsApp. Production reads this flag per order. Unset means no policy (control) |
| Identity | `sha256(phone number)`, hex. The raw phone number never leaves the server and is never stored or logged. Sticky: same phone, same arm, always |
| Fail open | If Flagsmith is unreachable or errors, treat the order as `control` and **do not** send a nudge |
| Exposure | Intent-to-treat: an order is counted in its assigned arm as soon as it is eligible and assigned, **even if the nudge later fails** |

### Experiment metrics (names are case-sensitive; an unmatched event name is silently ignored)

| Metric event | Type | Direction | Role |
|---|---|---|---|
| `net_saved_inr` | Sum, per order | higher is better | **primary**: `(250 − 30) × converted − intervention cost` |
| `order_converted` | Occurrence | higher is better | secondary: shopper paid upfront |
| `order_cancelled` | Occurrence | lower is better | guardrail |
| `intervention_cost_inr` | Sum | lower is better | numeric: 0, 0.75 or 5.50 |

Flagsmith's Bayesian readout ("chance to beat", lift) on `net_saved_inr` is what the UI shows. Check the docs for how custom numeric metrics are defined.

### Rollout ladder (flag state machine)

`dark launch` → `allowlist` → `canary 5%` → `experiment (34/33/33)` → `policy live + 5% holdout`

- The flag is **locked while the experiment runs**. Reject changes with HTTP 409 and a plain message.
- **Deploy policy** (the last step) writes the generated threshold to `prepaid_policy_threshold`. A **permanent 5% holdout** stays on `control` of `cod_intervention`.
- **Kill switch**: sets `cod_intervention` back to `control` for everyone and **unsets `prepaid_policy_threshold`**, immediately. Must work from any stage.

### SDK gap: RESOLVED (28 Nov)

The experiment methods ship in a **different package**: `@flagsmith/flagsmith` **12.6.0** (not `flagsmith` or `flagsmith-nodejs`, which have none of them). Read from that package's own source (`isomorphic.js`, `event-processor.d.ts`), so nothing below is guessed:

- **Assignment:** the identities endpoint (`https://edge.api.flagsmith.com/api/v1/identities/`, identifier + traits) returns each flag with `variant` and `experiment: { id, inExperiment }`. Only record an exposure when the flag is enabled and `experiment.inExperiment` is true (the SDK's `getExperimentFlag` does exactly this).
- **Events endpoint:** `POST https://events.api.flagsmith.com/v1/events`, headers `Content-Type: application/json; charset=utf-8` and `X-Environment-Key: <environment key>`. 2xx means delivered. The SDK retries 408, 429, 502, 503, 504 and treats 401/403 as unauthorised.
- **Body:** `{ "events": [ ... ] }`, each event:
  `{ "event", "feature_name", "identifier", "value", "traits", "metadata", "timestamp" }`
  - `value` is a **string** or null (the SDK sends `String(value)`).
  - `timestamp` is `Date.now()` in **milliseconds**.
  - `metadata` is an object. The SDK adds `sdk_version`.
- **Exposure event:** `event: "$flag_exposure"`, `feature_name: "cod_intervention"`, `value: <variant key>`, `metadata: { experiment_id: <experiment.id> }`.
- **Metric event:** `event: "net_saved_inr"` (etc.), `feature_name: null`, `value: "<rupees>"`.

Server-side choice: the SDK's `EventProcessor` takes an `identifier` per event, but the client is built around one identity at a time. For the simulator (thousands of identities) call the REST endpoint directly from `lib/flagsmith.ts`, batching up to 1,000 events per request like the SDK does. Keep the original notes below for context.

### SDK gap (original note)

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
{ "orderId": "string", "phone": "string (raw, E.164)", "cartValueInr": 1299, "simulated": true }
```
Behaviour: hash the phone → get the assignment from Flagsmith (passing `cart_value_inr` as a trait) → **log the exposure first** → run the nudge for the arm (`whatsapp` sends the pay link; `ai_voice` places the Sarvam call; `control` does nothing). Once a policy is deployed, read `prepaid_policy_threshold` and pick WhatsApp or AI voice by `cartValueInr` for the non-holdout orders. If anything fails, fall back to `control` and still record the exposure.

Response:
```json
{ "orderId": "...", "arm": "control|whatsapp|ai_voice", "identity": "sha256 hex prefix (first 12 chars)", "exposureLogged": true, "failedOpen": false }
```

### `POST /api/events`
A downstream event for an order.

```json
{ "orderId": "string", "event": "order_converted | order_cancelled | intervention_cost_inr | net_saved_inr", "value": 1 }
```
Rules: reject any other event name with 400. Reject a conversion or cancellation for an order with **no prior exposure** (this protects the "exposure before sale" trust check). Forward to Flagsmith under the exact metric name. `value` is required for `net_saved_inr` and `intervention_cost_inr` (rupees), ignored otherwise.

### `GET /api/results`
Live experiment readout for `/live`. Prefer **real Flagsmith results**. If Flagsmith has no data yet, return the locally recorded counts and set `"source": "local"`.

```json
{
  "source": "flagsmith | local",
  "simulated": true,
  "arms": [
    { "key": "control", "orders": 0, "converted": 0, "cancelled": 0, "netSavedInr": 0 },
    { "key": "whatsapp", "orders": 0, "converted": 0, "cancelled": 0, "netSavedInr": 0 },
    { "key": "ai_voice", "orders": 0, "converted": 0, "cancelled": 0, "netSavedInr": 0 }
  ],
  "updatedAt": "ISO timestamp"
}
```
The UI computes lift, 95% range and win probability from these counts (see `lib/sim.ts`: `lift`, `phi`). Keep that maths in one shared module so frontend and backend agree.

### `GET /api/policy`
The policy generator. Groups recorded orders by `cart_value_inr`, fits `net_saved_inr` against cart value for each arm and finds where the AI voice line overtakes the WhatsApp line. The reference implementation is `lib/policy.ts` (`computePolicy`): **reuse it**, do not fork it.

```json
{
  "ready": true,
  "mode": "split | all_ai | all_whatsapp | learning",
  "thresholdInr": 1050,
  "perOrderInr": { "control": 12.9, "whatsapp": 32.1, "ai": 34.0, "policy": 38.0 },
  "gainPer100Inr": 2382,
  "overBestSingle100Inr": 186,
  "orders": 6000,
  "simulated": true
}
```
It needs at least 150 orders in each of the WhatsApp and AI arms.

### Passcode gate (already built)
`app/api/unlock/route.ts` and `lib/auth.ts` exist. `POST /api/unlock` with `{ "passcode": "..." }` checks `DEMO_PASSCODE` and sets an httpOnly cookie. In `/api/rollout`, call `await isUnlocked()` from `lib/auth.ts` instead of reading a passcode from the body, and return 401 when it is false. For local dev, `.env.local` is set to a demo value (gitignored).

### `GET /api/rollout` and `POST /api/rollout`
`GET` returns `{ "stage": 0-4, "locked": true|false, "experimentFlag": "...", "policyThreshold": 1050 | null }`.

`POST` body `{ "action": "advance" | "deploy_policy" | "kill" }`. `deploy_policy` recomputes the policy server side and writes the threshold to `prepaid_policy_threshold` (never trust a threshold sent by the client).
- Needs `await isUnlocked()` to be true (see the passcode gate above), otherwise 401. If `DEMO_PASSCODE` is unset the deployment is read-only (401).
- Writes to Flagsmith through its **management/Admin API** (this needs an organisation API token; ask the owner for one and name the variable `FLAGSMITH_ADMIN_TOKEN`). Verify the endpoint in the docs.
- `kill` always allowed: sets `cod_intervention` to `control` and unsets `prepaid_policy_threshold`.
- `advance` and `deploy_policy` return 409 while the experiment is locked.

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
Places one real Hindi call for an `ai_voice` order, or returns the web-call fallback.

```json
{ "orderId": "string", "phone": "string" }
```
Use Sarvam AI Voice Agents. **Check the Sarvam docs for the outbound-call API.** If outbound calling to an Indian number needs setup the owner has not done, fall back to a web call started from the dashboard and say so in the response (`"mode": "web"`). The call script is the one stored in the Flagsmith variant JSON, in Hindi, for example: "नमस्ते आशा जी! आपका ऑर्डर कैश ऑन डिलीवरी है। अभी UPI से पेमेंट करें तो ₹30 की छूट मिलेगी।" Never hard-code the script or the offer in code.

### `POST /api/simulate`
Seeded traffic simulator, server side, so the demo drives the **real pipeline**. The frontend simulator in `lib/sim.ts` is the reference for every rate, cost and cart distribution below.

```json
{ "orders": 100, "seed": 42 }
```
It generates fake phone numbers and cart values (₹300 to ₹3,000, skewed low), sends each through the same code path as `POST /api/orders`, then fires `order_converted` / `order_cancelled` / `net_saved_inr` events with the simulated rates below. Every record it creates must carry `"simulated": true`.

Simulated true prepaid-conversion rates (assumptions, not data): control **5%** and WhatsApp **12%** at every cart value; AI voice **10% at ₹300 rising linearly to 24% at ₹3,000** (see `rateFor` in `lib/sim.ts`). Per-order `net_saved_inr` = `(250 − 30) × converted − nudge cost` (`netSaved` in `lib/sim.ts`). Use the same mulberry32 generator and `SEED` as `lib/sim.ts` so runs are repeatable.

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
lib/policy.ts         # already built: computePolicy, armForCart. Reuse it
app/api/policy/route.ts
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
5. **Policy and rollout**: `GET /api/policy`, then `GET/POST /api/rollout` with the lock, the holdout, the kill switch and writing `prepaid_policy_threshold` via the Flagsmith API.
6. **Sarvam**: one real Hindi call (or the web-call fallback).
7. **Trust**: `GET /api/trust` with the four checks.
8. **Wire the frontend**: replace `SimProvider` data with calls to these endpoints. Keep the look unchanged.

## 8. Honesty rules (non-negotiable, judges check these)

- All simulated data is labelled **simulated** in every response and in the UI. Never present it as real.
- Costs and savings are **estimates with stated assumptions**: a returned COD order is an expected loss of about ₹250 (so a converted order avoids ₹250 minus the ₹30 discount); a WhatsApp marketing message about ₹0.75 (vendor-reported ₹0.70-0.80); an AI voice call about ₹5.50 (roughly ₹3 to ₹6 a minute plus telephony). The assumption that the call converts better on larger carts is a **simulation choice**, labelled as such. The monthly figure assumes 10,000 COD orders a month.
- Do not claim real brand savings. Say "simulated policy saves about ₹X lakh a month on 10,000 orders, an estimate".
- No Flipkart internal names, code, configs or data anywhere.
- Never log or store a raw phone number or a secret.

## 9. Definition of done

- [ ] `npm run build` and `npm run lint` pass with no type errors.
- [ ] A simulated order produces an exposure in Flagsmith **before** its conversion event.
- [ ] Flagsmith results show the three arms and `net_saved_inr`.
- [ ] `POST /api/rollout` with `deploy_policy` sets `prepaid_policy_threshold` in Flagsmith, and the next order above the threshold gets the AI call.
- [ ] Killing the flag sends the next order to `control` and unsets the threshold.
- [ ] Turning off the network to Flagsmith makes `POST /api/orders` return `failedOpen: true` and `control`, not a 500.
- [ ] `/api/trust` flips to `do_not_trust` when the arm split is deliberately skewed.
- [ ] No secret or raw phone number appears in the repo, logs or API responses.
- [ ] `README.md` explains setup, env vars and how to run the demo.

## 10. Questions to put to the owner before you start

1. Flagsmith keys (environment, server) and an Admin API token, set in `.env.local`.
2. Which package or endpoint to use for experiment events (see the SDK gap above).
3. A Sarvam API key, and whether outbound calls to a real Indian number are enabled on the account.
4. A `DEMO_PASSCODE` value for the public deploy.
