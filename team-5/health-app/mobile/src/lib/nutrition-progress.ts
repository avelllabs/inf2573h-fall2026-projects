import type { NutritionTarget, NutritionTotals } from '../../../shared/nutrition';

export const NUTRITION_PROGRESS_METRICS = [
  { key: 'kcal', targetKey: 'kcal', label: 'Calories', zh: '热量', unit: 'kcal' },
  { key: 'proteinG', targetKey: 'protein_g', label: 'Protein', zh: '蛋白质', unit: 'g' },
  { key: 'carbsG', targetKey: 'carbs_g', label: 'Carbs', zh: '碳水', unit: 'g' },
  { key: 'fatG', targetKey: 'fat_g', label: 'Fat', zh: '脂肪', unit: 'g' },
] as const;

const amount = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

/** Only recorded intake contributes. A known subtotal is a lower bound, never a complete total. */
export function nutritionProgress(totals: NutritionTotals | null, target: NutritionTarget | null) {
  return NUTRITION_PROGRESS_METRICS.map(metric => {
    const recorded = totals && totals.entryCount > 0 ? amount(totals.known[metric.key]) : null;
    const goal = amount(target?.[metric.targetKey]);
    const partial = recorded !== null && Boolean(totals && (!totals.complete[metric.key] || totals.missingCounts[metric.key] > 0));
    const over = recorded !== null && goal !== null && recorded > goal;
    const overAmount = over ? Math.round((recorded! - goal!) * 100) / 100 : null;
    // A zero goal has no percentage denominator; an actual positive amount is still over it.
    const percent = recorded !== null && goal !== null && goal > 0 ? Math.min(100, recorded / goal * 100) : over ? 100 : null;
    return { ...metric, recorded, goal, partial, over, overAmount, percent };
  });
}
