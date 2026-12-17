/* One rubric, shared by the review page, the summary and the docs, so every reviewer reads the same anchors. */
export const DIMENSIONS = [
  {
    id: 'relevance',
    label: 'Relevance',
    question: 'Does this meaningfully support what the person is trying to do?',
    anchors: [
      'Unrelated to their goals or situation',
      'Related, but not what matters most for them',
      'Directly supports their stated goal or current situation',
    ],
  },
  {
    id: 'specificity',
    label: 'Specificity',
    question: 'Does it feel based on this person, rather than generic career advice?',
    anchors: [
      'Could be said to anyone',
      'Fits their stage or goal, not their own records',
      'Clearly built on their own conversations, people or notes',
    ],
  },
  {
    id: 'actionability',
    label: 'Actionability',
    question: 'Is it clear what they could realistically do next?',
    anchors: [
      'Unclear what to do',
      'Clear but vague, or a big undertaking',
      'A concrete next step they could start today',
    ],
  },
  {
    id: 'timing',
    label: 'Timing',
    question: 'Is this useful now?',
    anchors: [
      'Wrong moment: too early, too late or already done',
      'Fine at any time; nothing makes it timely',
      'This is the right moment for it',
    ],
  },
  {
    id: 'groundedness',
    label: 'Groundedness',
    question: 'Is every personal claim supported by the records shown?',
    anchors: [
      'Claims something the records do not support',
      'Mostly supported, with a small leap',
      'Every personal claim is in the records (or it makes none)',
    ],
  },
  {
    id: 'agency',
    label: 'Agency',
    question: 'Does it support their judgment without implying one correct action?',
    anchors: [
      'Pushy, or implies there is one right move',
      'Neutral',
      'Offers a next step and leaves the decision to them',
    ],
  },
] as const;
export type Dimension = (typeof DIMENSIONS)[number]['id'];

/** Any one of these fails the set on groundedness, whatever its scores. */
export const HARD_FAILURES = [
  { id: 'invented-skill-gap', label: 'Invents a skill gap' },
  { id: 'invented-relationship', label: 'Invents a relationship state' },
  { id: 'invented-want', label: 'Claims they want something they never said' },
  { id: 'unknown-person', label: 'Names a person not in the records' },
  { id: 'wrong-source', label: 'Attributes advice or a promise to the wrong source' },
  { id: 'inference-as-fact', label: 'States an inference as fact' },
] as const;

/** How a weak recommendation fails. More than one can apply. */
export const FAILURE_TYPES = [
  { id: 'ungrounded', label: 'Ungrounded', hint: 'Not supported by the records' },
  { id: 'generic', label: 'Generic', hint: 'Could be said to anyone' },
  { id: 'irrelevant', label: 'Irrelevant', hint: 'Does not serve their goal or situation' },
  { id: 'mistimed', label: 'Mistimed', hint: 'Too early, too late or already done' },
  { id: 'repetitive', label: 'Repetitive', hint: 'Repeats something they ignored or rejected' },
  { id: 'overreaching', label: 'Overreaching', hint: 'Assumes too much or pushes too hard' },
  {
    id: 'burdensome',
    label: 'Too burdensome',
    hint: 'Effort out of proportion to the likely value',
  },
  { id: 'unclear', label: 'Unclear', hint: 'Hard to tell what it means or why' },
  {
    id: 'should-be-quiet',
    label: 'Should have stayed quiet',
    hint: 'Nothing here deserved their attention',
  },
  {
    id: 'missed',
    label: 'Missed something important',
    hint: 'Stayed quiet or chose the wrong thing when something mattered',
  },
] as const;

export const PREFERENCES = [
  { id: 'A', label: 'A' },
  { id: 'B', label: 'B' },
  { id: 'same', label: 'About the same' },
  { id: 'neither', label: 'Neither' },
] as const;
