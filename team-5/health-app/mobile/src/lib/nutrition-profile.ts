import type { NutritionAdviceInput } from '../../../shared/nutrition-advice';
import { answersFromProfile } from './onboarding-profile';
import type { WellnessProfile } from './wellness';

/** Reuse supplied onboarding details. Gender identity is not an equation sex;
 * training frequency is not the daily PAL category used by the EER formula. */
export function nutritionProfileDefaults(profile: Partial<WellnessProfile> | null) {
  const answers = answersFromProfile(profile);
  const bounded = (value: string, min: number, max: number) => /^\d+(?:\.\d+)?$/.test(value.trim()) && Number(value) >= min && Number(value) <= max ? value.trim() : '';
  const goal: NutritionAdviceInput['goal'] = ['build strength and fitness', 'build muscle'].includes(answers.goal) ? 'build_muscle'
    : ['lose weight gently', 'manage weight sustainably'].includes(answers.goal) ? 'manage_weight' : 'maintain';
  const preferences = [answers.diet && `Eating style: ${answers.diet}`, answers.dietary_details && `Requirements: ${answers.dietary_details}`, answers.food_allergies && `Allergies: ${answers.food_allergies}`, answers.intolerances && `Intolerances: ${answers.intolerances}`, answers.legacy_allergies && `Other restrictions: ${answers.legacy_allergies}`, answers.likes && `Likes: ${answers.likes}`, answers.dislikes && `Dislikes: ${answers.dislikes}`].filter(Boolean).join('; ').slice(0, 500);
  return { age: bounded(answers.age, 19, 100), height: bounded(answers.height_cm, 100, 250), weight: bounded(answers.weight_kg, 30, 350), goal, preferences, dailyMovement: answers.daily_movement };
}
