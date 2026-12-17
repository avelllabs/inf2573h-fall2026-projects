// Community milestones everyone works toward together. Rounder and further apart as FridgePal grows.
export const COMMUNITY_MILESTONES = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

export function communityMilestone(total: number): { reached: number | null; next: number; toGo: number; progress: number } {
  const next = COMMUNITY_MILESTONES.find((m) => m > total) ?? Math.ceil((total + 1) / 100000) * 100000;
  const reachedList = COMMUNITY_MILESTONES.filter((m) => m <= total);
  const reached = reachedList.length ? reachedList[reachedList.length - 1] : null;
  const from = reached ?? 0;
  return { reached, next, toGo: next - total, progress: (total - from) / (next - from) };
}
