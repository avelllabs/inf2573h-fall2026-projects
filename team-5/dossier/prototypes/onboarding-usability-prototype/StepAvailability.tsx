import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { OnboardingData } from '../../types';

interface StepAvailabilityProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

const DAYS: { id: string; short: string; full: string }[] = [
  { id: 'sun', short: 'Sun', full: 'Sunday' },
  { id: 'mon', short: 'Mon', full: 'Monday' },
  { id: 'tue', short: 'Tue', full: 'Tuesday' },
  { id: 'wed', short: 'Wed', full: 'Wednesday' },
  { id: 'thu', short: 'Thu', full: 'Thursday' },
  { id: 'fri', short: 'Fri', full: 'Friday' },
  { id: 'sat', short: 'Sat', full: 'Saturday' },
];

const PRESETS = [
  { label: '3 Days (Mon / Wed / Fri)', days: ['mon', 'wed', 'fri'] },
  { label: '4 Days (Mon / Tue / Thu / Fri)', days: ['mon', 'tue', 'thu', 'fri'] },
  { label: 'Weekends (Sat & Sun)', days: ['sat', 'sun'] },
  { label: 'All 7 Days', days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] },
];

export const StepAvailability: React.FC<StepAvailabilityProps> = ({ data, onChange, onNext }) => {
  const selectedDays = data.workoutDays || [];

  const toggleDay = (dayId: string) => {
    if (selectedDays.includes(dayId)) {
      onChange({ workoutDays: selectedDays.filter((d) => d !== dayId) });
    } else {
      onChange({ workoutDays: [...selectedDays, dayId] });
    }
  };

  const applyPreset = (days: string[]) => {
    onChange({ workoutDays: days });
  };

  const isValid = selectedDays.length > 0;

  return (
    <div className="flex-1 flex flex-col justify-between py-1">
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Which days can you usually work out?
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-400">
            Select all days that suit your schedule. Multiple selections allowed.
          </p>
        </div>

        {/* 7 Days Selection Circle Grid */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2 pt-2">
          {DAYS.map((day) => {
            const isSelected = selectedDays.includes(day.id);
            return (
              <button
                key={day.id}
                type="button"
                onClick={() => toggleDay(day.id)}
                className={`flex flex-col items-center justify-center py-3.5 px-1 rounded-2xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold shadow-md shadow-amber-500/20 scale-[1.03]'
                    : 'bg-slate-800/80 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
                }`}
              >
                <span className="text-xs sm:text-sm font-bold">{day.short}</span>
                <span className="mt-1">
                  {isSelected ? (
                    <Check className="w-3.5 h-3.5 text-slate-950 stroke-[3]" />
                  ) : (
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-slate-600" />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Days Count Indicator */}
        <div className="text-center py-1">
          <span className="text-xs font-semibold text-amber-400">
            {selectedDays.length === 0
              ? 'Please select at least 1 day'
              : `${selectedDays.length} day${selectedDays.length > 1 ? 's' : ''} selected per week`}
          </span>
        </div>

        {/* Quick Presets for Speedy Usability Testing */}
        <div className="space-y-2 pt-1">
          <span className="text-xs font-semibold text-slate-400">Quick Presets:</span>
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset.days)}
                className="py-2 px-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 hover:bg-slate-800 hover:border-slate-600 text-[11px] text-slate-300 font-medium text-left truncate cursor-pointer transition-colors"
              >
                {preset.label}
              </button>
            ))}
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
