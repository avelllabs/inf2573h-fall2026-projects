/* Known weaknesses in the recommendation policy, each tied to the evidence that exposed it.
   None of these are fixed yet: they are documented first, then compared against human results.
   `proposal` is what we would change and why; it is not implemented. */
export type EvalDimension =
  'ranking' | 'grounding' | 'explanation' | 'timing' | 'restraint' | 'personalisation';

export type Gap = {
  id: string;
  dimension: EvalDimension;
  title: string;
  /** Where it shows: a robustness test name or a dataset scenario id. */
  evidence: string;
  finding: string;
  proposal: string;
  /** How sure we are this is a real product problem before human review. */
  confidence: 'confirmed by test' | 'hypothesis';
  /** Where it stands after the V3 policy revision. Kept as it was; V4 adds its own status. */
  status:
    | 'resolved in V3'
    | 'partly resolved in V3'
    | 'open'
    | 'open (investigated)'
    | 'hypothesis (unchanged)'
    | 'new in V3';
  /** What V3 did, or what the investigation found. */
  v3?: string;
  /** Where it stands after the V4 pass (temporal priority, grouping, event capture, exposure). */
  statusV4?: 'resolved in V4' | 'eval oracle corrected in V4' | 'new in V4' | 'unchanged in V4';
  v4?: string;
  /** V5 (final pass): what this item is now, in one of seven plain categories. */
  classification?: Classification;
  /** Why it has that label: the evidence that changed it, or why it remains open. */
  v5?: string;
};
export type Classification =
  | 'Resolved by policy'
  | 'Resolved by eval correction'
  | 'Known gap'
  | 'Future hypothesis'
  | 'Prototype / simulated'
  | 'Requires human validation'
  | 'External technical constraint';

export const GAPS: Gap[] = [
  {
    id: 'G1',
    dimension: 'personalisation',
    title: 'Goal does not reorder planned chats',
    evidence: 'robustness: "same user, different goal"',
    finding:
      'Prep gets goal fit = max(0.6, word overlap), so every planned chat scores at least 0.6 and two chats tie whatever the user is working toward.',
    proposal:
      'Drop the 0.6 floor and let goal fit come from overlap with the user’s own goal and focus, keeping timeliness as the main driver. A planned chat still surfaces; the floor only erased goal differences.',
    confidence: 'confirmed by test',
    status: 'partly resolved in V3',
    v3: 'Goal fit now reads the chat’s topic, the person’s role and context against the user’s goals, interests and focus, with light stemming, and has no floor. Same-urgency chats now follow the goal (probe G1). Created G13 and G14.',
    classification: 'Resolved by policy',
    v5: 'Goal fit has no floor (V3), and since V4 it orders items of the same urgency rather than competing with time. Probe G1: with a banking goal, the banking chat comes first.',
  },
  {
    id: 'G2',
    dimension: 'ranking',
    title: 'Two chats in the same week compete for one slot',
    evidence: 'robustness: "two chats in the same week both stay visible"',
    finding:
      'One-per-kind holds the second prep as same-kind, so a user with two chats this week sees only one.',
    proposal:
      'Allow two prep items when both chats fall within 48 hours, still inside the cap of three. Diversity should not hide a second time-bound commitment the user made.',
    confidence: 'confirmed by test',
    status: 'resolved in V3',
    v3: 'A second prep shows only when both chats are within 48 hours; if it lost its slot to something not time-bound it takes the lowest such slot (gate “displaced”). Cap stays 3. Tradeoff: a fresh reflection was displaced in the busy probe.',
    classification: 'Resolved by policy',
    v5: 'Two chats within 48 hours both show (V3); since V4 both sit in time tier 1–2 so no displacement step is needed.',
  },
  {
    id: 'G3',
    dimension: 'restraint',
    title: 'A chat that just happened goes silent',
    evidence:
      'robustness: "a planned chat that has just passed prompts capture"; boundary 0.6 days past',
    finding:
      'Prep stops 12 hours after the scheduled time and nothing replaces it, at the moment capture matters most.',
    proposal:
      'Add a "Did this happen? Capture it while it’s fresh" candidate for planned chats 0.5–3 days past with no notes. Grounded in the user’s own plan; one item, dismissible.',
    confidence: 'confirmed by test',
    status: 'resolved in V3',
    v3: 'New “Did your chat with X happen? Capture it while it’s fresh” for planned chats 0.5–3 days past with no notes. Window is a hypothesis with boundary tests.',
    classification: 'Resolved by policy',
    v5: 'Capture prompt 0.5–3 days after a planned chat (V3); since V4 the chat page also opens on Capture.',
  },
  {
    id: 'G4',
    dimension: 'explanation',
    title: 'Vague promises rank like specific ones',
    evidence: 'robustness: "a vague promise ranks below a specific one"',
    finding:
      '“I will follow up” scores the same as a promise with an object and a date, and is shown verbatim.',
    proposal:
      'Add a small effort/clarity penalty for promises with no object or date, and phrase the explanation as “You said you’d follow up with Jordan; want to make it specific?” No invented detail.',
    confidence: 'confirmed by test',
    status: 'resolved in V3',
    v3: 'Importance (commitment factor) unchanged; a low-confidence penalty lowers actionability. Title “You left yourself a follow-up”, the user’s words quoted, asks for the missing detail.',
    classification: 'Resolved by policy',
    v5: 'Vague promises keep their importance but are framed as needing detail (V3).',
  },
  {
    id: 'G5',
    dimension: 'grounding',
    title: 'Conflicting records are not reconciled',
    evidence:
      'robustness: "does not push a thank-you promise when the follow-up is already marked sent"; dataset s19',
    finding:
      'GRID pushes “send a thank-you note” although the follow-up for that conversation is marked sent. Each claim is grounded, but the combination asserts something the records contradict.',
    proposal:
      'Before showing a promise whose text matches a completed signal on the same conversation (follow-up sent), ask “Already done?” rather than nudging.',
    confidence: 'confirmed by test',
    status: 'resolved in V3',
    v3: 'A clear completion signal (follow-up marked sent with a real draft, promise is the thank-you note) suppresses it (gate “already-done”). A genuinely ambiguous promise is asked “Already done?”. No follow-up record, no signal.',
    classification: 'Resolved by policy',
    v5: 'Clear completion suppresses; ambiguous records ask “Already done?” (V3).',
  },
  {
    id: 'G6',
    dimension: 'restraint',
    title: 'Old promises vanish at 30 days instead of fading',
    evidence: 'boundary: promise 29.9 vs 30.1 days; dataset s15',
    finding:
      'A promise to a mentor drops from 100% eligible to gone in one hour. In s15 the user still owes their mentor an update and GRID says nothing.',
    proposal:
      'Replace the hard cut-off with decay plus a one-time “Still relevant?” check at 30 days, so the user decides whether to keep or close it.',
    confidence: 'confirmed by test',
    status: 'resolved in V3',
    v3: 'No cliff: full weight to 14 days, fades to 60. From 30 days a one-time “Still relevant?”; silence ends it (gate “stale-asked”); opening it reaffirms and restarts the clock. Created a duplicate mention with reconnect, fixed by the one-promise-one-mention rule.',
    classification: 'Resolved by policy',
    v5: 'No 30-day cliff: fade from 14 to 60 days and a one-time “Still relevant?” (V3).',
  },
  {
    id: 'G7',
    dimension: 'restraint',
    title: 'No candidate after an event where people were met',
    evidence: 'dataset s21 (career fair yesterday)',
    finding:
      'GRID stays quiet the day after a career fair with three new contacts; the candidate set has nothing for “just met people”.',
    proposal:
      'A single contextual prompt right after an event capture (not a later nudge): “Plan a chat with one person you met?”. Only when the user logged the event.',
    confidence: 'hypothesis',
    status: 'open (investigated)',
    v3: 'Reproducible: an event logged yesterday with new people yields no candidate at all. The gap is candidate generation, not ranking: a planned chat with someone met there is surfaced normally.',
    statusV4: 'resolved in V4',
    v4: 'One event-level prompt (“What stood out at <event>?”) for an event 0–3 days old with at least one person attached and nothing written (note under 40 characters, no reflection). Never one per person; claims nothing the user learned. Window and note length are hypotheses with boundary tests. s21 now agrees with the team label.',
    classification: 'Resolved by policy',
    v5: 'One event-level capture prompt (V4). Boundaries tested; whether people use it is unknown.',
  },
  {
    id: 'G8',
    dimension: 'personalisation',
    title: 'Hiding a suggestion does not teach GRID about that kind',
    evidence: 'dataset s07',
    finding: 'Dismissal is per item. A user who hid a follow-up nudge still gets the next one.',
    proposal:
      'Wait for human results. If reviewers mark it repetitive, lower novelty for a kind after two hides within 14 days, and say so in the explanation.',
    confidence: 'hypothesis',
    status: 'hypothesis (unchanged)',
    classification: 'Future hypothesis',
    v5: 'Reassessed in V5 and deliberately not changed: one Hide is item-level evidence, not a preference about a whole kind. Explicit mute controls already exist (Settings). Hypothesis for later: after repeated hides of one kind, ask “Show fewer follow-ups?” instead of learning it silently. Test: hiding one follow-up leaves another follow-up visible.',
  },
  {
    id: 'G9',
    dimension: 'ranking',
    title: 'Only one of several open promises is visible',
    evidence: 'dataset s11',
    finding: 'One-per-kind shows one of four promises with no hint that three more are open.',
    proposal: 'Keep the cap, add “+3 more open” linking to the list. Presentation, not ranking.',
    confidence: 'hypothesis',
    status: 'open (investigated)',
    v3: 'Reproducible: four eligible promises, one visible, no hint of the rest. Made worse by the G1 fix (see G13).',
    statusV4: 'resolved in V4',
    v4: 'One commitment recommendation; the other eligible open promises are listed under “N more open” with their own words, person, due date and evidence (gate “grouped”). Exact duplicates count once. Dataset: 5 promises previously hidden with no trace are now listed.',
    classification: 'Resolved by policy',
    v5: 'One commitment plus “N more open” with provenance (V4). Dataset: 5 → 0 promises hidden without trace.',
  },
  {
    id: 'G10',
    dimension: 'timing',
    title: 'A user-set rhythm always interrupts the day after',
    evidence: 'boundary: rhythm 30 vs 31 days',
    finding:
      'A reconnect with no open thread scores ~2.0 one day past the rhythm, so it always clears the quiet line immediately. The rhythm acts as a hard alarm, not a soft signal.',
    proposal:
      'Keep it in the on-demand list, not as an interruption (see engagement policy). Revisit the score only if reviewers call it mistimed.',
    confidence: 'hypothesis',
    status: 'hypothesis (unchanged)',
    classification: 'Resolved by policy',
    v5: 'V5: due on the day the user’s rhythm is reached (V3/V4: only from the next day, because a score crossed 1.8 then). Eligibility comes from that state, not the score; timeliness is relative to the user’s own cadence; one cycle per last contact; Hide retires the rhythm’s reminders; never an interruption. Boundary tests at 29/30/31 days.',
  },
  {
    id: 'G11',
    dimension: 'timing',
    title: 'The user’s own “try next” fades after about six days',
    evidence: 'boundary: try-next 5.5 vs 6.5 days',
    finding:
      'Without an upcoming chat, a reflection’s “try next time” drops below the quiet line around day 6. Defensible, but the number is a side effect of weights, not a decision.',
    proposal:
      'Leave as is; state it as a hypothesis in the presentation and let human timing scores decide.',
    confidence: 'hypothesis',
    status: 'open (investigated)',
    v3: 'Reproducible and incidental: unseen, the user’s own “try next time” clears the line until ~6 days; shown once (not ignored, not dismissed) the novelty term drops it below the line at 2 days. The fade comes from a generic weight, not a decision about this kind.',
    statusV4: 'unchanged in V4',
    v4: 'Policy unchanged, but the instrumentation fix matters here: novelty decays with “shown”, and Home previously counted a render as shown. Now only a real exposure counts, so an unseen “try next” no longer decays.',
    classification: 'Resolved by policy',
    v5: 'V5: a “try next time” is persistent intent. No decay, no novelty penalty. It stays until a later reflection records it done, the user hides it, or edits it out. It surfaces on Home only before a conversation in the next 7 days that is with the same person, about overlapping words, or (for the preset conversation skills) the next conversation at all; otherwise it waits (gate “waiting-for-moment”) and is listed on the chat prep page.',
  },
  {
    id: 'G12',
    dimension: 'personalisation',
    title: 'The stated goal barely changes what GRID shows',
    evidence:
      'scorecard: unrelated goal, interests and focus changed the output in 1 of 16 scenarios',
    finding:
      'Personalisation comes almost entirely from records (who, when, what was promised), not from what the user says they are working toward. Good for groundedness; weak for “growth through conversations”, because the goal rarely decides between candidates.',
    proposal:
      'Fix G1 first, then re-measure. If still low, let goal and focus break ties between same-urgency items and say so in “why” (“closest to your goal: …”). Do not let goal invent candidates.',
    confidence: 'confirmed by test',
    status: 'partly resolved in V3',
    v3: 'Unrelated-profile swap now changes output in 3/16 scenarios (V2: 1/16). Time-bound items still dominate, which is intended; the stated goal is still a weak signal.',
    statusV4: 'unchanged in V4',
    v4: 'Unrelated-profile swap: V3 3/16, V4 2/17. The one lost case (s24) was the G14 behaviour itself: V3 let goal fit put the practice point above tomorrow’s chat. Expected consequence of time-first ordering, not a new weakness.',
    classification: 'Requires human validation',
    v5: 'Previously “partly resolved”, which overstated it. The stated goal now orders same-urgency items, but changes only 2/17 outputs (V3: 3/16; the lost case was G14 itself). Whether goal should weigh more is a question for people, not for another weight change.',
  },
  {
    id: 'G13',
    dimension: 'ranking',
    title: 'An on-goal promise now outranks one with a deadline',
    evidence: 'robustness: G9 investigation; compare probe G9',
    finding:
      'After G1, two promises to an on-goal person (3.66) outrank an off-goal promise due this week (3.50). With one-per-kind, the deadline disappears. V2 showed the deadline.',
    proposal:
      'Let an explicit due date (today, tomorrow, this week) count as timeliness strong enough to beat goal fit, or show the due one alongside (“+2 more open”). Decide with G9, after human review.',
    confidence: 'confirmed by test',
    status: 'new in V3',
    statusV4: 'resolved in V4',
    v4: 'Due dates are read from due_at or plain phrases in due_hint (today, tomorrow, weekdays, this/next week), counted from when the promise was made. Primary promise: overdue, then due today, then due within 2 days; beyond that, score (goal fit) decides. Probes: an off-goal promise due tomorrow and an overdue one now lead over an on-goal undated one.',
    classification: 'Resolved by policy',
    v5: 'Deadlines decide the primary promise up to 2 days out; goal fit decides beyond (V4).',
  },
  {
    id: 'G14',
    dimension: 'ranking',
    title: 'Tomorrow’s chat can now appear second',
    evidence: 'compare: dataset s09, s24',
    finding:
      'Without the 0.6 floor, prep for tomorrow ranks below a promise (s09) or the practice point for that chat (s24). Both are still shown; only the order changed, but the Home card opens on the first item.',
    proposal:
      'Probably acceptable (in s24 the practice item is about that chat). If reviewers mark prep as mistimed, add an explicit “within 24 hours” timeliness boost rather than restoring the floor.',
    confidence: 'confirmed by test',
    status: 'new in V3',
    statusV4: 'resolved in V4',
    v4: 'Home order is now explicit attention tiers: 1 = overdue or due today, a chat within 1 day; 2 = due within 2 days, a chat within 2 days, a capture still fresh; 3 = everything else by score. Within tiers 1–2, nearest deadline first. Tomorrow’s chat leads s09 and s24 again; a promise due today leads a chat tomorrow.',
    classification: 'Resolved by policy',
    v5: 'Explicit attention tiers (V4). Tomorrow’s chat leads again; a promise due today leads a chat tomorrow.',
  },
  {
    id: 'G15',
    dimension: 'restraint',
    title: 'A clear completion now means silence where the team expected a prompt',
    evidence: 'dataset s19',
    finding:
      'The team’s pre-written expectation for s19 was “recommend”; V3 correctly suppresses the done thank-you and stays quiet. Restraint agreement stays 24/26 (s15 now agrees, s19 now disagrees).',
    proposal:
      'None. The expectation predates the G5 rule; report it as a disagreement with the team label, not a failure.',
    confidence: 'confirmed by test',
    status: 'new in V3',
    statusV4: 'eval oracle corrected in V4',
    v4: 'The frozen dataset label stays “recommend”; evals/oracle.ts records the correction to “quiet” with the reason (the label predates the G5 completion rule, which was adopted on its own merits). Reports show agreement with both. The policy was not changed.',
    classification: 'Resolved by eval correction',
    v5: 's19 corrected in evals/oracle.ts; the frozen label is kept and both agreements are reported (V4). The policy was not changed.',
  },
  {
    id: 'G16',
    dimension: 'ranking',
    title: 'Fresh captures can push an untimed reflection over the cap',
    evidence:
      'robustness: two imminent preps tradeoff; browser check with an event logged yesterday',
    finding:
      'Tier-2 items (a fresh chat or event capture, a chat within 2 days) are placed before tier-3 items, so with three time-bound items a fresh reflection or practice point is not shown. Same shape as the V3 G2 displacement.',
    proposal:
      'Accept for now: capture decays faster than reflection. Revisit if reviewers mark the missing reflection as a loss.',
    confidence: 'confirmed by test',
    status: 'open',
    statusV4: 'new in V4',
    classification: 'Known gap',
    v5: 'Accepted tradeoff: fresh captures outrank an untimed reflection under the cap of 3. Revisit with human results.',
  },
  {
    id: 'G17',
    dimension: 'timing',
    title: 'Only plain due phrases are understood',
    evidence: 'tests/attention.test.ts: “vague timing stays undated”',
    finding:
      'Dates like “Dec 3”, “in two weeks” or “end of the month” stay undated, so those promises get no urgency. “This week” is read leniently as Sunday.',
    proposal:
      'Prefer a date picker at capture (due_at) over parsing more phrases; never guess a date the user did not give.',
    confidence: 'hypothesis',
    status: 'open',
    statusV4: 'new in V4',
    classification: 'Known gap',
    v5: 'Only plain due phrases resolve. Next step: a date picker at capture rather than more parsing.',
  },
  {
    id: 'G18',
    dimension: 'restraint',
    title: 'What “shown” means is a heuristic',
    evidence: 'src/lib/exposure.ts; tests/exposure.test.ts; browser check',
    finding:
      'Shown = at least half on screen for 1 s, tab visible, once per tab session. Thresholds are not validated, two tabs count separately, and repeat suppression (3 showings) now takes three sessions, so items persist longer than in V3.',
    proposal:
      'Log real exposure data once events reach Supabase; tune the definition from it rather than by judgement.',
    confidence: 'hypothesis',
    status: 'open',
    statusV4: 'new in V4',
    classification: 'Known gap',
    v5: 'Exposure thresholds (50%, 1 s, per tab session) are judgement calls. Needs real exposure logs, which need the Supabase event table applied.',
  },
  {
    id: 'G19',
    dimension: 'personalisation',
    title: 'A specific intention only surfaces when words overlap',
    evidence: 'tests/intent.test.ts: “unrelated conversation”; evals/out/eval-final.md section 8',
    finding:
      'Relevance for a free-text “try next time” is the same person or shared words with the chat’s goal and the person’s role. A chat that is related in meaning but not in words is missed, and the intention waits. V3/V4 showed it before any chat at all.',
    proposal:
      'Keep it strict (do not invent relevance). Let the user attach an intention to a chat on the prep page, where all open intentions are already listed.',
    confidence: 'confirmed by test',
    status: 'open',
    classification: 'Known gap',
    v5: 'New in V5, created by the G11 fix: stricter than V3/V4 on purpose.',
  },
  {
    id: 'G20',
    dimension: 'restraint',
    title: 'Hiding a reconnect turns off that person’s rhythm reminders',
    evidence: 'tests/intent.test.ts: “Hide turns off this person’s reminders across cycles”',
    finding:
      'Hide on a reconnect retires the reminders for that person, not just this one. A user might expect “skip this time”, which Not now (7 days) covers.',
    proposal:
      'Check the wording with people: Hide may need to say “Stop reminders for Priya” on reconnect items.',
    confidence: 'hypothesis',
    status: 'open',
    classification: 'Requires human validation',
    v5: 'New in V5.',
  },
];
