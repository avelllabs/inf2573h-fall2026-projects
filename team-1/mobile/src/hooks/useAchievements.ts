import { useMemo } from 'react';

import { Achievement, computeAchievements } from '@/lib/badges';
import { roommateStreak, weeklyGoal, weeklyMvp } from '@/lib/householdPlay';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';

export function useHouseholdPlay() {
  const events = useFridgeStore((s) => s.houseEvents);
  const household = useFridgeStore((s) => s.household);
  const me = useAuthStore((s) => s.session?.user.id ?? null);
  return useMemo(() => {
    const members = household?.members ?? [];
    const goal = weeklyGoal(events, members.length);
    const mvp = weeklyMvp(goal.byMember, members.length);
    const streaks = me
      ? members.filter((m) => m.userId !== me).map((m) => ({ member: m, days: roommateStreak(events, me, m.userId) }))
      : [];
    return { members, goal, mvp, streaks, me };
  }, [events, household, me]);
}

export function useAchievements(): Achievement[] {
  const log = useFridgeStore((s) => s.log);
  const questCompletions = useFridgeStore((s) => s.questCompletions);
  const streakDays = useFridgeStore((s) => s.progress?.streakDays ?? 0);
  const receiptAdds = useFridgeStore((s) => s.receiptAdds);
  const teamWeeks = useSettingsStore((s) => s.teamWeeks.length);
  return useMemo(
    () =>
      computeAchievements({
        now: new Date(),
        used: log.filter((l) => l.outcome === 'used').map((l) => ({ category: l.category, xp: l.xp ?? 0, at: new Date(l.decidedDate), daysLeft: l.daysLeft ?? null })),
        tossed: log.filter((l) => l.outcome === 'tossed').map((l) => ({ at: new Date(l.decidedDate) })),
        questCount: questCompletions.filter((q) => q.questId !== 'daily').length,
        streakDays,
        receiptAdds,
        teamWeeks,
      }),
    [log, questCompletions, streakDays, receiptAdds, teamWeeks]
  );
}
