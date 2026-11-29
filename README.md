# PrepaidPilot

**Find the cart value where an AI call pays for itself, and ship it as a Flagsmith flag.**

> The flag decides, the experiment proves, the rollout ships.

Built for the WeMakeDevs x Flagsmith "Toggle Wars" hackathon, Track 01 (Test Something Real).

## The idea

AI voice calls that convert Cash on Delivery (COD) orders to prepaid are not new; several vendors sell them. What brands lack is a way to know **when a call is worth its cost**. A call costs about ₹5.50. A WhatsApp marketing message costs about ₹0.75. On a small cart the call can convert more and still lose money.

PrepaidPilot runs a Flagsmith experiment and turns the result into a rule:

1. **The flag decides.** Multivariate flag `cod_intervention` splits shoppers across `control` (34%), `whatsapp` (33%) and `ai_voice` (33%). Identity is a hash of the phone number, so a shopper always gets the same arm. Cart value travels with every order as the trait `cart_value_inr`.
2. **The experiment proves.** The metric is `net_saved_inr`: the expected returned-order loss avoided, minus the ₹30 prepaid discount, minus the nudge cost. The console shows the gain over control with its 95% range and the chance to beat control.
3. **The policy is generated.** Net saved is fitted against cart value for each arm. Where the AI line overtakes the WhatsApp line is the threshold: *AI voice call for carts of ₹1,050 and above, WhatsApp below.*
4. **The rollout ships.** The threshold is written to a second flag, `prepaid_policy_threshold`, which production reads per order. No redeploy, a 5% holdout stays on control, and a kill switch sends everyone back to control and clears the threshold.

A **Trust Panel** runs four checks before you believe a result: arm sizes match the split (chi-squared), the same shopper always gets the same arm, exposure is logged before the sale, and cancellations stay under the guardrail.

## Pages

| Route | What it shows |
|---|---|
| `/` | The idea, the policy chart and the rollout |
| `/live` | Live experiment console: policy, strategy comparison, lift ranges, rollout ladder, outage drill |
| `/shopper` | What the shopper sees; pick a cart value and the policy picks the nudge |
| `/trust` | The four trust checks, with buttons to break each one on purpose |

A **Demo tour** button in the nav walks through the whole story.

## Honest about what is real

- **All traffic is simulated** and labelled so. The server simulator (`POST /api/simulate`, seed 1, same draws as `lib/sim.ts`) sends fake orders through the real pipeline: Flagsmith assigns the arm, and exposures and `net_saved_inr` events go to the live Flagsmith experiment.
- Costs and savings are **estimates**: about ₹250 expected loss per returned COD order, about ₹0.75 per WhatsApp marketing message (vendor-reported ₹0.70-0.80; offer messages are marketing, not utility), ₹5.50 per AI call, and a ₹30 prepaid discount on every converted order. The assumption that the call converts better on larger carts is a simulation choice, not a measured result.
- The monthly figure assumes 10,000 COD orders a month.
- **The cart-value cut is our code, not Flagsmith's.** Flagsmith's results page reports `net_saved_inr` per arm; it has no breakdown by cart value, so the threshold is computed by `lib/policy.ts` from the orders the server recorded.
- Flagsmith Experimentation is in **beta**. Reading results and starting or ending experiments uses the endpoints the Flagsmith dashboard itself calls (not yet in the public docs); `/api/results` falls back to local counts if they fail.
- **Simulated orders never contact anyone.** A real AI call happens only for a real order (`simulated: false`) in the `ai_voice` arm, with the passcode, at most `SARVAM_MAX_CALLS_PER_HOUR` (default 5) an hour and once per order. The call opens with the script stored in Flagsmith's `ai_voice` variant. Without a Sarvam agent configured, `/api/call` returns `mode: "web"`: test the agent from the Sarvam dashboard instead. WhatsApp delivery is not built (no WhatsApp Business provider); a real WhatsApp-arm order is recorded as a failed nudge.
- **The presenter's phone is real, and only that.** When a run starts with the controls unlocked (passcode, or `demo_controls_open` on), one real Sarvam AI call and one real Twilio WhatsApp go to the presenter's own number (`DEMO_PHONE`), at most `DEMO_PHONE_MAX_PER_HOUR` (default 6) runs an hour. They are not counted in the results. Sarvam has no live call-status API, so the console shows "Call placed" until Sarvam's analytics logs the outcome (answered, no answer, failed), usually a minute or so after the call ends.
- Still to come: the server-side trust checks (`/api/trust`). The Trust Panel still computes from the console state.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in the keys below
npm run dev
```

Open <http://localhost:3000/live>.

**Flagsmith setup** (once per environment): a multivariate flag `cod_intervention` with variant keys `whatsapp` and `ai_voice` (control is the default value), a flag `prepaid_policy_threshold`, the metrics `net_saved_inr` (sum), `order_converted`, `order_cancelled`, `intervention_cost_inr`, and an experiment on `cod_intervention` with `net_saved_inr` as the primary metric. Later experiments are started from the console's rollout ladder.

**Using the console** (`/live`):

1. **Start orders** streams simulated orders through Flagsmith (about 25 per round trip). Locally, with no `DEMO_PASSCODE`, anyone can stream; with a passcode set, unlock first. A stream stops at 8,000 orders to stay inside Flagsmith's free API quota (50,000 calls a month; repeat shoppers are cached, so each new shopper costs one call).
2. After about 500 orders the policy appears. It settles as more orders arrive.
3. **Deploy policy** ends the Flagsmith experiment, writes `prepaid_policy_threshold`, and treats 95% of shoppers by the policy with a 5% holdout on control. Needs the passcode.
4. **Kill switch** sends every order to control at once and unsets the threshold in Flagsmith.
5. To run again, click the next rollout step: Dark launch → Allowlist → Canary 5% → Experiment. The Experiment step starts a fresh Flagsmith experiment, and the console counts from zero.

Flagsmith recomputes its own readout about every 2 minutes; the console shows it under the headline number when it is ready.

Environment variables (see `BACKEND.md`; never commit them):

| Variable | Purpose |
|---|---|
| `DEMO_PASSCODE` | Unlocks **Deploy policy**, **Kill switch** and order streaming. Unset: rollout is read-only; streaming works on a local dev server only |
| `FLAGSMITH_ENVIRONMENT_KEY` | Client-side environment key: events API, and identifies the environment |
| `FLAGSMITH_SERVER_KEY` | Server-side environment key (`ser.…`): flag assignment per identity |
| `FLAGSMITH_ADMIN_TOKEN` | Organisation API key: experiments, results, writing flags |
| `SARVAM_API_KEY` | Sarvam Voice Agents workspace API key |
| `SARVAM_ORG_ID`, `SARVAM_WORKSPACE_ID` | Your Sarvam org and workspace |
| `SARVAM_APP_ID`, `SARVAM_APP_VERSION` | The PrepaidPilot voice agent and its committed version |
| `SARVAM_CONNECTION_ID`, `SARVAM_AGENT_PHONE` | The telephony connection and the number the agent calls from |
| `SARVAM_MAX_CALLS_PER_HOUR` | Optional cap on real calls, default 5 |
| `DEMO_PHONE` | The presenter's own number (E.164, e.g. `+919876543210`). Each fresh run started with the controls unlocked calls and WhatsApps it once (capped per hour). Unset: nothing real is sent |
| `DEMO_PHONE_MAX_PER_HOUR` | Optional cap on real demo runs, default 6 |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Twilio account, for the WhatsApp message |
| `TWILIO_WHATSAPP_FROM` | WhatsApp sender: the sandbox `whatsapp:+14155238886` (join it from your phone first) or your approved sender |
| `TWILIO_WHATSAPP_CONTENT_SID`, `TWILIO_WHATSAPP_CONTENT_VARIABLES` | Optional approved template (`HX…`) and its variables as JSON, for sending outside WhatsApp's 24-hour window |
| `NEXT_PUBLIC_SITE_URL` | Public URL, used for the Open Graph image |

**Open or locked controls** are a Flagsmith flag, `demo_controls_open`. On: every visitor can stream orders, deploy the policy and use the kill switch, no passcode (it spends the Flagsmith quota, and anyone can press the kill switch). Off: `DEMO_PASSCODE` is required. Flip it in Flagsmith, no redeploy; the server re-reads it every 15 seconds and treats an unreadable flag as off.

Put them in `.env.local`, which is gitignored.

```bash
npm run lint
npm run build
```

## API

| Route | Does |
|---|---|
| `POST /api/orders` | A COD order: hash the phone, Flagsmith assigns the arm, exposure logged first, fail open to control. A real order (`simulated: false`) needs the passcode, since it can place a call |
| `POST /api/events` | `order_converted`, `order_cancelled`, `intervention_cost_inr`, `net_saved_inr`; rejected without a prior exposure |
| `POST /api/simulate` | `{ orders, seed?, outage? }` seeded simulated orders through the same pipeline |
| `GET /api/results` | Per-arm results from Flagsmith (`source: "flagsmith"`) or local counts (`"local"`) |
| `GET /api/policy` | The generated cart-value policy |
| `GET/POST /api/rollout` | Ladder state; `advance`, `deploy_policy`, `kill` (passcode) |
| `GET /api/state` | Everything the console reads, in one call |
| `POST /api/call` | `{ orderId, phone }` places the Sarvam AI call for a real `ai_voice` order (passcode); the phone must match the order. `mode: "outbound"` with an `attemptId`, or `mode: "web"` with the reason |
| `GET/POST /api/demo-phone` | The presenter's phone. `POST { runId }` (controls unlocked; the number is fixed and capped) sends one real Sarvam call and one Twilio WhatsApp to `DEMO_PHONE`, once per run; `GET` returns both statuses with the number masked to its last 4 digits. Not counted in results |

Local state (orders, events, rollout) lives in `.data/store.json`, gitignored. It holds hashed identities only, never a phone number.

## Stack

Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind 4, Flagsmith (flags, Experimentation beta, Edge and Admin APIs).

## Layout

```
app/                  pages, API routes, Open Graph image, icon
components/           shell, tour, policy chart, console state (SimProvider)
lib/sim.ts            simulator draws, rates, costs, statistics (shared)
lib/policy.ts         policy generator (threshold, strategy comparison)
lib/trust.ts          the four trust checks
lib/flagsmith.ts      assignment (Edge API) and events
lib/flagsmith-admin.ts experiments, results, flag writes (Admin API)
lib/pipeline.ts       order and event rules
lib/simulate.ts       server simulator
lib/rollout.ts        rollout ladder, deploy, kill switch
lib/server-state.ts   console state rebuilt from recorded orders
lib/store.ts          local store
lib/demo-phone.ts     presenter's phone: real call + WhatsApp (lib/twilio.ts, lib/sarvam.ts)
BACKEND.md      brief for the backend build
```
