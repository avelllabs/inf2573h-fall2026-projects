import { findExercise } from '../../../shared/exercises';
import { validateWorkoutSet, type FinishedWorkoutSession } from '../../../shared/workout';

export const workoutMilestones = [
  { id: 'first_session', name: 'First session', goal: 1, metric: 'sessions' },
  { id: 'squat_30', name: 'Squat starter', goal: 30, metric: 'squats' },
  { id: 'squat_50', name: 'Finding rhythm', goal: 50, metric: 'squats' },
  { id: 'squat_100', name: 'Growing stronger', goal: 100, metric: 'squats' },
  { id: 'session_3', name: 'Back again', goal: 3, metric: 'sessions' },
  { id: 'session_5', name: 'Making room', goal: 5, metric: 'sessions' },
  { id: 'session_10', name: 'A familiar rhythm', goal: 10, metric: 'sessions' },
  { id: 'movement_3', name: 'New paths', goal: 3, metric: 'distinctMovements' },
  { id: 'movement_6', name: 'Room to explore', goal: 6, metric: 'distinctMovements' },
  { id: 'sets_10', name: 'Small steps', goal: 10, metric: 'workingSets' },
  { id: 'sets_25', name: 'Building practice', goal: 25, metric: 'workingSets' },
  { id: 'sets_50', name: 'A growing collection', goal: 50, metric: 'workingSets' },
  { id: 'session_20', name: 'A little light', goal: 20, metric: 'sessions' },
  { id: 'session_30', name: 'Time for yourself', goal: 30, metric: 'sessions' },
  { id: 'session_50', name: 'Coming full circle', goal: 50, metric: 'sessions' },
  { id: 'session_100', name: 'Your own orbit', goal: 100, metric: 'sessions' },
  { id: 'squat_200', name: 'Steady ground', goal: 200, metric: 'squats' },
  { id: 'squat_300', name: 'Taking root', goal: 300, metric: 'squats' },
  { id: 'squat_500', name: 'A wider view', goal: 500, metric: 'squats' },
  { id: 'squat_750', name: 'Layers of practice', goal: 750, metric: 'squats' },
  { id: 'squat_1000', name: 'A quiet horizon', goal: 1000, metric: 'squats' },
  { id: 'movement_10', name: 'Different directions', goal: 10, metric: 'distinctMovements' },
  { id: 'movement_15', name: 'Open water', goal: 15, metric: 'distinctMovements' },
  { id: 'movement_20', name: 'Connecting stars', goal: 20, metric: 'distinctMovements' },
  { id: 'movement_30', name: 'A world of movement', goal: 30, metric: 'distinctMovements' },
  { id: 'sets_75', name: 'Piece by piece', goal: 75, metric: 'workingSets' },
  { id: 'sets_100', name: 'A bridge forward', goal: 100, metric: 'workingSets' },
  { id: 'sets_150', name: 'Woven together', goal: 150, metric: 'workingSets' },
  { id: 'sets_250', name: 'Built with care', goal: 250, metric: 'workingSets' },
  { id: 'sets_500', name: 'A place to grow', goal: 500, metric: 'workingSets' },
] as const;
export type WorkoutMilestone = typeof workoutMilestones[number];
export type EarnedMilestone = WorkoutMilestone & { earnedAt: string | null };
export type WorkoutMilestoneProgress = { squatReps: number; sessions: number; workingSets: number; distinctMovements: number; badges: EarnedMilestone[]; next: EarnedMilestone | null };
export const milestoneSeries = { sessions: 'Showing up', squats: 'Squat practice', distinctMovements: 'Exploration', workingSets: 'Working sets' } as const;
export const milestoneUnit = { sessions: 'saved workouts', squats: 'squat reps', distinctMovements: 'different movements', workingSets: 'working sets' } as const;
export function milestoneValue(badge: WorkoutMilestone, progress: WorkoutMilestoneProgress | null | undefined) {
  return progress ? badge.metric === 'squats' ? progress.squatReps : progress[badge.metric] : 0;
}

/** Read-only projection of immutable saved receipts; never grants points or changes records. */
export function selectWorkoutMilestones(history: readonly FinishedWorkoutSession[], owner: string, now = Date.now()): WorkoutMilestoneProgress {
  const progress: WorkoutMilestoneProgress = { squatReps: 0, sessions: 0, workingSets: 0, distinctMovements: 0, badges: workoutMilestones.map(badge => ({ ...badge, earnedAt: null })), next: null };
  if (!owner) { progress.next = progress.badges[1]; return progress; }
  const seenSessions = new Set<string>();
  const completedMovements = new Set<string>();
  const rows = history.filter(row => row && row.user_id === owner && typeof row.id === 'string' && row.id.length > 0 && row.activity_id === row.id
    && Number.isFinite(Date.parse(row.started_at)) && Number.isFinite(Date.parse(row.finished_at)) && Number.isFinite(Date.parse(row.created_at))
    && Date.parse(row.started_at) <= Date.parse(row.finished_at) && Date.parse(row.finished_at) <= now && Date.parse(row.created_at) <= now && Array.isArray(row.exercises))
    .slice().sort((a, b) => Date.parse(a.finished_at) - Date.parse(b.finished_at) || a.id.localeCompare(b.id));
  for (const session of rows) {
    if (seenSessions.has(session.id)) continue;
    seenSessions.add(session.id);
    let completed = false;
    const seenRows = new Set<string>();
    for (const exercise of session.exercises) {
      if (!exercise || typeof exercise.id !== 'string' || seenRows.has(exercise.id) || !Array.isArray(exercise.sets)) continue;
      seenRows.add(exercise.id);
      const catalog = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
      const squat = catalog?.movementPattern === 'squat' && exercise.trainingMode === catalog.trainingMode;
      const seenSets = new Set<string>();
      for (const set of exercise.sets) {
        if (!validateWorkoutSet(set) || seenSets.has(set.id)) continue;
        seenSets.add(set.id);
        if (!set.completed || set.kind !== 'working') continue;
        completed = true;
        progress.workingSets += 1;
        if (catalog && exercise.trainingMode === catalog.trainingMode) completedMovements.add(catalog.id);
        if (squat && set.reps !== null) progress.squatReps += set.reps;
      }
    }
    if (completed) progress.sessions += 1;
    progress.distinctMovements = completedMovements.size;
    for (const badge of progress.badges) {
      if (badge.earnedAt === null && milestoneValue(badge, progress) >= badge.goal) badge.earnedAt = session.finished_at;
    }
  }
  progress.next = progress.badges.find(badge => badge.metric === 'squats' && !badge.earnedAt) ?? null;
  return progress;
}

/** A confirmed new receipt survives an older in-flight history response. */
export function mergeMilestoneReceipts(owner: string, history: readonly FinishedWorkoutSession[], receipt?: FinishedWorkoutSession | null) {
  return receipt?.user_id === owner ? [receipt, ...history.filter(row => row.id !== receipt.id)] : [...history];
}
