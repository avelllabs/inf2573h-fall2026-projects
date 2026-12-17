/** Presentation follows the user's visible task, never an inferred model reasoning stage. */
export function coachRequestActivity(message: string, focusKind?: string): 'food' | 'strength' | 'planning' | 'thinking' {
  const food = /\b(?:meals?|food|recipes?|nutrition|diet|calories?|macros?)\b|餐|饮食|食谱|菜谱|营养|热量|卡路里/i.test(message);
  const movement = /\b(?:workouts?|exercises?|training|strength|cardio|running|cycling|swimming)\b|运动|锻炼|训练|健身|跑步|骑行|游泳/i.test(message);
  if (food && movement) return 'planning';
  if (food) return 'food';
  if (movement) return 'strength';
  if (focusKind === 'meal') return 'food';
  if (focusKind === 'workout') return 'strength';
  return /\b(?:plans?|routines?|schedule)\b|计划|安排|规划/i.test(message) ? 'planning' : 'thinking';
}
