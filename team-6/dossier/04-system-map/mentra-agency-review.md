# Agency review — Mentra mockup (`Artifact-1.md`)

Method from Week 4: every AI action is one of **decides** (acts on its own judgement), **proposes** (user accepts or rejects), or **executes** (changes something outside the app). Anything that executes needs real oversight and a real undo. A gate with neither is **theatre** (marked red).

Blast radius: read-only = small, writes = medium, sends or publishes = large.

| # | Screen / feature | What the AI does | Level | Gate in the mockup | Verdict |
|---|---|---|---|---|---|
| 1 | Upcoming Chats | Shows chats from a calendar | reads | none shown | OK if read-only. Small blast radius. State which calendar it reads. |
| 2 | "What's your goal for this chat?" | User sets goal, AI helps phrase | proposes | user types goal | OK. |
| 3 | Tailored questions | Writes questions from contact role and goal | proposes | none shown | Add accept / edit / reject per question. Interview 2 writes their own first, so offer "improve mine". |
| 4 | Brain-dump notes → Key Insights | Summarizes the user's notes | proposes | none shown | Show which note sentence each insight came from. |
| 5 | "Google payments team is growing — APM opening expected next quarter" | Appears among insights | **decides** | none | **Red.** It reads like a fact about the outside world, not something from the user's notes. If it came from the model's own knowledge it must not sit under "Key Insights". Interview 2 also does not want AI researching people. |
| 6 | Action Items | Extracts next steps from notes | proposes | none shown | OK with a checkbox to confirm each. Interview 1 wants "next steps". |
| 7 | "Find and add Jake on LinkedIn" | Action item referring to a third party | proposes | user does it | Keep manual. Adding a person on LinkedIn would be large blast radius. |
| 8 | Draft Follow-Up | Writes an email as the user | proposes | "Draft" label | OK if it never auto-sends. Large blast radius if it sends later. |
| 9 | "Send thank-you email within 24 hours" | Reminder / tracking | proposes → possible executes | unclear | Decide now: reminder only. If a future version sends, require a preview and an undo window before it leaves. |
| 10 | Skill Progress: 78% / 62% / 71% | Scores the user | **decides** | none | **Red.** The user cannot see how a score was made or dispute it. Interviews gave no evidence anyone wants to be scored. Show the evidence behind each score and let the user hide scores. |
| 11 | NSA +1 awarded ("AI-assessed question depth improved") | Awards points | **decides** | none | **Red.** Same issue. It is also our North Star metric, so the AI is grading the number we are judged on. |
| 12 | Coach Insight | Tells user what to improve | proposes | none | OK, but phrase as a suggestion. "Close those before your next chat" reads like an instruction. |
| 13 | Contact memory ("Recent Contacts", later phases) | Stores details about third parties | writes | none | The contact never agreed to be recorded. Store only what the user typed, show it, and allow delete. Interview 1: "some people don't wouldn't like to be recorded with AI." |

## Findings

1. Almost everything is a proposal. The mockup is mostly in good shape on agency.
2. The three red items (5, 10, 11) are all places where the AI **decides**: an unsourced claim and two scores. These are also what the North Star depends on.
3. Nothing in the mockup executes yet. Keep it that way for the MVP. The first thing that would execute is sending email (item 8/9), and that needs a preview plus undo before it exists.
4. The mockup has no capture-during-chat feature, which matches the constraint from Interview 1.

## Proposed changes to the mockup
- Add accept / edit / reject on questions, insights and action items.
- Add "from your notes: …" under each insight. Remove anything that cannot cite a note.
- Replace scores with "what I noticed" plus evidence, and let the user turn scoring off.
- Label the draft "Draft only. Nothing is sent."
- Do not add LinkedIn or auto-send connectors in the MVP.
