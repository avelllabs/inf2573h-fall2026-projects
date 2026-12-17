Sorted Notes MVP — Feature Spec

INF2573 Team 6 · Coffee Chat App

>> Problem Statement
After a coffee chat, early-career professionals lose or fail to organize what they heard. Two independent interviews support this: "I forget what they told me... I don't always retain all the information" (Interview 1, 00:05:36) and "they're so messy because you're not focusing on the laptop" (Interview 2, 00:09:51). Both interviewees also ruled out visible AI capture during the chat itself (Interview 1: "I would never really pull out an AI note taker during the conversation"). Without a tool that organizes messy post-chat notes against what the person actually wanted to learn, insight from the conversation is lost and follow-up suffers.

>> User Story
As someone who just left a coffee chat, I want to paste my raw notes and see them sorted under the questions I wrote before the chat, so that I can tell what I learned, what's still open, and what to ask in my follow-up.

This is the single wired path for the MVP. Everything else in this spec exists to support it.

>>Goals
1. Users can tell, within seconds of pasting notes, which of their prep questions got answered and which didn't.
2. Capture happens only before or after the chat — never during it — matching the explicit constraint from Interview 1.
3. The sort is a proposal the user can correct, not a final judgment — any note can be moved to a different question or to "Not matched."
4. The loop (set questions → have the chat → paste notes → see them sorted → get next steps and a draft) is completable end to end in the MVP build.

>> Non-Goals (not building yet)
• Scores or skill percentages (e.g., "Goal clarity: 78%"). No evidence from either interview that anyone wants to be scored, and there's no way yet to show what a score is based on or let someone dispute it.
• NSA points / Networking Skill Advance tracking. This is the North Star metric's instrumentation layer (Phase 4). It depends on skill-progression evidence this interview round didn't produce — zero mentions in either interview. Premature to build before that's tested.
• LinkedIn integration (lookups, auto-add, messaging). Interview 2 explicitly rules out AI researching a contact for privacy reasons: "probably not asking for background on the person just because I feel like there's like privacy restrictions." Adding a person on LinkedIn is also large blast-radius (writes to a third-party system) and doesn't belong in an MVP with no send/write permissions yet.
• Auto-send (email or any message sent on the user's behalf). The follow-up email is a draft only. Sending as the user is a large-blast-radius action that needs a preview and an undo window before it's safe to build — not in scope now.
• Recording or transcribing during the chat. Directly contradicted by Interview 1: "it might be awkward to pull out a note, an AI note taker during a coffee chat... I would never really pull out an AI note taker." Capture is a before/after-the-chat action only.

>> MVP Screens
1. Home — Upcoming chats (read-only, from calendar), recent contacts, and an entry point into Prep for an upcoming chat.
2. Prep — User selects a goal for the chat and gets (or writes) a set of questions. These questions are what the Sorted view will later sort notes against.
3. Capture — User selects who they met and pastes a raw, messy brain-dump of notes from the chat. Nothing is captured automatically and nothing is captured live.
4. Sorted view — The core screen. Each prep question shows the notes matched to it, or "Not answered" if nothing matched. A "Not matched" section holds notes the system couldn't place. The user can move any note to a different question or to Not matched.
5. Next steps and draft — Action items extracted from the notes (as a checklist the user confirms), and a draft follow-up email the user can edit and copy. Nothing sends automatically.

>> Requirements

>> Must-Have (P0)
• Prep questions are stored per contact/chat so the Sorted view has something to sort against.
   ◦ Acceptance: every chat that goes through Prep has an associated question list visible in Capture and Sorted view.
• Pasted notes are split and proposed against prep questions.
    ◦ Acceptance: every pasted note appears under a question or under "Not matched."
• Every question shows its match status.
    ◦ Acceptance: each prep question is visibly labeled "Answered" or "Not answered" based on whether any note is sorted under it.
• The user can correct the proposed sort.
    ◦ Acceptance: any note can be reassigned to a different question or to "Not matched" and the screen updates to reflect the move.
• Action items are extracted from notes as a checklist.
    ◦ Acceptance: each distinct next-step mentioned in the notes appears as a separate, checkable action item.
• A follow-up draft is generated and never sent automatically.
    ◦ Acceptance: the draft is editable and copyable; no action in the MVP transmits it on the user's behalf.
• No capture UI is reachable during an active/live chat state.
    ◦ Acceptance: Capture is only reachable from Home or post-chat, never presented as something to open mid-conversation.

>> Nice-to-Have (P1)
• Visual indicator (e.g., a count) on Home showing how many prep questions are still unanswered for a recent chat.
• Ability to re-run the sort after editing notes without losing manual corrections already made.
Future Considerations (P2)
• Skill scoring and NSA tracking (Phase 4), once more interviews confirm anyone wants to see improvement over time.
• Contact memory across multiple chats with the same person (Phase 3).
• Any connector that writes to an external system (LinkedIn, email send).
"Done" — Testable Acceptance Criteria
• Every pasted note appears under a question or under "Not matched."
• Every prep question is labeled either "Answered" or "Not answered," and the label updates immediately if the user moves a note in or out.
• A user can move any note to a different question or to "Not matched" without reloading the screen.
• Every distinct action item mentioned in the pasted notes appears as its own checklist item in Next steps.
• The follow-up draft contains no send button and no automatic transmission — only copy/edit.
• No screen in the MVP displays a score, percentage, or NSA count.
• No screen in the MVP offers a LinkedIn lookup, LinkedIn add, or LinkedIn message action.
• Capture is never presented as an in-chat or during-chat action — it is only reachable from Home (upcoming/past chats) or directly after ending a chat.
Open Questions
• (Design) What happens when a user pastes notes before writing any prep questions? Does Sorted view show a single "Not matched" bucket for everything, or prompt them to add questions retroactively?
• (Research) C1 (the sorted-vs-summary test) is the one experiment that directly validates this screen. Status of that test should gate whether Sorted view ships as designed or needs revision — see c1-test-kit.md.
• (Product) Should the matcher be visible as "proposed" (e.g., a label saying "AI proposed this sort") so users understand it's not authoritative? The agency review flagged several screens where AI judgments weren't visibly sourced — this screen should not repeat that pattern.

>> Source Material
• north_star_framework.md — North Star, Inputs, Phases
• opportunity-tree-v2.md — Opportunity C (the branch this spec is built on) and experiment C1
• c1-test-kit.md — the test protocol for validating the sorted-notes approach
• mentra-agency-review.md — agency findings behind the non-goals (scores, NSA, auto-send)
• mentra_v2_mockup.html — the Sorted view ("by question") implementation referenced in Screens above