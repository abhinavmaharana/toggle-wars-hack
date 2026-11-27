# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary: D2C founder or head of ops at an Indian brand, who must decide whether to ship or stop a COD-rescue tactic. End user: the Cash-on-Delivery shopper who receives a WhatsApp link or a Hindi call. Hackathon judges (WeMakeDevs x Flagsmith "Toggle Wars", Track 01) also see the product in a roughly 3 minute demo.

## Product Purpose
PrepaidPilot rescues COD orders by converting them to prepaid. COD orders in India return (RTO) about 37.5% of the time versus about 5.3% for prepaid (ClickPost FY2026, estimate); a returned order costs about Rs 350. Success is a rupee figure, proven by experiment, not a guess.

## Positioning
Thesis, used verbatim everywhere: "The flag decides, the experiment proves, the rollout ships." Flagsmith is the core: multivariate flag `cod_rescue_action` (control 34%, whatsapp_link 33%, ai_call 33%), experiment metrics, sticky identity, rollout ladder, kill switch.

## Capabilities and Constraints
Four pages: `/` landing, `/live` experiment console, `/shopper` phone view, `/trust` four-check Trust Panel. Next.js App Router, TypeScript, Tailwind. Rollout ladder: dark launch, allowlist, canary 5%, experiment, winner 95% plus 5% holdout. Flag is locked during the experiment. Kill switch returns the flag to `control`. Undecided: final accent and typeface.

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
