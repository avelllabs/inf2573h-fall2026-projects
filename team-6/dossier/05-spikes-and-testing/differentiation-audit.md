# Differentiation audit

Test for every surface: does it serve *real conversations → retained context → reflection → follow-through → learning → better next conversation*? Or does it make GRID feel like another LinkedIn, a personal CRM, a networking tracker or a generic AI coach?

| Surface | Feels like | Decision | Why |
|---|---|---|---|
| Skills tiers that promise “recommended to N× more people”, “featured in Discover”, “shown to people looking for a mentor” | LinkedIn (visibility economy) | **Hidden** (`PRODUCT.profileReach = false`). Tier counts stay; reach labels and perks are not shown. | Rewards visibility rather than better conversations, and promises distribution GRID does not have. |
| Tier perk “Grid drafts outreach in your voice” | Automatic outreach | **Hidden** with the perks above. | Violates “AI supports judgment, never acts for the user”. |
| Discover tab in Connect (strangers, requests to connect) and the “people I might click with” setting | LinkedIn (social graph) | **Hidden** (`PRODUCT.discover = false`). | Building a graph of strangers is LinkedIn’s job; GRID starts from people the user has actually met. |
| Public profile card in Settings | LinkedIn (identity) | **Hidden** (`PRODUCT.publicProfile = false`). | Professional identity already lives on LinkedIn. |
| Learn page tagline “Practise, earn Skills, reach further.” | Gamified networking | **Reworded**: “Practise the conversations ahead, and see what your past ones taught you.” | Learning is the point, not reach. |
| Grid Insights follow-up-rate slide and weekly challenge | Networking tracker, streaks | **Removed earlier** (Insights now show recommender output only). | Metrics about networking volume are not growth. |
| Network map on Home and Connect | Networking tracker | **Kept, flagged.** | Useful as memory of who connected to whom; should stay secondary to conversations. Revisit if reviewers call it decoration. |
| “In motion” list (Upcoming, Follow up, In progress, Waiting on a reply) | CRM pipeline | **Kept, flagged.** | It is the follow-through step of the loop; language like “waiting on a reply” leans pipeline. Candidate for rewording, not removal. |
| “Off Grid / gone quiet” | CRM, relationship judgment | **Already limited**: recommendations only use rhythms the user set, and never judge a relationship. | Relationship memory supports the loop; it is not the product. |
| Record a win / Make an intro quick actions | CRM activity logging | **Kept.** | Light; they feed retained context. |
| Landing page tier table and “turns every skill you practise into reach” | LinkedIn | **Not changed in this pass** (marketing page). | Should be rewritten to match the flags above before any public demo. |

All hidden surfaces keep their code. Turning a flag back on is a product decision the team can make deliberately.
