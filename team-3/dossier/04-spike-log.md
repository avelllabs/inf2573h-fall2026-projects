# Spike log

Each bet we tested, what happened, and what we decided. A spike that kills a bet is a good result.

| Bet | What happened | Decision |
| :-- | :-- | :-- |
| A fake launch site (sidequest.rsvp) gets interest | Site and social accounts went up in week 5. They also got us Instagram and Ticketmaster API access. No interest numbers were recorded. | Kept |
| We can import real events instead of seed data | 7 sources in week 4, 17 by week 11, 3,528 listings. Eventbrite blocks cloud servers, so that import runs from a home machine. | Kept |
| Imports can run on a schedule in GitHub | Turned off in week 11. Imports run by hand, and a test fails if a workflow tries to run them. | Killed |
| AI can read each event's vibe | Tagged 27 of 30 test listings. The paid API path was removed; it now runs at the end of each import on the team's Claude Code plan. | Kept, changed |
| A bot inside the group chat | iMessage and Instagram don't allow bots in group chats. Replaced by one shared link. | Killed |
| A friendlier voice gets more plans accepted | Blind A/B test: 78% vs 63% of first-call picks accepted, but 10 of 17 kept the Friend voice (p = 0.63), and 12 of 17 kept the voice they heard first. Could be order, not voice. | Not proven |
| A natural AI voice beats the browser voice | ElevenLabs agent with a quiet fallback. Its key failed during the study, so testers heard the built-in voice. | Kept, with fallback |
| Places without tickets make better nights | Google Places added, with spending caps at 80% of the free allowance. | Kept |
| Phone-to-phone audio for friends apart | WebRTC for 2 to 6 phones; needs a TURN relay on some mobile networks. | Kept |
| Synthetic personas can stress-test plans | 16 personas in 7 crews: 62 of 84 picks broke a limit, showing which limits to build next. | Kept as an eval |
