export const plans = {
  free: {
    name: 'Starter',
    monthly: 0,
    yearly: 0,
    cycles: 3,
    people: 5,
    memory: 'Recent relationship context',
    features: [
      '3 prep + debrief cycles / month',
      '5 people',
      'Prep briefs and follow-up drafts',
      'Basic relationship memory',
      'Export your data, anytime',
    ],
  },
  pro: {
    name: 'Pro',
    monthly: 9,
    yearly: 79,
    cycles: Infinity,
    people: Infinity,
    memory: 'Full relationship memory',
    features: [
      'Unlimited chats and people',
      'Full relationship memory',
      'Progress coaching',
      'Follow-up reminders',
      'JSON and Markdown export',
    ],
  },
} as const;
export function canCreate(plan: 'free' | 'pro', kind: 'people' | 'cycles', count: number) {
  return count < plans[plan][kind];
}
export function monthlyCycles(chats: { created_at: string }[], now = new Date()) {
  return chats.filter((c) => c.created_at.slice(0, 7) === now.toISOString().slice(0, 7)).length;
}
