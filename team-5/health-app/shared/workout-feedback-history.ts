import { findExercise } from './exercises.ts';
import { validateWorkoutFeedback, validateWorkoutFeedbackRecord, type WorkoutFeedback, type WorkoutFeedbackRecord } from './workout-feedback.ts';
import { completedLoadHistory, loadEquipmentIds, validateLoadMetadata, type CompletedLoad, type LoadHistorySession } from './workout-load.ts';

export type CoachWorkoutFeedback = Pick<WorkoutFeedbackRecord, 'sessionId' | 'exerciseRowId' | 'setId' | 'exerciseId' | 'catalogVersion' | 'feedback' | 'createdAt'> & {
  completedSet?: { kind: 'warmup' | 'working'; reps: number | null; weightKg: number | null; basis: string | null; equipmentId: string | null; equipmentInstance: string | null };
};
export type SavedWorkoutFeedback = {
  sessionId: string; sessionFinishedAt: string; exerciseRowId: string; exerciseId: string | null;
  catalogVersion: string | null; setId: string; feedback: WorkoutFeedback; completed: boolean;
};

/** Saved self-reports remain visible when a separate journal page is full. The timestamp belongs
 * to the session; it is never presented as the unknown moment when the user gave that feedback. */
export function projectSavedWorkoutFeedback(sessions: LoadHistorySession[], userId: string, now = Date.now()): SavedWorkoutFeedback[] {
  const result: SavedWorkoutFeedback[] = [], encoder = new TextEncoder();
  let bytes = 2;
  const recent = sessions.filter(session => session.user_id === userId && Number.isFinite(Date.parse(session.finished_at)) &&
    Date.parse(session.finished_at) <= now && Date.parse(session.finished_at) >= now - 90 * 86400000)
    .sort((a, b) => Date.parse(b.finished_at) - Date.parse(a.finished_at)).slice(0, 20);
  for (const session of recent) for (const exercise of session.exercises) {
    if (!exercise.id || (exercise.exerciseId === null ? exercise.catalogVersion !== null : !exercise.catalogVersion || !findExercise(exercise.exerciseId, exercise.catalogVersion))) continue;
    for (const set of exercise.sets) {
      if (!validateWorkoutFeedback(set.feedback)) continue;
      const row: SavedWorkoutFeedback = { sessionId: session.id, sessionFinishedAt: session.finished_at, exerciseRowId: exercise.id,
        exerciseId: exercise.exerciseId, catalogVersion: exercise.catalogVersion, setId: set.id, feedback: set.feedback, completed: set.completed };
      const size = encoder.encode(JSON.stringify(row)).length + (result.length ? 1 : 0);
      if (result.length >= 80 || bytes + size > 8000) return result;
      result.push(row); bytes += size;
    }
  }
  return result;
}

/** A journal is a report of experience, not proof of completing a set or of current medical status. */
export function recentWorkoutFeedback(records: unknown[], userId: string, now = Date.now()): WorkoutFeedbackRecord[] {
  const seen = new Set<string>();
  return records.filter((row): row is WorkoutFeedbackRecord => validateWorkoutFeedbackRecord(row) && row.userId === userId &&
    Date.parse(row.createdAt) <= now && Date.parse(row.createdAt) >= now - 90 * 86400000 &&
    (row.exerciseId === null || !!findExercise(row.exerciseId, row.catalogVersion!)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
      (b.createdAt.match(/\.(\d+)/)?.[1] ?? '').padEnd(9, '0').localeCompare((a.createdAt.match(/\.(\d+)/)?.[1] ?? '').padEnd(9, '0')))
    .filter(row => {
      const key = JSON.stringify([row.sessionId, row.exerciseRowId, row.setId]);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).slice(0, 100);
}

/** Attach only confirmed saved facts; interrupted or unsaved sets never acquire invented actual weights. */
export function projectWorkoutFeedback(records: WorkoutFeedbackRecord[], sessions: LoadHistorySession[], userId: string, maxBytes = 12000): CoachWorkoutFeedback[] {
  const result: CoachWorkoutFeedback[] = [], encoder = new TextEncoder();
  const budget = Number.isFinite(maxBytes) ? Math.min(12000, Math.max(0, Math.floor(maxBytes))) : 12000;
  let bytes = 2;
  for (const row of records.slice(0, 100)) {
    if (row.userId !== userId) continue;
    const { sessionId, exerciseRowId, setId, exerciseId, catalogVersion, feedback, createdAt } = row;
    const projected: CoachWorkoutFeedback = { sessionId, exerciseRowId, setId, exerciseId, catalogVersion, feedback, createdAt };
    const session = sessions.find(item => item.user_id === userId && item.id === sessionId);
    const exercise = session?.exercises.find(item => item.id === exerciseRowId && item.exerciseId === exerciseId && item.catalogVersion === catalogVersion);
    const set = exercise?.sets.find(item => item.id === setId);
    if (set?.completed && set.feedback === row.feedback && session && Date.parse(row.createdAt) <= Date.parse(session.finished_at)) {
      const entry = exerciseId && catalogVersion ? findExercise(exerciseId, catalogVersion) : undefined;
      const confirmed = validateLoadMetadata(set.load, set.weightKg) && set.load.source === 'user' && !!entry && loadEquipmentIds(entry).includes(set.load.equipmentId);
      projected.completedSet = { kind: set.kind, reps: set.reps, weightKg: confirmed ? set.weightKg : null,
        basis: confirmed ? set.load!.basis : null, equipmentId: confirmed ? set.load!.equipmentId : null, equipmentInstance: confirmed ? set.load!.equipmentInstance : null };
    }
    const size = encoder.encode(JSON.stringify(projected)).length + (result.length ? 1 : 0);
    if (bytes + size > budget) break;
    result.push(projected); bytes += size;
  }
  return result;
}

/** Reconcile separately saved feedback before reusing a weight. Never rewrite the immutable source session. */
export function feedbackAwareLoadHistory(sessions: LoadHistorySession[], records: WorkoutFeedbackRecord[], options: { userId: string; now?: number }): CompletedLoad[] {
  const feedback = recentWorkoutFeedback(records, options.userId, options.now);
  const now = options.now ?? Date.now();
  // The bounded journal can omit a report still present in an immutable session. Do not let an
  // older comfortable setting reappear merely because a newer negative report fell off that page.
  const savedReports = sessions.filter(session => session.user_id === options.userId && Number.isFinite(Date.parse(session.finished_at)) &&
    Date.parse(session.finished_at) <= now && Date.parse(session.finished_at) >= now - 90 * 86400000)
    .sort((a, b) => Date.parse(b.finished_at) - Date.parse(a.finished_at)).slice(0, 20)
    .flatMap(session => session.exercises.flatMap(exercise => exercise.sets.flatMap((set, index) =>
      ['too_light', 'too_heavy', 'pain'].includes(set.feedback ?? '') ? [{ session, exercise, set, index }] : [])));
  // Journal IDs alone cannot certify a value edited after feedback: never overlay positive ratings onto saved values.
  return completedLoadHistory(sessions, options).filter(load => !savedReports.some(report => {
    if (report.exercise.exerciseId !== load.exerciseId || report.exercise.catalogVersion !== load.catalogVersion) return false;
    if (report.session.id === load.sessionId) {
      if (report.set.feedback === 'pain') return true;
      // Only a later, explicitly comfortable working set in the same movement can supersede its
      // earlier light/heavy setting. Unknown feedback or an ambiguous duplicate row stays excluded.
      const position = report.exercise.sets.findIndex(set => set.id === load.setId);
      return !load.exerciseRowId || load.exerciseRowId !== report.exercise.id || load.feedback !== 'about_right' || position <= report.index;
    }
    if (Date.parse(report.session.finished_at) >= Date.parse(load.finishedAt)) return true;
    if (report.set.feedback === 'pain') {
      const session = sessions.find(item => item.id === load.sessionId && item.user_id === options.userId);
      return !session?.started_at || Date.parse(session.started_at) <= Date.parse(report.session.finished_at);
    }
    return false;
  }) && !feedback.some(row => {
    if (row.exerciseId !== load.exerciseId || row.catalogVersion !== load.catalogVersion || row.feedback === 'about_right') return false;
    if (row.sessionId === load.sessionId && row.setId === load.setId && (!load.exerciseRowId || row.exerciseRowId === load.exerciseRowId)) return true;
    // A separately reported difficult/painful/light set supersedes older defaults for that exercise.
    if (Date.parse(row.createdAt) >= Date.parse(load.finishedAt)) return true;
    // Pain during this session excludes its other sets too. A later session needs to start after that report.
    if (row.feedback === 'pain') {
      const session = sessions.find(item => item.id === load.sessionId && item.user_id === options.userId);
      return row.sessionId === load.sessionId || !session?.started_at || Date.parse(session.started_at) <= Date.parse(row.createdAt);
    }
    return false;
  }));
}
