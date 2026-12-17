export type GoalType = 'fat_loss' | 'build_muscle' | 'stay_fit';
export type DurationType = '<30' | '30-60' | '60-90' | '90-120' | '120+';
export type ExperienceType = 'beginner' | 'intermediate' | 'advanced';
export type GenderType = 'male' | 'female' | 'non_binary' | 'prefer_not_to_say';
export type LocationType = 'gym' | 'home' | 'outdoor';
export type InjuryType = 'knee' | 'shoulder' | 'elbow' | 'back' | 'wrist' | 'hip' | 'recovering' | 'none';

export interface OnboardingData {
  // Account
  accountMethod: 'google' | 'apple' | 'manual' | null;
  accountMode: 'signup' | 'login';
  name: string;
  email: string;
  phone: string;

  // Data Import
  healthDataConnected: boolean;
  importedFromAi: boolean;
  aiPromptCopied: boolean;
  rawAiInput: string;

  // Fitness profile
  primaryGoal: GoalType | null;
  age: number | '';
  gender: GenderType | null;
  height: number | '';
  heightUnit: 'cm' | 'ft';
  weight: number | '';
  weightUnit: 'kg' | 'lbs';
  workoutDays: string[]; // e.g. ['mon', 'wed', 'fri']
  workoutDuration: DurationType | null;
  workoutLocations: LocationType[];
  experienceLevel: ExperienceType | null;
  injuries: InjuryType[];
}

export interface StepTiming {
  stepNumber: number;
  stepName: string;
  durationMs: number;
}

export interface TestRunRecord {
  id: string;
  timestamp: string;
  totalTimeMs: number;
  stepTimes: StepTiming[];
  primaryGoal: string;
  experienceLevel: string;
}
