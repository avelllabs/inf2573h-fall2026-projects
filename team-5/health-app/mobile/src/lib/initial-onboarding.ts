import { HEALTH_PRIVACY_VERSION } from '../../../shared/health-privacy';
import { answersFromProfile, stepSummary, validateAnswers, type AnswerKey, type OnboardingAnswers, type OnboardingStep } from './onboarding-profile';
import type { OnboardingDraft } from './onboarding-draft';

type InitialQuestion = { id: OnboardingStep; chapter: number; title: string; review: string; fields: readonly AnswerKey[] };
/** Complete initial scope for stable-ID restoration. Only the relevant single-
 * question cards are shown; the legacy food/sleep deck is not reintroduced. */
export const initialOnboardingSteps: readonly InitialQuestion[] = [
  { id: 'goal', chapter: 0, title: 'What are you working toward?', review: 'Your goal', fields: ['goal'] },
  { id: 'experience', chapter: 1, title: 'How familiar is training?', review: 'Training experience', fields: ['training'] },
  { id: 'age', chapter: 0, title: 'How old are you?', review: 'Age', fields: ['age'] },
  { id: 'gender', chapter: 0, title: 'How do you describe your gender?', review: 'Gender', fields: ['gender'] },
  { id: 'gender_detail', chapter: 0, title: 'How would you describe it?', review: 'Gender description', fields: ['gender_detail'] },
  { id: 'height', chapter: 0, title: 'How tall are you?', review: 'Height', fields: ['height_cm'] },
  { id: 'weight', chapter: 0, title: 'What is your current weight?', review: 'Weight', fields: ['weight_kg'] },
  { id: 'health', chapter: 1, title: 'What should we work around?', review: 'Movement considerations', fields: ['physical_state'] },
  { id: 'injury_area', chapter: 1, title: 'Where should we take care?', review: 'Pain or injury area', fields: ['injury_area'] },
  { id: 'injury_stage', chapter: 1, title: 'How is it feeling now?', review: 'Injury stage', fields: ['injury_stage'] },
  { id: 'access_needs', chapter: 1, title: 'What helps you move?', review: 'Movement adaptations', fields: ['access_needs'] },
  { id: 'access_equipment', chapter: 1, title: 'What support do you use?', review: 'Support or equipment', fields: ['access_equipment'] },
  { id: 'health_context', chapter: 1, title: 'Keep this earlier health context?', review: 'Earlier health context', fields: ['health_context'] },
  { id: 'health_details', chapter: 1, title: 'What should your plan account for?', review: 'Health details', fields: ['health_details'] },
  { id: 'avoid_movements', chapter: 1, title: 'Any movements to avoid or adapt?', review: 'Movements to adapt', fields: ['avoid_movements'] },
  { id: 'clinician_guidance', chapter: 1, title: 'Any existing guidance to follow?', review: 'Clinician guidance', fields: ['clinician_guidance'] },
  { id: 'legacy_considerations', chapter: 1, title: 'Keep these earlier notes?', review: 'Earlier movement notes', fields: ['legacy_considerations'] },
  { id: 'week', chapter: 1, title: 'Which days work for you?', review: 'Training days', fields: ['weekdays'] },
  { id: 'flexible_days', chapter: 1, title: 'How flexible is your week?', review: 'Flexible training days', fields: ['flexible_days'] },
  { id: 'minutes', chapter: 1, title: 'How much time feels doable?', review: 'Time per session', fields: ['minutes'] },
  { id: 'equipment', chapter: 1, title: 'What can you train with?', review: 'Available equipment', fields: ['equipment'] },
  { id: 'location', chapter: 1, title: 'Where will you train?', review: 'Training location', fields: ['location'] },
  { id: 'review', chapter: 3, title: 'Your starting point.', review: 'Review', fields: [] },
];
const healthDetailFields = ['injury_area', 'injury_stage', 'access_needs', 'access_equipment', 'health_context', 'health_details', 'avoid_movements', 'clinician_guidance', 'legacy_considerations'] as const satisfies readonly AnswerKey[];
export function visibleInitialOnboardingSteps(answers: OnboardingAnswers): readonly InitialQuestion[] {
  const physical = answers.physical_state.split('\n');
  const anyConsideration = physical.some(value => ['Pain or injury', 'Disability or access needs', 'Health considerations'].includes(value));
  return initialOnboardingSteps.filter(step => {
    if (step.id === 'gender_detail') return answers.gender === 'Another identity' || Boolean(answers.gender_detail.trim());
    if (step.id === 'injury_area' || step.id === 'injury_stage') return physical.includes('Pain or injury') || Boolean(answers[step.id].trim());
    if (step.id === 'access_needs' || step.id === 'access_equipment') return physical.includes('Disability or access needs') || Boolean(answers[step.id].trim());
    if (step.id === 'health_details') return physical.includes('Health considerations') || answers.health_context.includes('Add a condition') || Boolean(answers.health_details.trim());
    if (step.id === 'avoid_movements' || step.id === 'clinician_guidance') return anyConsideration || Boolean(answers[step.id].trim());
    if (step.id === 'health_context' || step.id === 'legacy_considerations') return Boolean(answers[step.id].trim());
    return true;
  });
}
export function initialOnboardingAdjacent(id: OnboardingStep, direction: -1 | 1, answers: OnboardingAnswers): OnboardingStep | 'welcome' | null {
  const index = initialOnboardingSteps.findIndex(step => step.id === id);
  const visible = visibleInitialOnboardingSteps(answers);
  if (direction === 1) return visible.find(step => initialOnboardingSteps.indexOf(step) > index)?.id ?? null;
  return [...visible].reverse().find(step => initialOnboardingSteps.indexOf(step) < index)?.id ?? 'welcome';
}
export function initialConsentError(answers: OnboardingAnswers): string | null {
  return answers.adult_confirmed === 'Yes' && answers.consent === 'Yes' && answers.terms_version === HEALTH_PRIVACY_VERSION
    ? null : 'Confirm you are 18 or older and accept the terms to continue. Optional health permissions can stay off.';
}

const movementChoices = ['None known', 'Pain or injury', 'Disability or access needs', 'Health considerations', 'Not sure', 'Prefer not to say'];
const exclusiveMovementChoices = ['None known', 'Not sure', 'Prefer not to say'];
const selected = (value: string) => value.split('\n').map(item => item.trim()).filter(Boolean);
const readable = (value: string) => selected(value).join(', ');
const unknownDetail = (value: string) => !value.trim() || ['Not sure', 'Prefer not to say'].includes(value.trim());

function movementError(answers: OnboardingAnswers, requireChoice: boolean): string | null {
  const choices = selected(answers.physical_state);
  if (!choices.length) return requireChoice ? 'Choose a movement consideration, or skip this question.' : null;
  if (requireChoice && choices.some(choice => !movementChoices.includes(choice))) return 'Choose a movement consideration, or skip to keep your earlier answer.';
  if (choices.length > 1 && choices.some(choice => exclusiveMovementChoices.includes(choice))) return 'Choose either a consideration or one of None known, Not sure, or Prefer not to say.';
  return null;
}

/** A card validates its own answer. Final review validates every numeric answer;
 * a wheel's displayed placeholder is never promoted to an answer here. */
export function validateInitialStep(answers: OnboardingAnswers, id: OnboardingStep | 'welcome'): string | null {
  if (id === 'welcome') return initialConsentError(answers);
  if (id === 'review') {
    const error = initialConsentError(answers) || validateAnswers(answers);
    if (error) return error;
    return validateInitialStep(answers, 'minutes') || validateInitialStep(answers, 'flexible_days') || movementError(answers, false);
  }
  if (id === 'health') return movementError(answers, true);
  if (id === 'minutes') {
    const minutes = answers.minutes.trim();
    if (minutes && (!/^\d+$/.test(minutes) || Number(minutes) < 1 || Number(minutes) > 1440)) return 'Choose a whole number of minutes from 1 to 1440, or leave the time open.';
    return null;
  }
  if (id === 'flexible_days' && selected(answers.flexible_days).includes('Yes') && selected(answers.flexible_days).includes('No')) return 'Choose either flexible days or set days.';
  return validateAnswers(answers, id);
}

/** Skip never asserts an absence of pain or a guessed measurement. Editing or
 * returning from review can preserve the current answer instead of clearing it. */
export function initialAnswersOnSkip(answers: OnboardingAnswers, id: OnboardingStep, { preserveExisting = false }: { preserveExisting?: boolean } = {}): OnboardingAnswers {
  const next = { ...answers };
  if (preserveExisting) return next;
  const card = initialOnboardingSteps.find(step => step.id === id);
  for (const field of card?.fields ?? []) next[field] = '';
  if (id === 'health') {
    next.physical_state = 'Prefer not to say';
    for (const field of healthDetailFields) next[field] = '';
  }
  return next;
}

/** A concise review of actual values. Call with initialAnswersForSave when the
 * review describes an account save; local answers can be excluded by consent. */
export function initialStepSummary(id: OnboardingStep, answers: OnboardingAnswers): string {
  if (id === 'age') {
    const age = answers.age.trim();
    return age ? validateAnswers(answers, 'age') ? 'Check age' : `${age} years` : '';
  }
  if (id === 'height' || id === 'weight') {
    if (validateAnswers(answers, id)) return id === 'height' ? 'Check your height' : 'Check your weight';
    return stepSummary(id, answers);
  }
  if (id === 'minutes') {
    return answers.minutes.trim() ? validateInitialStep(answers, 'minutes') ? 'Check session time' : `${answers.minutes.trim()} min / session` : '';
  }
  if (id === 'flexible_days') return answers.flexible_days === 'Yes' ? 'Flexible days' : answers.flexible_days === 'No' ? 'Set days' : readable(answers.flexible_days);
  if (id === 'health') {
    const choices = selected(answers.physical_state);
    const pending = choices.includes('Pain or injury') && ['injury_area', 'injury_stage', 'avoid_movements'].some(key => unknownDetail(answers[key as AnswerKey]))
      || choices.includes('Disability or access needs') && unknownDetail(answers.access_needs)
      || choices.includes('Health considerations') && unknownDetail(answers.health_details) && unknownDetail(answers.clinician_guidance)
        && (unknownDetail(answers.health_context) || answers.health_context === 'Add a condition');
    const parts = [readable(answers.physical_state), pending ? 'Details to add' : ''];
    return parts.filter(Boolean).join(' · ');
  }
  return stepSummary(id, answers);
}

const optionalHealthAnswers = ['age', 'gender', 'gender_detail', 'height_cm', 'weight_kg',
  'physical_state', 'injury_area', 'injury_stage', 'avoid_movements', 'access_needs', 'access_equipment',
  'health_context', 'health_details', 'clinician_guidance', 'legacy_considerations',
  'allergy_state', 'food_allergies', 'intolerances', 'legacy_allergies',
  'sleep_hours', 'sleep_quality', 'energy', 'stress'] as const satisfies readonly (keyof OnboardingAnswers)[];

/** Restored device drafts are not saved account history. Without current storage consent,
 * carry forward only the account's existing sensitive values, never new guest values.
 * The normal serializer still retains the base's unknown metadata and general terms. */
export function initialAnswersForSave(answers: OnboardingAnswers, savedBase: OnboardingDraft): OnboardingAnswers {
  if (answers.terms_version === HEALTH_PRIVACY_VERSION && answers.health_storage_consent === 'Yes') return answers;
  const saved = answersFromProfile(savedBase), next = { ...answers, health_ai_consent: '' };
  for (const key of optionalHealthAnswers) next[key] = saved[key];
  return next;
}
