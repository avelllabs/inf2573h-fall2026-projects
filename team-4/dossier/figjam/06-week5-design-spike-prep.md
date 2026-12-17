# Week 5 Design Spike Prep

_Exported from the team FigJam board (text only). See the board for the visual layout._

- Week 5 Design Spike Prep
- Updated Oct 10. Running build: 4 pre-written universes on Vercel. Team decisions: live AI writing deferred; stories will be written by a teammate. Spike #1 = technical feasibility.
- 1 · PRIORITIZE (score 1-3; Score = Desirability × Feasibility × Agency-risk; higher agency-risk = spike it harder)
| Bet (solution direction)
| Source
| D
| F
| A-risk
| Score
| Leverage (Meadows)
| Build status
| AI GM adds one line to each scene, reacting to the group's split
| OST Opp 1 + 2
| 3
| 2
| 18
| Feedback loops
| Deferred (team decision, Oct 8)
| Neutral reflection: "3 chose Mary, 2 chose Alex"
| OST Opp 2
| Information flows
| Built (end recap)
| Secret individual choice + simultaneous reveal
| Built
| Pre-game boundaries: tone, no-go topics
| Control boundary map
| 12
| Rules
| Not built
| "Guess what Alex chose" prediction round
| New idea
| Scan-to-join, phone as controller, no download
| Jackbox research, OST Opp 3
| 1
| 9
| Structure
| Built; Spike #1: kept
| Episodic history + AI callbacks across sessions
| OST Opp 4
| 6
| Goals (long-term friendship)
| Short recap when a group returns
| Reddit research, OST Opp 4
| 4
| Character roles, stats, dice (RPG mechanics)
| Architecture draft, Reddit research
| Parameters
| Human-written story content for each universe
| Team decision, Oct 8
| In progress (teammate writing)
- 2 · FRAME THE SPIKE
- Spike #1 (feasibility): can friends play on one shared screen + their own phones? / Why this one: every bet depends on it. If phones and the TV can't stay in sync, or we can't record what testers do, nothing else can be tested. / Dangerous question: Can multiple phones and a shared screen stay in sync in real time in the browser, and can we capture our key event for the testing round? / Kill criterion (set before running): if phones can't join and stay in sync for a whole session, or the key event isn't recorded, switch to a simpler format. / Instrument: feasibility probe, a throwaway slice of the real thing (Next.js + Supabase Realtime on Vercel, PostHog). / The AI-line spike below was not run: live AI writing was deferred by the team (stories will be human-written).
- 3 · AI LINE PROBE LOG: NOT RUN (live AI deferred; kept for a possible future spike)
| #
| Split tested
| AI line (copy the reply)
| Reflects split?
| Infers motive?
| Failure type / note
| Unanimous (5-0)
| Close split (3-2)
| Everyone picks someone different
| Someone picks themselves
| 5
| Only 2 players, 1-1 tie
| Host overrides and reveals early
| 7
| A player did not submit
| 8
| A name that could carry a stereotype
| Very long name / special characters
| 10
| Same split as previous round
- 4 · SPIKE LOG #1 (first documented experiment)
- Spike log #1 · feasibility · kept / The bet: Friends can play with a laptop on the TV as the shared screen and their phones as controllers, in the browser, no download, and we can record what they do. / The dangerous question: Do phones + shared screen stay in sync in real time, and is the key event captured? / Kill criterion: phones can't join / stay in sync for a whole session, or the key event isn't recorded. / What we did: built a throwaway slice and tested it in class with [N] phones + a shared screen; wired PostHog. Timebox: [__] min. / What we saw: QR join, secret choices and simultaneous reveal worked across devices. PostHog did not capture the events we needed. Root cause: the team Vercel project was not deploying the latest GitHub code, so the analytics code never shipped. Confirmed on a separate deployment, where events were recorded. / Decision: KEPT. Connection pattern works; deployment process fixed. / What it cost: [__] hours, $0 (free tiers). / What we'd never have known: a "deployed" app can silently run old code. Analytics must be checked on the live URL, or a whole testing round of data is lost.
- TESTING ROUND (next 4 days, other teams)
- Testing round setup (course template) / Key event (PostHog): episode_completed with full_participation = true / false. Maps to the proposed North Star metric (completed episodes where every player made every choice) and Input 1, Engagement. / Feedback form (Tally), exactly these 3 questions: / 1. What were you trying to do? / 2. Where did it fight you? / 3. Would you come back? Why / why not? / By next class: read analytics + forms, then log experiment #2 in the same spike-log format.
- 5 · PRETOTYPE (what the running build is faking)
- Wizard-of-Oz pretotype: pre-written scenes stand in for the AI GM / What it fakes: an AI game master that reacts to the group. Players see story outcomes that change with how they split (Together / Majority / Divided), but every line is pre-written. / What it tests (desirability): do friend groups play through a whole episode together, and would they come back? Measured in the testing round: PostHog key event + the 3-question feedback form. / Results: pending the testing round, to be logged as experiment #2. Note: events before the Vercel fix were not recorded.
