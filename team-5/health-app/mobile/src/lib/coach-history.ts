import type { CoachProposal, CoachResult, CoachTurn } from '../../../shared/coach';

type History = { turns: CoachTurn[]; proposals: CoachProposal[] };

// A successful server response remains usable even when the follow-up reads fail.
export function mergeCoachReceipt(current: History, response: CoachResult): History {
  const incoming = response.proposal;
  const proposals = incoming ? current.proposals.filter(item => item.id !== incoming.id).map(item =>
    incoming.status === 'pending' && item.status === 'pending' && item.created_at <= incoming.created_at
      ? { ...item, status: 'rejected' as const } : item
  ).concat(incoming).sort((a, b) => a.created_at.localeCompare(b.created_at)) : current.proposals;
  const turns = current.turns.filter(turn => turn.id !== response.turn.id).concat(response.turn)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  return { ...current, turns, proposals };
}
