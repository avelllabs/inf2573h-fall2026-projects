import { OnboardingData, GoalType, DurationType, ExperienceType, GenderType, LocationType, InjuryType } from '../types';

export const AI_PROMPT_TEMPLATE = `Based on my past fitness queries, workout logs, or profile in our conversation history, please summarize my fitness info in the following structured format so I can import it into my new gym app:

- Goal: [Lose fat (cutting) / Build muscle (bulking) / Stay fit]
- Age: [e.g. 26]
- Gender: [Male / Female / Non-binary]
- Height: [e.g. 178 cm or 5 ft 10 in]
- Weight: [e.g. 74 kg or 163 lbs]
- Days: [e.g. Monday, Wednesday, Friday, Saturday]
- Duration: [Under 30 min / 30-60 min / 60-90 min / 90-120 min / 120 min+]
- Location: [Gym / Home / Outdoor]
- Experience: [Beginner / Intermediate / Advanced]
- Limitations: [e.g. Knee, Lower back, or None]`;

export const SAMPLE_AI_RESPONSES = [
  {
    label: 'Sample: Hypertrophy / Muscle Building Profile',
    text: `- Goal: Build muscle (bulking)
- Age: 27
- Gender: Male
- Height: 180 cm
- Weight: 76 kg
- Days: Monday, Tuesday, Thursday, Friday
- Duration: 60-90 min
- Location: Gym
- Experience: Intermediate
- Limitations: Lower back tightness, otherwise None`,
  },
  {
    label: 'Sample: Fat Loss & Cardio Profile',
    text: `- Goal: Lose fat (cutting)
- Age: 31
- Gender: Female
- Height: 165 cm
- Weight: 62 kg
- Days: Monday, Wednesday, Friday
- Duration: 30-60 min
- Location: Home, Outdoor
- Experience: Beginner
- Limitations: None`,
  }
];

export function parseFitnessText(text: string): { parsed: Partial<OnboardingData>; fieldsFound: string[] } {
  const result: Partial<OnboardingData> = {};
  const fieldsFound: string[] = [];
  const lower = text.toLowerCase();

  // Goal
  if (lower.includes('build muscle') || lower.includes('bulking') || lower.includes('hypertrophy')) {
    result.primaryGoal = 'build_muscle';
    fieldsFound.push('Goal: Build Muscle');
  } else if (lower.includes('lose fat') || lower.includes('cutting') || lower.includes('weight loss')) {
    result.primaryGoal = 'fat_loss';
    fieldsFound.push('Goal: Lose Fat');
  } else if (lower.includes('stay fit') || lower.includes('general fitness') || lower.includes('maintain') || lower.includes('endurance')) {
    result.primaryGoal = 'stay_fit';
    fieldsFound.push('Goal: Stay Fit');
  }

  // Age
  const ageMatch = text.match(/(?:age|years old)[:\s]*(\d{1,2})/i) || text.match(/\b(\d{2})\s*(?:yo|years old)\b/i);
  if (ageMatch && parseInt(ageMatch[1], 10) >= 14 && parseInt(ageMatch[1], 10) <= 99) {
    result.age = parseInt(ageMatch[1], 10);
    fieldsFound.push(`Age: ${result.age}`);
  }

  // Gender
  if (/\b(male|man)\b/i.test(lower) && !/\bfemale\b/i.test(lower)) {
    result.gender = 'male';
    fieldsFound.push('Gender: Male');
  } else if (/\b(female|woman)\b/i.test(lower)) {
    result.gender = 'female';
    fieldsFound.push('Gender: Female');
  } else if (/\b(non-binary|nonbinary)\b/i.test(lower)) {
    result.gender = 'non_binary';
    fieldsFound.push('Gender: Non-binary');
  }

  // Height
  const cmMatch = text.match(/(\d{3})\s*cm/i) || text.match(/(?:height)[:\s]*(\d{3})/i);
  const ftMatch = text.match(/(\d)['']\s*(\d{1,2})["'|in]?/i) || text.match(/(\d)\s*(?:feet|ft)\s*(\d{1,2})?\s*(?:in|inches)?/i);
  if (cmMatch) {
    result.height = parseInt(cmMatch[1], 10);
    result.heightUnit = 'cm';
    fieldsFound.push(`Height: ${result.height} cm`);
  } else if (ftMatch) {
    const feet = parseInt(ftMatch[1], 10);
    const inches = ftMatch[2] ? parseInt(ftMatch[2], 10) : 0;
    const cm = Math.round(feet * 30.48 + inches * 2.54);
    result.height = cm;
    result.heightUnit = 'cm';
    fieldsFound.push(`Height: ${feet}'${inches}" (~${cm} cm)`);
  }

  // Weight
  const kgMatch = text.match(/(\d{2,3}(?:\.\d)?)\s*kg/i) || text.match(/(?:weight)[:\s]*(\d{2,3})\s*(?:kg)?/i);
  const lbsMatch = text.match(/(\d{2,3}(?:\.\d)?)\s*(?:lbs|pounds)/i);
  if (kgMatch) {
    result.weight = Math.round(parseFloat(kgMatch[1]));
    result.weightUnit = 'kg';
    fieldsFound.push(`Weight: ${result.weight} kg`);
  } else if (lbsMatch) {
    const lbs = parseFloat(lbsMatch[1]);
    result.weight = Math.round(lbs * 0.453592);
    result.weightUnit = 'kg';
    fieldsFound.push(`Weight: ${lbs} lbs (~${result.weight} kg)`);
  }

  // Workout Days
  const days: string[] = [];
  if (lower.includes('mon')) days.push('mon');
  if (lower.includes('tue')) days.push('tue');
  if (lower.includes('wed')) days.push('wed');
  if (lower.includes('thu')) days.push('thu');
  if (lower.includes('fri')) days.push('fri');
  if (lower.includes('sat')) days.push('sat');
  if (lower.includes('sun')) days.push('sun');
  if (days.length > 0) {
    result.workoutDays = days;
    fieldsFound.push(`Days: ${days.length} days/wk`);
  }

  // Duration
  if (lower.includes('under 30') || lower.includes('< 30') || lower.includes('20 min') || lower.includes('25 min')) {
    result.workoutDuration = '<30';
    fieldsFound.push('Duration: <30 min');
  } else if (lower.includes('30-60') || lower.includes('45 min') || lower.includes('40 min') || lower.includes('1 hour') || lower.includes('60 min')) {
    result.workoutDuration = '30-60';
    fieldsFound.push('Duration: 30–60 min');
  } else if (lower.includes('60-90') || lower.includes('75 min') || lower.includes('1.5 hour')) {
    result.workoutDuration = '60-90';
    fieldsFound.push('Duration: 60–90 min');
  } else if (lower.includes('90-120') || lower.includes('2 hour')) {
    result.workoutDuration = '90-120';
    fieldsFound.push('Duration: 90–120 min');
  } else if (lower.includes('120+') || lower.includes('over 2 hours')) {
    result.workoutDuration = '120+';
    fieldsFound.push('Duration: 120+ min');
  }

  // Locations
  const locs: LocationType[] = [];
  if (lower.includes('gym')) locs.push('gym');
  if (lower.includes('home')) locs.push('home');
  if (lower.includes('outdoor') || lower.includes('park') || lower.includes('running track')) locs.push('outdoor');
  if (locs.length > 0) {
    result.workoutLocations = locs;
    fieldsFound.push(`Locations: ${locs.join(', ')}`);
  }

  // Experience
  if (lower.includes('beginner') || lower.includes('novice') || lower.includes('new to gym')) {
    result.experienceLevel = 'beginner';
    fieldsFound.push('Experience: Beginner');
  } else if (lower.includes('intermediate') || lower.includes('some experience')) {
    result.experienceLevel = 'intermediate';
    fieldsFound.push('Experience: Intermediate');
  } else if (lower.includes('advanced') || lower.includes('experienced') || lower.includes('athlete')) {
    result.experienceLevel = 'advanced';
    fieldsFound.push('Experience: Advanced');
  }

  // Limitations / Injuries
  const injuries: InjuryType[] = [];
  if (lower.includes('knee')) injuries.push('knee');
  if (lower.includes('shoulder')) injuries.push('shoulder');
  if (lower.includes('elbow')) injuries.push('elbow');
  if (lower.includes('back')) injuries.push('back');
  if (lower.includes('wrist')) injuries.push('wrist');
  if (lower.includes('hip')) injuries.push('hip');
  if (lower.includes('recovering')) injuries.push('recovering');
  if (lower.includes('none') || lower.includes('no injuries') || lower.includes('healthy') || injuries.length === 0) {
    if (injuries.length === 0) {
      injuries.push('none');
    }
  }
  result.injuries = injuries;
  fieldsFound.push(`Injuries: ${injuries.join(', ')}`);

  return { parsed: result, fieldsFound };
}
