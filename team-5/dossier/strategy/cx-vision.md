# CX Vision: Health and Fitness App

**Course / team:** INF2573H / Vibe5  
**Prepared:** 2026-09-19  
**Status:** Draft synthesized from the team's brainstorming for discussion and user validation

## CX vision statement

> We want gym-goers to feel confident, supported, and empowered as they choose goals, plan workouts and meals, act on guidance, and review progress. AI helps them understand their options and adapt their plans, while users retain the final say over their goals, activities, data, and next steps.

## The four parts of our CX vision

The Week 2 slides define CX vision through feelings, key moments, locus of control, and interaction principles (PDF page 9). The table below applies that framework to our health and fitness concept.

| Part | Our proposed CX vision |
| --- | --- |
| **Feels like** | **Confident, supported, empowered.** Users understand how to begin, receive encouragement as their situation changes, and can make their own choices. |
| **Key moments** | Set a goal and describe current needs; review a first plan; begin a workout and understand the guidance; record exercise and food intake; review progress and adjust the next plan. |
| **Human always controls** | Personal goals; which information to provide; whether to accept, edit, reject, or undo AI plan changes; what activities to do or pause; and whether to share progress, join a challenge, or contact a professional. |
| **Principles** | Explain suggestions; make choices editable and reversible; reduce planning effort; encourage progress at the user's pace; help users build their own understanding. |

## How the brainstorming maps to the experience

The target audience comes from Brainstorming, section 3: people with fitness goals, including weekly gym-goers and people with basic fitness knowledge. The brainstorming also records uncertainty about starting, technique, and equipment, so the experience should support users when their confidence varies.

| Brainstorming result and source | Key moment | Desired feeling | Proposed interaction and user control |
| --- | --- | --- | --- |
| Users do not know how to start or which routine fits their situation. Problems 1 and 3 | Set a goal and review the first plan. | Confident | Offer a manageable starting point and explain its connection to the user's stated goals. Users can correct their inputs and accept, edit, or reject the plan before adopting it. |
| Meal preparation and training plans take time and involve multiple tools. Problem 5; app purpose | Prepare for the day and record activities. | Supported | Present workout and nutrition information together so the next step is easy to find. Users decide what to log and can correct their records. |
| Exercise technique and unfamiliar equipment create uncertainty. Problems 4 and 6 | Begin an exercise. | Confident | Explain the proposed exercise in clear language and let users choose an alternative or pause. If the avatar concept is explored, use it to aid understanding; a visualization alone does not establish that the user's form is correct. |
| Nutrition information and exercise trends are hard to track. Problems 7 and 8 | Log intake and review progress. | Empowered | Make recorded information and trends understandable and show which records a summary uses. Users can inspect and correct the underlying entries before deciding what to change. |
| AI chat, personalization, and historical suggestions could help users modify plans. Proposed features; value proposition | Adapt a plan when needs or circumstances change. | Empowered | Show the proposed change and the information behind it. Users approve the change, request another option, keep their current plan, or restore the previous version. |
| Motivation can decline; the team proposed streaks, rewards, and friendly competition. Problem 2; motivation ideas | Review progress and return after a break. | Supported | Recognize progress toward the user's own goals and make restarting approachable. Users can adjust their pace and choose whether to join social challenges. |

## Interaction principles for design decisions

These proposed rules translate the four parts into behavior the team can inspect in a sketch or prototype. They are not claims about implemented features or completed usability tests.

1. **Explain suggestions where users make decisions.** Show that a plan is AI-generated, summarize the user-provided information behind it, and make subsequent AI changes visible. A user should be able to explain why a suggestion appeared.
2. **Keep the user in charge of changes.** Let users accept, edit, or reject a proposed plan and undo an accepted change. A request for advice should produce a reviewable proposal before changing the user's active plan.
3. **Make the next step manageable.** Connect planning, workout guidance, and logging around the current task. Present enough information to act, with further explanation available when needed.
4. **Support the user's pace.** Use encouraging language and recognize progress toward self-chosen goals. Pausing, adjusting a plan, or returning after a break should remain straightforward; social comparison is optional.
5. **Build understanding through participation.** Let users inspect their records, correct inputs, compare options, and choose a next step. The desired outcome is greater ability to manage their own routines, rather than time spent in the app alone.

Principles 1 and 2 apply the transparency, rejection, and undo guidance on PDF page 10. Principle 5 also draws on the discussion of human benefit and capacity on PDF pages 34-35.

## Conditional features and decisions still open

- **Body scanning and avatars:** The brainstorming proposes these ideas, but their role and feasibility are unresolved. If explored, users should choose whether to use a scan and be able to use the core planning experience without one.
- **Professional connections:** If coaching or professional contact is included, the user initiates the connection and chooses what to share. The unfinished coaching-credit idea remains undefined; this vision does not specify a payment model.
- **Social features:** Challenges and sharing should support the user's own goals. Participation and what becomes visible to others remain user choices.

The core experience and optional extensions still need team prioritization. Acceptance controls, undo, explanations, optional participation, and the specific touchpoint sequence are design proposals developed here from the lecture framework; they were not all explicitly specified in the brainstorming board.

## Questions for future validation

- Can a target user understand the first suggested plan, explain why it was proposed, and change it without assistance?
- Can users identify what the AI changed and recover their previous plan?
- Does the combined planning and logging experience reduce effort compared with their current approach?
- Do progress feedback and rewards feel supportive when a user pauses or misses a session?
- Does the experience help users understand their options and make decisions for themselves?

These are proposed research questions, not findings or an agreed North Star metric.

## Sources

- Team brainstorming: Health and Fitness App, especially sections 2-7. This is the source of the audience, problems, and feature ideas.
- `INF2573H_Week02_Slides.pdf`, **PDF page 9, "CX vision"**: feelings, key moments, locus of control, and principles.
- Same slide deck, **PDF page 10, "CX Vision Example: GitHub Copilot"**: preserving human authorship, visible AI actions, and easy rejection or undo.
- Same slide deck, **PDF pages 34-35**: human benefit, transparency, and helping users retain and develop their own capacity.

Page references use the PDF's 1-based page order. The lecture PDF was supplied separately and is not stored in this repository. The vision and mappings above are a synthesis of these sources, not a quotation from the slides or evidence of validated user needs.
