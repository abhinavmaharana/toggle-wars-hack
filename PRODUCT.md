# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary: D2C founder or head of ops at an Indian brand, who must decide whether to ship or stop a COD-rescue tactic. End user: the Cash-on-Delivery shopper who receives a WhatsApp link or a Hindi call. Hackathon judges (WeMakeDevs x Flagsmith "Toggle Wars", Track 01) also see the product in a roughly 3 minute demo.

## Product Purpose
PrepaidPilot rescues COD orders by converting them to prepaid, and works out which nudge is worth its cost at each cart value. AI voice calls for COD are not new (ClickPost, SquadStack and others sell them); the product is the experiment that finds where a call pays for itself, and the policy it deploys. A returned COD order is an expected loss of about Rs 250 (estimate, not a fixed cost); a call costs about Rs 5.50 and a WhatsApp marketing message about Rs 0.75 (vendor-reported Rs 0.70-0.80; estimates). Every converted shopper receives a Rs 30 prepaid discount, which is subtracted from the savings. Success is net rupees saved, proven by experiment, not a guess.

## Positioning
Thesis, used verbatim everywhere: "The flag decides, the experiment proves, the rollout ships." Flagsmith is the core, used twice: (1) multivariate flag `cod_intervention` (control 34%, whatsapp 33%, ai_voice 33%) with the trait `cart_value_inr` and the metric `net_saved_inr`; (2) a second flag `prepaid_policy_threshold` that holds the generated cart-value threshold production reads. Also sticky identity, rollout ladder, kill switch.

## Capabilities and Constraints
Four pages: `/` landing, `/live` experiment console, `/shopper` phone view, `/trust` four-check Trust Panel. Next.js App Router, TypeScript, Tailwind. Rollout ladder: dark launch, allowlist, canary 5%, experiment, policy live plus 5% holdout. Flag is locked during the experiment. Kill switch returns everyone to `control` and clears the threshold. Undecided: final accent and typeface.

## Brand Commitments
Rupee-first, plain, confident copy; no jargon without a one-line explanation. No Flipkart internal names, code, configs or data.

## Evidence on Hand
No real customers, pricing or results. All traffic is simulated (seeded, public benchmark rates) and must be labelled "simulated". Market numbers are labelled estimates with assumptions.

## Product Principles
1. The rupee number is the hero.
2. Never present simulated data as real.
3. Flagsmith's role is visible, not hidden.
4. Motion only explains a change.

## Accessibility & Inclusion
Respect `prefers-reduced-motion`. Hindi content must render correctly.
