import React from 'react';
import { Award, Zap, Trophy, Check, ArrowRight } from 'lucide-react';
import { OnboardingData, ExperienceType } from '../../types';

interface StepExperienceProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

const EXPERIENCES: {
  id: ExperienceType;
  title: string;
  badge: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'beginner',
    title: 'Beginner',
    badge: '0–6 Months',
    description:
      'New to the gym or have only worked out a few times. Want to learn proper exercise form, safe execution, and core fitness fundamentals.',
    icon: Zap,
  },
  {
    id: 'intermediate',
    title: 'Intermediate',
    badge: '6 Months – 2 Years',
    description:
      'Comfortable with fundamental gym equipment and regular routines. Looking to optimize workout splits, track progressive overload, and overcome plateaus.',
    icon: Award,
  },
  {
    id: 'advanced',
    title: 'Advanced',
    badge: '2+ Years',
    description:
      'Experienced lifter or competitive athlete with extensive training history. Confident with heavy compound lifts, periodized training, and high volume.',
    icon: Trophy,
  },
];

export const StepExperience: React.FC<StepExperienceProps> = ({ data, onChange, onNext }) => {
  const handleSelect = (exp: ExperienceType) => {
    onChange({ experienceLevel: exp });
    // Smooth auto-advance
    setTimeout(() => {
      onNext();
    }, 240);
  };

  return (
    <div className="flex-1 flex flex-col justify-between py-1">
      <div className="space-y-3.5">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            What is your fitness experience level?
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            We adjust exercise complexity, warmup protocols, and progression speed based on this.
          </p>
        </div>

        <div className="space-y-3 pt-1">
          {EXPERIENCES.map((item) => {
            const Icon = item.icon;
            const isSelected = data.experienceLevel === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-4 group ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500 shadow-md shadow-amber-500/10'
                    : 'bg-slate-800/80 border-slate-700/80 hover:bg-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-700/70 text-slate-300 group-hover:text-amber-400'
                    }`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base text-slate-100">{item.title}</span>
                      <span className="text-[11px] font-semibold text-slate-400 bg-slate-700/50 px-2 py-0.5 rounded-full">
                        {item.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {item.description}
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
          disabled={!data.experienceLevel}
          onClick={onNext}
          className={`w-full h-12 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all ${
            data.experienceLevel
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
