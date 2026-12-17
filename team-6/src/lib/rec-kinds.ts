/** Recommendation kinds, in a module with no imports so validation code can use it without cycles. */
export const REC_KINDS = [
  'prep',
  'capture',
  'event_capture',
  'reflect',
  'commitment',
  'follow_up',
  'practice',
  'intro',
  'reconnect',
  'skill',
  'ask',
  'new_role',
] as const;
