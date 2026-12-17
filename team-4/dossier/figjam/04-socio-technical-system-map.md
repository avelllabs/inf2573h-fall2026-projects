# Socio-Technical System Map

_Exported from the team FigJam board (text only). See the board for the visual layout._

- Socio-Technical System Map
- Where our AI-GM game lives: actors, data, AI components, feedback loops, harms. Planned build (nothing running yet): web app, TV shared screen + phone controllers.
- 4 OUTSIDE THE ROOM society & the long term
- 3 ORGANISATION
- 2 THE FRIEND GROUP our design boundary
- 1 THE PRODUCT
- Shared screen / TV via laptop: scene, reveal, story
- Game backend / rooms, turns, rules, validation
→ outcome + narration
- Phone controllers / private choice + optional reason
→ validated turn
- AI COMPONENTS (AI GM)
- Scenario / generator
- Consequence / & narration
→ choices + history
- Reflection / summary
- Memory & / callbacks
- DATA (database)
- Individual / choices
- Optional / reasons (text)
- Session history / & story events
- Group stats / (counts only)
- Realtime sync keeps the TV and phones updated; the database remembers the adventure.
- Host / creates room, sets tone
- Players / choose, discuss, react
→ reveal & story, then discussion
→ secret choice
- Quiet / non-gamer / player
- Our design team / prompts, rules, defaults
- AI model provider / external API
- Content & safety / settings
→ tone & no-go topics
- Friends not at / game night
- The friendships / over time
- Group norms about / teasing & judging
- FEEDBACK LOOPS
- R1  Shared-memory loop (reinforcing) / Fun round → play again → more shared history → better AI callbacks → more fun
- R2  Judgment loop (reinforcing, risk) / Reveal shows who chose differently → teasing → someone feels judged → hides their real choice → choices become less honest → friends learn less about each other
- B1  Comfort loop (balancing) / Discomfort → skip, opt out, or lower the intensity → comfort restored
- ARCHETYPES TO WATCH
- Shifting the Burden / AI prompts fix "nothing to talk about" now, but friends may come to need the AI to start a conversation. Our response: AI sets the scene, people do the talking.
- Limits to Growth / Novelty wears off: R1 stalls if scenarios start to feel repetitive.
- HARMS AND WHERE THEY SIT
- Ring 2 · Being singled out / Scenarios like "only one person controls the money" can expose who the group doesn't trust.
- Ring 1 → 2 · AI labels people / If the AI infers motives ("you chose X because…"), it can misread or stereotype friends.
- Ring 2 · Quiet players sidelined / Louder players dominate discussion; non-gamers disengage.
- Ring 1 · Private reasons exposed / Typed reasons shown on the TV or kept in history without consent.
- Ring 3 · Model content & data / The external model can produce biased or uncomfortable scenes; player text is sent to the provider.
- Ring 4 · Absent friends left out / Shared history and inside jokes can widen the gap with friends who weren't there.
- Our boundary (red line) / We design for the friend group in the session. Outside it we observe but do not design: the model provider's internals, friends who weren't there, and how the friendships change over time. Team to confirm.
