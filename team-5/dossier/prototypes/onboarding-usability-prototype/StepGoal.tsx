import React from 'react';
import { Flame, Dumbbell, HeartPulse, Check, ArrowRight } from 'lucide-react';
import { OnboardingData, GoalType } from '../../types';

interface StepGoalProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

const GOALS: { id: GoalType; title: string; subtitle: string; description: string; icon: React.FC<{ className?: string }> }[] = [
  {
    id: 'fat_loss',
    title: 'Lose Fat',
    subtitle: 'Cutting phase',
    description: 'Shed body fat while preserving lean muscle mass with higher metabolic output.',
    icon: Flame,
  },
  {
    id: 'build_muscle',
    title: 'Build Muscle',
    subtitle: 'Bulking & hypertrophy',
    description: 'Increase muscle size, dense strength, and progressive overload capacity.',
    icon: Dumbbell,
  },
  {
    id: 'stay_fit',
    title: 'Stay Fit & Healthy',
    subtitle: 'Athletic maintenance',
    description: 'Boost functional cardio stamina, joint longevity, and everyday energy.',
    icon: HeartPulse,
  },
];

export const StepGoal: React.FC<StepGoalProps> = ({ data, onChange, onNext }) => {
  const handleSelect = (goal: GoalType) => {
    onChange({ primaryGoal: goal });
    // Instant responsive tap with gentle auto-advance for maximum usability speed
    setTimeout(() => {
      onNext();
    }, 240);
  };

  return (
    <div className="flex-1 flex flex-col justify-between py-1">
      <div className="space-y-3.5">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            What is your primary fitness goal?
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Select one main focus. Your workout volume and rest periods adjust accordingly.
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          {GOALS.map((goal) => {
            const Icon = goal.icon;
            const isSelected = data.primaryGoal === goal.id;

            return (
              <button
                key={goal.id}
                type="button"
                onClick={() => handleSelect(goal.id)}
                className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-4 group ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500 shadow-md shadow-amber-500/10'
                    : 'bg-slate-800/80 border-slate-700/80 hover:bg-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-700/70 text-slate-300 group-hover:text-amber-400'
                    }`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base text-slate-100">{goal.title}</span>
                      <span className="text-[11px] font-medium text-slate-400 bg-slate-700/50 px-2 py-0.5 rounded-full">
                        {goal.subtitle}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 leading-snug">
                      {goal.description}
                    </p>
                  </div>
                </div>

                <div
                  className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                    isSelected
                      ? 'border-amber-500 bg-amber-500 text-slate-950'
                      : 'border-slate-600 group-hover:border-slate-500'
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-4">
        <button
          type="button"
          disabled={!data.primaryGoal}
          onClick={onNext}
          className={`w-full h-12 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all ${
            data.primaryGoal
              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20 active:scale-[0.99]'
              : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/60'
          }`}
        >
          <span>Continue</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
