# Handoff: context from the planning chat

Read this, then `AGENTS.md` and `BACKEND.md`. Deadline: **Sunday 29 Nov 2026, 20:00 IST** (submissions close). Hackathon: WeMakeDevs x Flagsmith "Toggle Wars". Tracks: Track 01 is the main entry. Track 02 (agent that proposes and applies the policy after human approval) is an optional add-on.

## Your job
Build the backend in the order in `BACKEND.md` section 7, testing each step against the live Flagsmith project using the keys in `.env.local`. Do not change the UI design. Skip stretch items (Sarvam call, Track 02 agent) until the definition-of-done list in `BACKEND.md` passes.

## Decisions already made
- **Idea:** PrepaidPilot. Experiment on COD-to-prepaid nudges (control, WhatsApp, AI voice call), measured in net rupees, not conversion. Output is a cart-value policy deployed as a second Flagsmith flag. Keep the cart-value threshold design.
- **Pitch point:** vendors quote conversion rates with no control group and ignore the discount paid to customers who would have accepted the parcel anyway. The control arm measures that.
- **SDK gap resolved:** experiment events live in `@flagsmith/flagsmith` 12.6.0. The REST endpoint, headers and payload are in `BACKEND.md` ("SDK gap: RESOLVED"), read from the package source. Add that package; `flagsmith` and `flagsmith-nodejs` have no experiment methods.

## Fixes to make first
1. **Money formula omits the incentive.** `net_saved_inr = 250 x converted - cost` ignores the Rs 30 discount given to every converted order. Change to `(250 - 30) x converted - cost`, in `lib/sim.ts` and the backend, and re-check the generated threshold (expected to move up, roughly Rs 1,050 to about Rs 1,150).
2. Describe Rs 250 as an *expected* loss per returned order (estimate), not a fixed fact.
3. WhatsApp cost: an offer message is a marketing message, not "utility". Marketing messages cost roughly Rs 0.70-0.80 each (vendor-reported). Keep the ranking but fix the label and note the assumption.

## Flagsmith facts to respect (from their docs)
- Experimentation is **beta**. Confirm it is enabled on the project before anything else.
- Metric types: occurrence, count, sum, mean of a numeric `value`. No derived metrics, no segmented breakdown on the results page. The cart-value cut is computed by our own code (`lib/policy.ts`), not by Flagsmith. Say so honestly in the demo.
- Event names are case-sensitive and must match the metric name exactly.
- Conversions count only after the identity's first exposure. Events older than 10 days or more than 24 h in the future are rejected.
- Only record an exposure when the flag is enabled and `experiment.inExperiment` is true.
- Whether experiment results can be read through an API is **not documented**. Check before building anything that depends on it (`GET /api/results` falls back to local counts with `source: "local"`).
- The Flagsmith CLI is a separate tool (`flagsmith flag update --segment`, `flag update --weight`, `--json --jq`); useful for the rollout step and the demo.

## Honesty rules (judges check these)
All traffic is simulated and labelled. Conversion rates are assumptions based on published benchmarks (COD RTO about 37.5% vs prepaid about 5.3% on ClickPost's FY26 network data; vendors claim 8-30% WhatsApp conversion). Never claim real brand savings. Never store or log raw phone numbers or secrets. Never commit `.env.local`.

## Demo video checklist (about 2.5 min)
Problem (one returned order) -> vendor claims have no control group -> orders streaming -> Flagsmith experiment results -> policy generated -> deploy via flag, no redeploy -> kill switch -> honesty line that rates come from published benchmarks.
