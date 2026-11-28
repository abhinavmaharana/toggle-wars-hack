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

- **All traffic is simulated** and labelled so. The frontend runs on a seeded in-browser simulator (`lib/sim.ts`, seed 1).
- Costs and savings are **estimates**: about ₹250 expected loss per returned COD order, about ₹0.75 per WhatsApp marketing message (vendor-reported ₹0.70-0.80; offer messages are marketing, not utility), ₹5.50 per AI call, and a ₹30 prepaid discount on every converted order. The assumption that the call converts better on larger carts is a simulation choice, not a measured result.
- The monthly figure assumes 10,000 COD orders a month.
- **Flagsmith is not connected yet.** The server pipeline (assignment, events, results, rollout, Sarvam Hindi call) is specified in [`BACKEND.md`](BACKEND.md). The policy maths in `lib/policy.ts` is the reference the backend must reuse.

## Run it

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

Environment variables (see `BACKEND.md`; never commit them):

| Variable | Purpose |
|---|---|
| `DEMO_PASSCODE` | Unlocks **Deploy policy** and **Kill switch** on a public deploy. Unset means read-only |
| `FLAGSMITH_ENVIRONMENT_KEY` | Client environment key (backend work) |
| `FLAGSMITH_SERVER_KEY` | Server key (backend work) |
| `FLAGSMITH_ADMIN_TOKEN` | Admin API token to write flags (backend work) |
| `SARVAM_API_KEY` | Sarvam AI voice agents (backend work) |
| `NEXT_PUBLIC_SITE_URL` | Public URL, used for the Open Graph image |

Put them in `.env.local`, which is gitignored.

```bash
npm run lint
npm run build
```

## Stack

Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind 4, Flagsmith (planned backend).

## Layout

```
app/            pages, Open Graph image, icon, passcode API
components/     shell, tour, policy chart, sim provider
lib/sim.ts      seeded simulator and statistics
lib/policy.ts   policy generator (threshold, strategy comparison)
lib/trust.ts    the four trust checks
BACKEND.md      brief for the backend build
```
