# Submission answers (paste into the form)

## Part 1: Project details

**Project title**
PrepaidPilot

**Tracks**
- [x] [Track 1] Test Something Real

**Demo video** (under 3 min, YouTube or Loom)
TODO: paste your link after recording.

**GitHub repository**
https://github.com/abhinavmaharana/toggle-wars-hack

**Live demo or deployment**
TODO: paste the Vercel URL if deployed, otherwise leave blank.

**What did you build, and what problem does it solve?**
PrepaidPilot is an experiment console for Indian D2C brands that lose money on Cash-on-Delivery returns (RTO). AI voice calls to convert COD orders to prepaid already exist, so we built the part that is missing: knowing when a call pays for itself. A Flagsmith multivariate flag (`cod_intervention`) splits COD shoppers across control, a WhatsApp message and an AI voice call. The metric is `net_saved_inr` per order: the return cost avoided minus what the nudge cost. From that data we fit a policy ("AI call for carts of about ₹1,050 and above, WhatsApp below") and ship it through a second flag, `prepaid_policy_threshold`, with a 5% holdout and a kill switch. A Trust panel runs four checks (arm sizes match the split, same shopper same arm, exposure before sale, cancellations within limit) so a result can be rejected when it should not be believed. Ops and growth teams at COD-heavy brands would use it. The demo runs on a seeded simulator, and all costs and savings are labelled estimates.

**Which parts of Flagsmith did you use?**
- [x] Feature flags
- [x] Experimentation (A/B tests)
- [x] Remote config
- [ ] Segments
- [ ] Flagsmith CLI
- [ ] Flagsmith API
- [ ] Flagsmith MCP server
- [ ] Self-hosted Flagsmith
- [x] Flagsmith Cloud

Note: tick only what is actually wired up when you submit. The frontend currently runs on a simulator and the real pipeline is specified in BACKEND.md. Untick any box that is not true yet.

## Part 2: Track details

**[Track 1] Walk us through your experiment**
Hypothesis: an AI voice call converts COD orders to prepaid better as cart value rises, while a WhatsApp message works about equally at every cart value but costs about 46 times less. So neither is best everywhere, and the right choice depends on cart value.

Variants behind the flag `cod_intervention`: `control`, `whatsapp`, `ai_voice` (the AI arm carries remote config such as offer amount and language). Traffic is split 34/33/33. Assignment is sticky, a hash of the shopper's identity, so a shopper never changes arm.

Metric: primary `net_saved_inr` per order (₹250 return cost avoided on a conversion, minus ₹0.12 for WhatsApp or ₹5.50 for a call). Supporting events: `order_converted`, `order_cancelled`, `intervention_cost_inr`. Guardrail: cancellation rate under 3%. Cart value is sent as a trait so results can be cut by basket size.

Results (simulated traffic, 6,000 orders, fixed seed): the AI call overtakes WhatsApp at roughly ₹1,050 to ₹1,100. A policy of AI above that and WhatsApp below beats always-WhatsApp and always-AI. The policy is deployed by writing the threshold to `prepaid_policy_threshold`, with no redeploy. These numbers come from a simulator with stated assumptions, not real shoppers.

**[Track 1] Experiment results (screenshots)**
Upload: the Live console policy chart, the strategy comparison bars, and the Trust panel.

**[Track 2], [Track 3], [Track 4] questions and token count**
Leave blank. You did not enter those tracks.

## Part 3: Feedback

**What did you like about Flagsmith, and what would you improve?**
Liked: multivariate flags with per-variant values mapped neatly onto our three arms, and one tool covering flags, remote config and rollout. A second flag holding a numeric threshold was a clean way to ship a generated policy without a redeploy.

Improve: the docs describe experiment helpers and an events API, but the npm packages we checked did not expose them, so we could not tell which calls were real and had to document a gap in our backend plan. A single end-to-end example of "flag, exposure event, conversion event, result" with the exact SDK calls would have saved us the most time. (Confirm this still matches what you found before submitting.)
