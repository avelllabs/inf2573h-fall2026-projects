// Extract evidence from a user's notes without filling gaps or inventing commitments.
export const debriefPrompt =
  'Summarize only facts supported by the notes. Takeaways must be grounded in the notes. Action items must be explicit commitments, with me/them ownership, and null due_hint unless a deadline was written. Follow-up draft is copy-only and cannot promise unmentioned work. Relationship notes must avoid psychological inference.';
