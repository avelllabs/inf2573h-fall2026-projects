# Opportunity Tree v2 — Interviews 1 and 2 combined

Follows the Week 3 synthesis worksheet. Rule: **no quote, no branch.** Anything without a quote is tagged `[assumption]` and is something to test.

Sources: `interviews/interview-1-opportunity-analysis.md` (Participant 1, interviewed by Suebin) and `interviews/interview-2-opportunity-analysis.md`. Both are second-hand analyses. Quotes below are copied from them, so **check each one against the transcript PDFs before citing.** Timestamps are per interview.

North Star (root): turn every coffee chat into an AI-coached learning experience that compounds over time (`north_star_framework.md`).

```
OUTCOME = North Star (held fixed)
│
├── OPP A: "I didn't really write anything down" (I1 00:01:00) /
│   "am I structuring questions properly" (I2 00:02:03)
│   Need: I prepare alone and am unsure my questions will get me what I want.
│   ├── S: "improve my question" on questions the user wrote
│   │   └── X: A1 (below)
│   └── S: goal prompt before the chat
│
├── OPP B: "I wasn't like so familiar with the UX terms" /
│   "not wanting to sound like such a noob" (I2 00:02:17, 00:02:27)
│   Need: I want to sound informed in a field I don't know yet.
│   ├── S: short primer on the person's field, pasted in by the user
│   └── S [assumption — no quote yet]: vocabulary list on the question screen
│
├── OPP C: "I forget what they told me" (I1 00:05:36) /
│   "they're so messy because you're not focusing on the laptop" (I2 00:09:51)
│   Need: I leave a chat with notes I can't use and details I lose.
│   Two interviews. Strongest branch.
│   ├── S: sort pasted notes under the user's own prep questions
│   │   └── X: C1 (below)  <- wired into the sketch
│   └── S: next-steps list, "having a next steps would be nice" (I1 00:05:44)
│
├── OPP D: "I think the pain point is staying connected." (I2 00:06:40) /
│   "what do I do like do I message them" (I2 00:06:46)
│   Need: I don't know whether or how to reach out after the chat.
│   I1 treats follow-up as routine (see tension 2).
│   ├── S: draft a message the user edits and sends
│   └── S: advice when there is no reply, "I didn't get a response." (I2 00:07:30)
│       └── X: D1 (below)
│
├── OPP E: "It would be nice to easily be paired with people who fit what you're
│   looking for in terms of your growth" (I1 00:07:26) /
│   "I had to do homework beforehand" (I1 00:07:09)
│   Need: finding the right person takes a lot of manual research.
│   One person. Outside the 4 Inputs. SCOPE DECISION needed.
│   └── S: matching by growth goal (this is a solution, not the need)
│
├── OPP F: "there was times where I felt like I didn't know how to end the
│   conversation or I felt rude almost." (I2 00:05:50)
│   Need: I don't know how to close a conversation without feeling rude.
│   Outside the North Star inputs.
│   └── S: closing line, last question, ask to stay in touch
│
└── OPP G [assumption — no quote yet]: I can see myself getting better at networking.
    └── nobody in either interview mentioned improving over time.
        └── X: G1 (below)

CONSTRAINTS (quoted, shape every branch)
  - "I would never really pull out an AI note taker during the conversation." (I1 00:08:42): capture before or after the chat only.
  - "probably not asking for background on the person just because I feel like there's like privacy restrictions." (I2 00:09:05): the user supplies the research; the app does not look people up.
  - "I think it's not a good practice to like ask people... to show them your work." (I1 01:44): no pushy features.
```

S = solution idea. X = experiment (assumption test). Opportunities are written as the person's need; solutions sit underneath.

## Experiments (assumption tests)

Format: *we believe / if we build / we will know because / we kill it if.*

| ID | Believe | Cheapest test | We will know because | Kill if |
|---|---|---|---|---|
| A1 | Users who write their own questions want help wording them | Give 3 people a pasted question and an "improve this" rewrite. Ask them to choose between original and rewrite. | They keep or edit the rewrite and say why | Most keep the original and say it already sounded right |
| C1 | Notes sorted under prep questions are more useful than a summary | Give 3 people the same messy notes twice: as a plain summary and sorted under their questions. Ask which they would use to follow up. | They pick the sorted version and name a question it showed as unanswered | They prefer the summary, or nobody has prep questions to sort under |
| D1 | The hard part of follow-up is starting, not remembering | In the next interview ask "tell me about the last time you followed up." Count how many describe hesitation vs forgetting. | Most describe hesitation | Most describe forgetting, or follow-up is routine for them |
| G1 | People want to see their networking skill improve | In the next interview ask "how did you decide the last chat went well or badly?" Listen for self-assessment. | They compare chats unprompted | Nobody compares chats. Drop Phase 4 and the NSA metric as written. |

C1 is the one run first. A1, D1 and G1 can ride along in the next interviews.


## Where the interviews agree and disagree

| Topic | Interview 1 | Interview 2 | Read |
|---|---|---|---|
| Notes after the chat | forgets, wants next steps | messy, wants themes | **Agree.** Supported by both people. |
| Prep | no written prep, loses questions mid-chat | writes own list, unsure of wording | Different problems, same screen. |
| Follow-up | routine, no pain stated | the main pain | **Disagree.** Needs more interviews. |
| Finding the person | strongest signal | "I look on LinkedIn", no pain | One person's need so far. |
| AI researching the person | not asked | explicit no (privacy) | Treat as a limit. |
| Skill progression | silent | silent | **No evidence at all** for our long-term differentiator. |

## Wire ONE path

Strongest quotes: Opp C (both interviews). **Change one thing in the build:** after the user pastes notes, show them sorted under the questions they wrote before the chat, with "not answered" marked. Everything else waits.

Built in `sketch-0/`.

Why this one: it is supported by two people, fits both capture constraints (after the chat only), and reuses the pre-chat questions the app already collects.

## What did we hear that we did not want to hear?

1. Neither person described the problem our North Star assumes: notes, contacts and follow-ups scattered across tools. Interview 2 says so directly.
2. Neither mentioned skill progression. Phase 4 and the NSA metric rest on an input with zero evidence.
3. The most excited answer in Interview 1 (finding people) is outside our scope, and Interview 2's top pain (ending the chat, staying connected) is not in our inputs either.
4. Both people dislike AI where the other person can see it or where their privacy is involved.

## Flagged risks

- Two interviews is below the 3 to 4 the protocol asks for. This tree is a first draft.
- Both second-hand analyses contain interviewer-led moments. Interview 2 already marks two as assumptions; the interviewer's AI suggestions (00:04:06, 00:06:08) were never confirmed by the participant.
- Check whether the NSA metric can be measured honestly: nobody has said what "better at networking" means to them.
