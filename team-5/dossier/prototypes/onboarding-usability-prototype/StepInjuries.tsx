import React from 'react';
import { AlertCircle, Check, ArrowRight } from 'lucide-react';
import { OnboardingData, InjuryType } from '../../types';

interface StepInjuriesProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

const INJURY_OPTIONS: { id: InjuryType; label: string; icon: string; desc: string }[] = [
  { id: 'knee', label: 'Knee', icon: '🦵', desc: 'Patellar tendon, meniscus, or joint stiffness' },
  { id: 'shoulder', label: 'Shoulder', icon: '💪', desc: 'Rotator cuff, impingement, or overhead strain' },
  { id: 'elbow', label: 'Elbow', icon: '🦾', desc: 'Tennis or golfer’s elbow, tendon strain' },
  { id: 'back', label: 'Back & Spine', icon: '🧘', desc: 'Lower back tightness or disc sensitivity' },
  { id: 'wrist', label: 'Wrist', icon: '🖐️', desc: 'Carpal discomfort or heavy pressing strain' },
  { id: 'hip', label: 'Hip', icon: '🏃', desc: 'Hip flexor tightness, groin, or labrum issues' },
  { id: 'recovering', label: 'Recovering from Injury', icon: '🩹', desc: 'Recent surgery, sprain, or physical rehab' },
  { id: 'none', label: 'None / Fully Healthy', icon: '✨', desc: 'No active pain, ready for standard unrestricted training' },
];

export const StepInjuries: React.FC<StepInjuriesProps> = ({ data, onChange, onNext }) => {
  const selectedInjuries = data.injuries || [];

  const handleToggle = (id: InjuryType) => {
    if (id === 'none') {
      onChange({ injuries: ['none'] });
      return;
    }

    const withoutNone = selectedInjuries.filter((item) => item !== 'none');
    if (withoutNone.includes(id)) {
      const updated = withoutNone.filter((item) => item !== id);
      onChange({ injuries: updated.length === 0 ? ['none'] : updated });
    } else {
      onChange({ injuries: [...withoutNone, id] });
    }
  };

  const isValid = selectedInjuries.length > 0;

  return (
    <div className="flex-1 flex flex-col justify-between py-1">
      <div className="space-y-3.5">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Do you have any injuries or areas needing special attention?
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Select any areas with active discomfort. We will automatically substitute high-impact exercises.
          </p>
        </div>

        {/* 2-Column Grid of Injury Chips */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {INJURY_OPTIONS.map((item) => {
            const isSelected = selectedInjuries.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleToggle(item.id)}
                className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                  isSelected
                    ? item.id === 'none'
                      ? 'bg-emerald-500/15 border-emerald-500 text-slate-100 shadow-sm'
                      : 'bg-amber-500/15 border-amber-500 text-slate-100 shadow-sm'
                    : 'bg-slate-800/80 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl shrink-0" role="img" aria-label={item.label}>
                    {item.icon}
                  </span>
                  <div>
                    <span className="text-xs sm:text-sm font-semibold text-slate-100 block">
                      {item.label}
                    </span>
                    <span className="text-[10px] text-slate-400 line-clamp-1">
                      {item.desc}
                    </span>
                  </div>
                </div>

                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                    isSelected
                      ? item.id === 'none'
                        ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                        : 'border-amber-500 bg-amber-500 text-slate-950'
                      : 'border-slate-600'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                </div>
              </button>
            );
          })}
        </div>

        {/* Medical Disclaimer */}
        <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-700/60 flex items-start gap-2.5 text-slate-400">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-[11px] leading-relaxed">
            <strong className="text-slate-300 font-semibold">Medical Disclaimer: </strong>
            This app does not replace professional medical advice. If you have serious health concerns, persistent pain, or medical conditions that may affect exercise, please consult a qualified healthcare professional before beginning any training program.
          </p>
        </div>
      </div>

      <div className="pt-4">
        <button
          type="button"
          disabled={!isValid}
          onClick={onNext}
          className={`w-full h-12 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all ${
            isValid
              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20 active:scale-[0.99]'
              : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/60'
          }`}
        >
          <span>Complete Onboarding</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
