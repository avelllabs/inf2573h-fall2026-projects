# Strategy: Health and Fitness App

**Course / team:** INF2573H / Vibe5  
**Prepared:** 2026-09-21  
**Updated:** 2026-09-22  
**Status:** AI-assisted draft for author and team review; proposed choices, not agreed requirements or validated findings

## Strategic choice

We will focus on weekly gym-goers with basic fitness knowledge who need help adapting their routines to their daily condition and circumstances. We will compete through a simple experience that connects workout planning, activity records, and understandable adjustments, with basic nutrition support alongside it. Suggestions will consider the user's reported condition, recovery, and training history, while users control whether to adopt them. We will prioritize this experience before adding scanning, professional marketplaces, or complex social features.

## 1. Diagnosis — the real challenge

The team's brainstorming identifies uncertainty about choosing a suitable routine, substantial effort spent planning training and meals across multiple tools, difficulty reviewing progress, and declining motivation. Our working diagnosis is that these users struggle to turn a fitness goal into manageable daily decisions and use their experience to decide what to do next.

Adding every proposed feature would divide the team's effort across different problems. Our strategic challenge is to reduce the effort of planning and adjusting a routine while preserving the user's understanding and control. AI-generated advice alone does not establish that users will prefer our product.

This diagnosis is a synthesis of team notes. Interviews must establish which problems are frequent and important enough to influence product choice.

The proposed [product vision](product-vision.md) focuses on adapting training to how users feel and recover each day. This strategy treats that as the proposed lead use case, while retaining basic nutrition support from the existing brief and CX vision. PR #4 is still unmerged as of this update; the team needs to confirm this balance rather than treating it as an approved scope change.

## 2. Where to play — which users and which need

Our proposed initial segment is people who go to the gym at least once a week, have basic fitness knowledge, and want help coordinating workout and nutrition decisions. Within that group, we will prioritize people who already spend effort assembling plans, using separate tools, or improvising when their circumstances change. This behavioral focus is more useful for recruitment than an unsupported age cutoff.

We will focus on the repeated decisions before and after a workout: describing how the user feels and has recovered, reviewing today's plan, understanding the next action, recording what happened, and deciding whether the next plan needs adjustment. Feeling less recovered than expected, a shorter available session, unavailable equipment, or a missed workout can provide concrete prototype scenarios; these are proposed examples, not established interview findings.

The initial offering will retain workout planning, basic food and macronutrient suggestions, and simple exercise and food records, consistent with the project brief and CX vision. We will not initially optimize for advanced competitive athletes or users seeking clinical treatment plans.

## 3. How to win — why users would choose us

Our proposed basis for preference is **less planning effort with clear, user-controlled adaptation**. Three connected choices support it:

1. **Connect the daily decisions.** Bring the user's goal, workout plan, basic nutrition guidance, and check-in into one manageable flow. Use the same stated goals and records across these moments so users do not have to repeatedly reconstruct their situation.
2. **Make adjustments understandable and reversible.** Connect reported condition and recovery with training history when proposing changes to intensity, volume, or routine. Show what is changing and why, identify the records or constraints behind the suggestion, and explain how it affects the next plan. Users can accept, edit, or reject a proposal before it changes their active plan and undo an accepted change. This implements the CX vision's commitment to confidence and control.
3. **Support continued participation.** Keep recording lightweight, show progress toward self-chosen goals, and make returning after a missed session approachable. Simple recognition of completed habits can support the core experience; maintaining a streak must not become more important than following an appropriate routine.

These choices reinforce one another: focused planning reduces effort, useful records inform the next suggestion, and visible user control makes that suggestion easier to assess. We will test whether this combination earns preference over users' current approaches. It is a competitive hypothesis, not a claim that competitors lack these features or that we already have a defensible advantage.

## 4. What we won't do — the trade-offs

| Initial boundary | What we retain or prioritize | Why make this choice? |
| --- | --- | --- |
| Defer body scanning and personalized exercise avatars. | Clear exercise guidance and simple alternatives. | Test whether users can understand and act on guidance before investing in complex visualization. |
| Defer professional matching, bookings, and paid coaching credits. | Self-directed planning and review of suggestions. | Avoid introducing a separate service operation before validating the core planning need. |
| Defer social feeds, leaderboards, and complex reward systems. | Lightweight progress feedback and recognition of consistent habits. | Concentrate on the user's routine rather than building a social platform. |
| Defer photo or voice food recognition and extensive meal-planning tools. | Basic food and macronutrient suggestions with simple records. | Preserve the team's nutrition direction while limiting the first experience's scope. |
| Do not make open-ended chat the primary experience. | A visible daily plan, with focused AI assistance when it helps users understand or change it. | Prioritize reaching an actionable decision over producing more conversation. |

These are proposed first-stage exclusions, not permanent bans. An extension should be reconsidered when user evidence shows that it removes an important obstacle in the core experience and the team can support it within the project scope.

## How we will validate the strategy

First, ask target users to describe recent planning difficulties and show their current plans, tools, and workarounds. Then test a prototype covering the first plan, a change in circumstances, a check-in, and a proposed adjustment.

| Strategic assumption | Evidence to seek |
| --- | --- |
| Daily-condition adjustments address a meaningful training decision. | Ask about recent decisions to change a workout because of how the user felt or recovered; test whether a proposed adjustment and its explanation help them choose a next step. |
| Combining workout and basic nutrition planning reduces effort. | Compare planning time, task completion, and perceived effort with the participant's current approach. Check whether nutrition integration helps or adds work. |
| Explanations and controls help users assess changes. | Observe whether users can explain a suggestion, edit or reject it, and restore the previous plan without assistance. Acceptance alone is not evidence of trust. |
| The experience helps users continue their routine. | In a later trial, examine completion of user-selected activities and return after a missed session, alongside reasons for continuing or stopping. |

These are evaluation candidates to inform the team's North Star discussion, not an agreed North Star metric or measured results. If target users are satisfied with their existing approach, or combined planning adds effort, we should revise the segment or scope before expanding features.

## Sources and alignment

- Team brainstorming, sections 2–4 and 6–7: proposed purpose, audience, problems, and feature options.
- [CX Vision](cx-vision.md): confidence, support, empowerment, explanations, editable and reversible choices, and optional extensions.
- Project brief: proposed workout and nutrition support, check-ins, recommendation updates, and habit recognition.
- [Proposed Product Vision, PR #4 snapshot](product-vision.md): daily condition, recovery, training history, and user-controlled workout adjustments; unmerged when reviewed on 2026-09-22.
- FigJam Strategy reference: the four-part framework shown on the board—Diagnosis, Where to play, How to win, and What we won't do.

The segmentation, priorities, exclusions, and validation approach above are proposals developed from these sources. They do not change other contributors' documents. Team review is needed to reconcile these choices with the final product vision, positioning, and MVP scope. No current competitor capabilities or market-size claims are asserted here.
