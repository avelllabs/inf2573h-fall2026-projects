import React from 'react';
import { ArrowRight } from 'lucide-react';
import { OnboardingData, GenderType } from '../../types';

interface StepBasicInfoProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

const GENDERS: { id: GenderType; label: string }[] = [
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' },
  { id: 'non_binary', label: 'Non-binary' },
  { id: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export const StepBasicInfo: React.FC<StepBasicInfoProps> = ({ data, onChange, onNext }) => {
  const currentHeightUnit = data.heightUnit || 'cm';
  const currentWeightUnit = data.weightUnit || 'kg';

  // Preset quick fill for speed testing
  const handleQuickDefaults = () => {
    onChange({
      age: 26,
      gender: 'male',
      height: 178,
      heightUnit: 'cm',
      weight: 74,
      weightUnit: 'kg',
    });
  };

  const isValid =
    typeof data.age === 'number' &&
    data.age >= 13 &&
    typeof data.height === 'number' &&
    data.height > 50 &&
    typeof data.weight === 'number' &&
    data.weight > 20 &&
    !!data.gender;

  return (
    <div className="flex-1 flex flex-col justify-between py-1">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Tell us about yourself
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Used to calculate calorie expenditure and training loads.
            </p>
          </div>
          {/* Quick preset for usability testers */}
          {(!data.age || !data.gender) && (
            <button
              type="button"
              onClick={handleQuickDefaults}
              className="text-xs text-amber-400 hover:text-amber-300 font-medium cursor-pointer shrink-0"
            >
              Fill presets
            </button>
          )}
        </div>

        {/* Gender Selection */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Gender</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {GENDERS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onChange({ gender: g.id })}
                className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer text-center truncate ${
                  data.gender === g.id
                    ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                    : 'bg-slate-800/80 border-slate-700/80 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {/* Age and Metrics Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Age */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Age</label>
            <div className="relative">
              <input
                type="number"
                min="13"
                max="99"
                placeholder="25"
                value={data.age}
                onChange={(e) => onChange({ age: e.target.value === '' ? '' : parseInt(e.target.value, 10) })}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-800/90 border border-slate-700 text-sm font-semibold text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 tabular-nums"
              />
              <span className="absolute right-3.5 top-3 text-xs text-slate-400">yrs</span>
            </div>
          </div>

          {/* Height */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">Height</label>
              <div className="flex items-center text-[10px] bg-slate-800 rounded-md p-0.5 border border-slate-700">
                <button
                  type="button"
                  onClick={() => onChange({ heightUnit: 'cm' })}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    currentHeightUnit === 'cm' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  cm
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ heightUnit: 'ft' })}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    currentHeightUnit === 'ft' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  ft
                </button>
              </div>
            </div>
            <div className="relative">
              <input
                type="number"
                min="100"
                max="240"
                placeholder={currentHeightUnit === 'cm' ? '178' : '5.10'}
                value={data.height}
                onChange={(e) => onChange({ height: e.target.value === '' ? '' : parseInt(e.target.value, 10) })}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-800/90 border border-slate-700 text-sm font-semibold text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 tabular-nums"
              />
              <span className="absolute right-3.5 top-3 text-xs text-slate-400">{currentHeightUnit}</span>
            </div>
          </div>

          {/* Weight */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">Weight</label>
              <div className="flex items-center text-[10px] bg-slate-800 rounded-md p-0.5 border border-slate-700">
                <button
                  type="button"
                  onClick={() => onChange({ weightUnit: 'kg' })}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    currentWeightUnit === 'kg' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  kg
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ weightUnit: 'lbs' })}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    currentWeightUnit === 'lbs' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  lbs
                </button>
              </div>
            </div>
            <div className="relative">
              <input
                type="number"
                min="30"
                max="250"
                placeholder={currentWeightUnit === 'kg' ? '75' : '165'}
                value={data.weight}
                onChange={(e) => onChange({ weight: e.target.value === '' ? '' : parseInt(e.target.value, 10) })}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-800/90 border border-slate-700 text-sm font-semibold text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 tabular-nums"
              />
              <span className="absolute right-3.5 top-3 text-xs text-slate-400">{currentWeightUnit}</span>
            </div>
          </div>
        </div>

        {/* Quick Stepper Buttons for Fast Usability Selection */}
        <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
          <span>Common Profiles:</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onChange({ age: 24, height: 175, weight: 70, gender: 'male' })}
              className="hover:text-amber-400 cursor-pointer underline"
            >
              24y / 175cm / 70kg
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => onChange({ age: 30, height: 168, weight: 62, gender: 'female' })}
              className="hover:text-amber-400 cursor-pointer underline"
            >
              30y / 168cm / 62kg
            </button>
          </div>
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
          <span>Continue</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
