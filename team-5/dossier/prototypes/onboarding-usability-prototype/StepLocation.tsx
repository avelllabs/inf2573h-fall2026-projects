import React from 'react';
import { Building2, Home, Trees, Check, ArrowRight } from 'lucide-react';
import { OnboardingData, LocationType } from '../../types';

interface StepLocationProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

const LOCATIONS: { id: LocationType; title: string; subtitle: string; description: string; icon: React.FC<{ className?: string }> }[] = [
  {
    id: 'gym',
    title: 'Commercial Gym',
    subtitle: 'Full equipment',
    description: 'Barbells, dumbbells, cable towers, power racks, and specialized machines.',
    icon: Building2,
  },
  {
    id: 'home',
    title: 'Home Workout',
    subtitle: 'Limited space / equipment',
    description: 'Dumbbells, resistance bands, kettlebells, pull-up bar, or bodyweight.',
    icon: Home,
  },
  {
    id: 'outdoor',
    title: 'Outdoor & Park',
    subtitle: 'Fresh air & calisthenics',
    description: 'Running tracks, park calisthenics bars, sprint intervals, and turf drills.',
    icon: Trees,
  },
];

export const StepLocation: React.FC<StepLocationProps> = ({ data, onChange, onNext }) => {
  const selectedLocations = data.workoutLocations || [];

  const toggleLocation = (loc: LocationType) => {
    if (selectedLocations.includes(loc)) {
      onChange({ workoutLocations: selectedLocations.filter((l) => l !== loc) });
    } else {
      onChange({ workoutLocations: [...selectedLocations, loc] });
    }
  };

  const handleSelectAll = () => {
    onChange({ workoutLocations: ['gym', 'home', 'outdoor'] });
  };

  const isValid = selectedLocations.length > 0;

  return (
    <div className="flex-1 flex flex-col justify-between py-1">
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Where do you plan to work out?
            </h2>
            <button
              type="button"
              onClick={handleSelectAll}
              className="text-xs text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
            >
              Select all
            </button>
          </div>
          <p className="text-xs sm:text-sm text-slate-400">
            Choose all environments you train in. We can swap exercise variations accordingly.
          </p>
        </div>

        <div className="space-y-3 pt-1">
          {LOCATIONS.map((loc) => {
            const Icon = loc.icon;
            const isSelected = selectedLocations.includes(loc.id);

            return (
              <button
                key={loc.id}
                type="button"
                onClick={() => toggleLocation(loc.id)}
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
                      <span className="font-bold text-base text-slate-100">{loc.title}</span>
                      <span className="text-[10px] font-semibold text-slate-400 bg-slate-700/50 px-2 py-0.5 rounded-full">
                        {loc.subtitle}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 leading-snug">
                      {loc.description}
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
