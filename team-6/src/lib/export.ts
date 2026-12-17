import type { Workspace } from './types';
export function markdownExport(s: Workspace) {
  const lines = [
    '# Your Grid notebook',
    '',
    `Exported ${new Date().toISOString()}`,
    '',
    '## Your profile',
    JSON.stringify(s.profile, null, 2),
  ];
  for (const p of s.people) {
    lines.push(
      '',
      `## ${p.name}`,
      `${p.role} · ${p.company}`,
      `How you met: ${p.met}`,
      p.notes,
      '',
      '### Relationship memory',
      s.person_memory.find((m) => m.person_id === p.id)?.summary || 'No memory yet.',
    );
    for (const c of s.chats.filter((c) => c.person_id === p.id)) {
      lines.push(
        '',
        `### ${c.goal || 'Conversation'} — ${c.created_at}`,
        `Status: ${c.status}`,
        '',
        '#### Prep',
        c.prep_json ? JSON.stringify(c.prep_json, null, 2) : 'No prep.',
        '',
        '#### Your original notes',
        c.notes_raw,
        '',
        '#### Debrief',
        c.debrief_json ? JSON.stringify(c.debrief_json, null, 2) : 'Not debriefed.',
        '',
        '#### Reflections',
        JSON.stringify(s.chat_scores.find((r) => r.chat_id === c.id)?.scores || {}, null, 2),
      );
    }
    lines.push(
      '',
      '### Action items',
      ...s.action_items
        .filter((a) => a.person_id === p.id)
        .map(
          (a) =>
            `- [${a.done ? 'x' : ' '}] ${a.text} (${a.owner}; due: ${a.due_at || a.due_hint || 'not set'}; completed: ${a.completed_at || 'not yet'})`,
        ),
      '',
      '### Open loops',
      ...(s.person_memory.find((m) => m.person_id === p.id)?.open_loops || []).map((l) => `- ${l}`),
    );
  }
  lines.push('', '## Complete account data', '```json', JSON.stringify(s, null, 2), '```');
  return lines.join('\n');
}
