# Forme dossier

How Team 5 decided what to build, how the system works, how it was tested and what could go wrong. The code is in [`../health-app/`](../health-app/); start with the [top-level README](../README.md).

## What the course asks for

| Item | Document |
| :-- | :-- |
| Strategy brief | [Strategy brief](strategy/strategy-brief.md), with the later [product strategy](strategy/product-strategy.md) |
| Opportunity tree | [Opportunity tree](opportunity-tree/opportunity-link-tree.md) |
| System map | [System map](system-map.md) |
| Spike and testing logs | [Spike logs](spike-logs.md) and [testing logs](testing-logs.md) |
| Eval results | [Evaluation results](eval-results.md) |
| Risk analysis | [Risk analysis](risk-analysis.md) |
| Service blueprint | [Service blueprint](service-blueprint.md) |

## Strategy

The [strategy brief](strategy/strategy-brief.md) is the one-page summary. It draws on these working documents:

- [Product vision](strategy/product-vision.md): who the app is for and what it should do for them.
- [Customer experience vision](strategy/cx-vision.md): how using it should feel.
- [Positioning](strategy/positioning.md): the alternatives people use today and why Forme is different.
- [Strategy and scope](strategy/strategy-and-scope.md): what the team chose to build first and what it left out.
- [North Star metrics](strategy/north-star-metrics.md): how success would be measured.
- [Product strategy](strategy/product-strategy.md): the updated strategy from mid-term, with the user group and evidence behind it.

The product was called Gym Buddy and then Form before the team settled on Forme, so the earlier documents use those names.

## Sketches and prototypes

| Prototype | What it is |
| :-- | :-- |
| [Sketch 0, Gym Buddy](prototypes/sketch-0-gym-buddy/) | A static mobile web demo. Open `index.html` in a browser. |
| [Sketch 1](../health-app/frontend/sketch-1/) | A clickable test of whether people understand and control a workout change the AI proposes. |
| [Onboarding usability prototype](prototypes/onboarding-usability-prototype/) | A Vite and React prototype of sign-up with timing analytics. Its AI step needs your own `GEMINI_API_KEY`; it contains no key. |
| [Reviewed design prototype](../health-app/frontend/forme-review-20261203/) | The approved design that the final app screens implement. |

## About these documents

The system map, service blueprint, risk analysis, spike logs, testing logs and evaluation results were written on 3 and 4 December 2026 for this submission. They were compiled from the team's records with AI assistance, and each one says so at the top. The records they cite (design, test, evaluation and release notes, and the team's work log) stay in the team repository and are not part of this zip; links point to code that is included.

Each document states the limits of its evidence. Nothing here claims clinical validation, production readiness or results from real users.
