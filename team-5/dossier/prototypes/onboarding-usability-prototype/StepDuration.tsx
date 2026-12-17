import React from 'react';
import { Clock, Check, ArrowRight } from 'lucide-react';
import { OnboardingData, DurationType } from '../../types';

interface StepDurationProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

const DURATIONS: { id: DurationType; label: string; tag: string; description: string }[] = [
  {
    id: '<30',
    label: 'Under 30 minutes',
    tag: 'Express / HIIT',
    description: 'High efficiency, dense supersets, and rapid metabolic conditioning.',
  },
  {
    id: '30-60',
    label: '30–60 minutes',
    tag: 'Standard Balance',
    description: 'Optimal balance of compound lifts, targeted isolation, and steady pace.',
  },
  {
    id: '60-90',
    label: '60–90 minutes',
    tag: 'Most Popular',
    description: 'Comprehensive hypertrophy, adequate rest between sets, and warm-up.',
  },
  {
    id: '90-120',
    label: '90–120 minutes',
    tag: 'High Volume',
    description: 'Extended strength work, heavy powerlifting, or thorough accessory volume.',
  },
  {
    id: '120+',
    label: '120+ minutes',
    tag: 'Endurance & Athlete',
    description: 'Deep specialized training, marathon sessions, or multi-sport conditioning.',
  },
];

export const StepDuration: React.FC<StepDurationProps> = ({ data, onChange, onNext }) => {
  const handleSelect = (duration: DurationType) => {
    onChange({ workoutDuration: duration });
    // Smooth 1-tap auto-advance
    setTimeout(() => {
      onNext();
    }, 240);
  };

  return (
    <div className="flex-1 flex flex-col justify-between py-1">
      <div className="space-y-3.5">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            How much time can you usually spend on a workout?
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            We will calibrate total sets and rest timers to fit seamlessly inside your time window.
          </p>
        </div>

        <div className="space-y-2 pt-1">
          {DURATIONS.map((dur) => {
            const isSelected = data.workoutDuration === dur.id;
            return (
              <button
                key={dur.id}
                type="button"
                onClick={() => handleSelect(dur.id)}
                className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 group ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500 shadow-md shadow-amber-500/10'
                    : 'bg-slate-800/80 border-slate-700/80 hover:bg-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-700/70 text-slate-300 group-hover:text-amber-400'
                    }`}
                  >
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-100">{dur.label}</span>
                      <span className="text-[10px] font-semibold text-slate-400 bg-slate-700/50 px-2 py-0.5 rounded-full">
                        {dur.tag}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {dur.description}
                    </p>
                  </div>
                </div>

                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                    isSelected
                      ? 'border-amber-500 bg-amber-500 text-slate-950'
                      : 'border-slate-600 group-hover:border-slate-500'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-4">
        <button
          type="button"
          disabled={!data.workoutDuration}
          onClick={onNext}
          className={`w-full h-12 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all ${
            data.workoutDuration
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
