# Demo feedback review

**Recorded:** November 3, 2026. The meeting date was not supplied.

**Source:** User-supplied meeting notes. Proposals, reported technical details and assignments do not establish implementation or validation. The linked transcript was not independently reviewed.

## Demo feedback

- Busy users should not need to open the app; minimize friction and prioritize outside-app interactions through notifications, widgets and Dynamic Island.
- The UI is heading in a good direction but should better reflect the target audience. Offer two or three selectable skins as a proposed approach.
- The user group still needs narrowing. Candidates include busy people, college students and eco-conscious users. Students' concerns include money, time, low-effort cooking and meal planning. Eco-conscious concepts include gamification, a leaderboard and a community impact counter, like the cited LA cigarette counter example. The discussion leaned toward busy people or students, with cost savings as the clearest niche.

## Feature prioritization

- Notifications and Dynamic Island designs for different contexts, including grocery stores and home.
- Onboarding with skin previews and different skins across the app.
- Automatic inventory logging from fridge scans. Multi-angle photos were proposed to reduce false deletions when items are hidden; voice input was also raised as a potentially more accurate, lower-friction alternative. Options mentioned were ElevenLabs (described as free), Whisper and existing Gemini voice recognition. Avoid assuming that an item was used simply because it is absent from a photo.
- Recipe personalization.
- Cost linking, including grocery flyer integration and budget tracking. The notes report that Loblaw's launched a paid version and propose a free alternative; this comparison was not independently verified. A grocery-store notification could suggest recipes and purchases based on fridge contents.

## Development setup and ownership

- The team reported that the repository is open: small changes go directly to main and larger changes use a branch.
- Gemini Flash and Claude API keys were reported as already configured and shared.
- Junaid will add teammates to Supabase and PostHog after receiving their email addresses.
- Push notifications were reported to require an Apple Developer account. Dynamic Island and system events were reported as already working without one. The notes say one Apple Developer ID can create a team and invite up to 100 members; this and the reported UofT MAD Lab free account offer, thought likely defunct because it was last active in 2020, were not independently verified. Lala will investigate setup and own notifications.
- Junaid has a domain available if needed.
- Jacklyn will take on onboarding and skin customization, using existing XP settings as a base.

## Next steps

- Lala: resolve Apple Developer setup and own notifications.
- Junaid: add teammates to Supabase and PostHog once their email addresses are available.
- Each member: pick a prioritized feature, build it and push it to the repository, using the stated branch convention.
- Create a channel or thread to flag pushed features for teammate testing.
- Schedule more usability testing for the following week, after new features are built. The notes report that only one usability test had been done so far.
- The notes report no Thursday deliverable and a second essay deadline of November 19; the year and deadline have not been independently verified.

[Chat with meeting transcript](https://notes.granola.ai/t/a69e5d66-6940-436e-98da-4c7c5c479ebe)
