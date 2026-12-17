import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FinishedWorkoutSession } from '../../../shared/workout';
import { localDate } from './journal-data';
import { loadWorkoutHistoryRange } from './workouts-api';
import { mergeMilestoneReceipts, selectWorkoutMilestones, type WorkoutMilestoneProgress } from './workout-milestones';

export type MilestoneLoadState = { progress: WorkoutMilestoneProgress | null; loading: boolean; error: boolean; retry: () => void };
/** Full saved history, not the latest-20 load suggestions. Account changes fence old requests. */
export function useWorkoutMilestones(owner: string | undefined, receipt?: FinishedWorkoutSession | null): MilestoneLoadState {
  const [history, setHistory] = useState<{ owner: string; rows: FinishedWorkoutSession[] } | null>(null);
  const [verified, setVerified] = useState<{ owner: string; rows: FinishedWorkoutSession[] } | null>(null);
  const [load, setLoad] = useState<{ owner: string; attempt: number; error: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    if (!owner || receipt?.user_id !== owner) return;
    // Each externally confirmed save must survive the next receipt. Deriving only
    // from the latest receipt would drop earlier saves until history is reloaded.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVerified(current => ({ owner, rows: mergeMilestoneReceipts(owner, current?.owner === owner ? current.rows : [], receipt) }));
  }, [owner, receipt]);
  useEffect(() => {
    const current = ++generation.current;
    if (!owner) return;
    void loadWorkoutHistoryRange('1900-01-01', localDate()).then(rows => {
      if (generation.current !== current) return;
      setHistory({ owner, rows: rows.filter(row => row.user_id === owner) });
      setLoad({ owner, attempt, error: false });
    }).catch(() => { if (generation.current === current) setLoad({ owner, attempt, error: true }); });
    return () => { generation.current += 1; };
  }, [owner, attempt]);
  const progress = useMemo(() => {
    if (!owner || history?.owner !== owner) return null;
    let rows = history.rows;
    if (verified?.owner === owner) for (const saved of verified.rows) rows = mergeMilestoneReceipts(owner, rows, saved);
    return selectWorkoutMilestones(mergeMilestoneReceipts(owner, rows, receipt), owner);
  }, [owner, history, verified, receipt]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  return { progress, loading: !!owner && (load?.owner !== owner || load.attempt !== attempt), error: !!load && load.owner === owner && load.attempt === attempt && load.error, retry };
}
